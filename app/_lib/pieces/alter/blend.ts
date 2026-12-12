/**
 * Size blending (SIZE-02): a new outline that follows one size at some zones
 * and another at others, with a smooth transition of controllable length.
 * Corresponding points of the two outlines are found by dynamic time warping
 * of their resampled boundaries, so nothing depends on vertex counts.
 */
import { Pt } from "../model";
import { dist, signedArea, simplifyPolygon } from "../geometry";
import {
  Result,
  add,
  chainLength,
  cleanPolygon,
  dot,
  fail,
  lerp,
  mul,
  sub,
} from "./chord";
import { boundaryMover } from "./warp";
import { Snapshot } from "./types";
import { mapMark } from "./ops";

export interface Zone {
  name: string;
  /** Position along the axis (dot product with the axis vector), pt. */
  c: number;
  /** 0 = follow outline A, 1 = follow outline B, between = mix. */
  w: number;
}

/** Blend weight at coordinate c, with a smooth transition of length L between zones. */
export function zoneWeight(
  c: number,
  zonesIn: Zone[],
  transition: number,
): number {
  const zones = zonesIn.slice().sort((a, b) => a.c - b.c);
  if (zones.length === 0) return 0;
  if (c <= zones[0].c) return zones[0].w;
  const last = zones[zones.length - 1];
  if (c >= last.c) return last.w;
  for (let i = 0; i + 1 < zones.length; i++) {
    const a = zones[i];
    const b = zones[i + 1];
    if (c >= a.c && c <= b.c) {
      const gap = b.c - a.c;
      const len = Math.min(Math.max(0, transition), gap);
      if (len <= 1e-9) return c < (a.c + b.c) / 2 ? a.w : b.w;
      const mid = (a.c + b.c) / 2;
      const t = Math.max(0, Math.min(1, (c - (mid - len / 2)) / len));
      const s = t * t * (3 - 2 * t);
      return a.w + (b.w - a.w) * s;
    }
  }
  return last.w;
}

/** n points equally spaced along a closed outline, starting at its first vertex. */
export function resampleClosed(poly: Pt[], n: number): Pt[] {
  const total = chainLength([...poly, poly[0]]);
  const out: Pt[] = [];
  let edge = 0;
  let edgeStart = 0;
  for (let k = 0; k < n; k++) {
    const target = (k / n) * total;
    while (true) {
      const a = poly[edge % poly.length];
      const b = poly[(edge + 1) % poly.length];
      const l = dist(a, b);
      if (target <= edgeStart + l || edge >= poly.length - 1) {
        out.push(
          l === 0 ? a : lerp(a, b, Math.min(1, (target - edgeStart) / l)),
        );
        break;
      }
      edgeStart += l;
      edge++;
    }
  }
  return out;
}

function dtw(a: Pt[], b: Pt[]): [number, number][] {
  const n = a.length;
  const m = b.length;
  const cost = new Float64Array(n * m);
  const dir = new Uint8Array(n * m);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < m; j++) {
      const dx = a[i].x - b[j].x;
      const dy = a[i].y - b[j].y;
      const c = dx * dx + dy * dy;
      let best = 0;
      let d = 0;
      if (i === 0 && j === 0) best = 0;
      else {
        best = Infinity;
        if (i > 0 && j > 0 && cost[(i - 1) * m + (j - 1)] < best) {
          best = cost[(i - 1) * m + (j - 1)];
          d = 0;
        }
        if (i > 0 && cost[(i - 1) * m + j] < best) {
          best = cost[(i - 1) * m + j];
          d = 1;
        }
        if (j > 0 && cost[i * m + (j - 1)] < best) {
          best = cost[i * m + (j - 1)];
          d = 2;
        }
      }
      cost[i * m + j] = c + best;
      dir[i * m + j] = d;
    }
  }
  const path: [number, number][] = [];
  let i = n - 1;
  let j = m - 1;
  while (i > 0 || j > 0) {
    path.push([i, j]);
    const d = dir[i * m + j];
    if (d === 0) {
      i--;
      j--;
    } else if (d === 1) i--;
    else j--;
  }
  path.push([0, 0]);
  return path.reverse();
}

export interface BlendOptions {
  zones: Zone[];
  transition: number;
  /** Axis the zones are measured along (default: down the page). */
  axis?: Pt;
  /** Shift outline B by this before blending (to line up separately placed size outlines). */
  offsetB?: Pt;
  samples?: number;
  /** Simplification tolerance for the result, pt. */
  tolerance?: number;
}

export interface BlendResult {
  outline: Pt[];
  /** Mean distance between corresponding points of A and B, pt. */
  meanGap: number;
  notes: string[];
  /** Mapper that moves marks of A with the blend. */
  mover: (p: Pt) => Pt;
}

export function blendOutlines(
  a: Pt[],
  bIn: Pt[],
  opts: BlendOptions,
): Result<BlendResult> {
  if (a.length < 3 || bIn.length < 3) return fail("badOutline");
  if (opts.zones.length === 0) return fail("noZones");
  const axis = opts.axis ?? { x: 0, y: 1 };
  const n = opts.samples ?? 240;
  let b = opts.offsetB ? bIn.map((p) => add(p, opts.offsetB as Pt)) : bIn;
  if (Math.sign(signedArea(a)) !== Math.sign(signedArea(b)))
    b = b.slice().reverse();
  const A = resampleClosed(a, n);
  let B = resampleClosed(b, n);
  // Start both at corresponding places.
  let best = 0;
  let bd = Infinity;
  B.forEach((p, i) => {
    const d = dist(p, A[0]);
    if (d < bd) {
      bd = d;
      best = i;
    }
  });
  B = [...B.slice(best), ...B.slice(0, best)];
  const path = dtw(A, B);
  const pts: Pt[] = [];
  const dispSum = A.map(() => ({ x: 0, y: 0, n: 0 }));
  let gap = 0;
  for (const [i, j] of path) {
    const c = dot(mul(add(A[i], B[j]), 0.5), axis);
    const w = zoneWeight(c, opts.zones, opts.transition);
    const p = lerp(A[i], B[j], w);
    pts.push(p);
    const d = sub(p, A[i]);
    dispSum[i].x += d.x;
    dispSum[i].y += d.y;
    dispSum[i].n++;
    gap += dist(A[i], B[j]);
  }
  const meanGap = gap / path.length;
  const outline = simplifyPolygon(cleanPolygon(pts), opts.tolerance ?? 0.05);
  if (outline.length < 3) return fail("degenerate");
  const disp = dispSum.map((d) => ({
    x: d.x / Math.max(1, d.n),
    y: d.y / Math.max(1, d.n),
  }));
  const notes: string[] = [];
  const diag = Math.hypot(
    Math.max(...A.map((p) => p.x)) - Math.min(...A.map((p) => p.x)),
    Math.max(...A.map((p) => p.y)) - Math.min(...A.map((p) => p.y)),
  );
  if (meanGap > diag * 0.15) notes.push("outlinesFar");
  return {
    ok: true,
    outline,
    meanGap,
    notes,
    mover: boundaryMover(A, disp, 40),
  };
}

/** Blend two snapshots; marks, fold line and grain of A follow the blend. */
export function blendSnapshots(
  a: Snapshot,
  b: Snapshot,
  opts: BlendOptions,
): Result<{ snap: Snapshot; meanGap: number; notes: string[] }> {
  const r = blendOutlines(a.outline, b.outline, opts);
  if (!r.ok) return r;
  let grainline = a.grainline;
  if (grainline) {
    const mid = lerp(grainline[0], grainline[1], 0.5);
    const d = sub(r.mover(mid), mid);
    grainline = [add(grainline[0], d), add(grainline[1], d)];
  }
  return {
    ok: true,
    meanGap: r.meanGap,
    notes: r.notes,
    snap: {
      outline: r.outline,
      holes: a.holes.map((h) => h.map(r.mover)),
      grainline,
      foldLine: a.foldLine
        ? [r.mover(a.foldLine[0]), r.mover(a.foldLine[1])]
        : null,
      marks: a.marks.map((m) => mapMark(m, r.mover)),
    },
  };
}
