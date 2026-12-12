/**
 * Seam-allowance geometry (EDIT-01): per-edge offsets of a closed outline with
 * patternmaker's corners, hem fold-back corners, dart caps, corner detection
 * and polygon splitting. Pure, no DOM. All lengths in the caller's unit
 * (normally piece-local pt).
 *
 * Terms
 * - An outline is split into **edges** at its **corners** (vertex indices).
 *   Edge i runs from corner i to corner i+1 (wrapping).
 * - **Corner i** sits at the end of edge i, between edge i ("A", arriving)
 *   and edge i+1 ("B", leaving).
 * - A positive width offsets outwards (adds allowance), a negative width
 *   inwards (removes allowance, shortens).
 *
 * Corner styles (what a patternmaker does at the corner of the allowance):
 * - miter:   extend both cut lines until they meet.
 * - blunt:   extend, but square the point off at one allowance width from
 *            the corner (very acute corners).
 * - squareA: allowance of A ends square to A's seam line; B's cut line is
 *            extended across it ("extended and squared").
 * - squareB: the same with A and B swapped.
 * - foldA:   A is folded back along its seam line (a hem): the end of A's
 *            allowance is the mirror image of B's cut line, so the hem
 *            follows the taper of the side seam when folded up.
 * - foldB:   the same with A and B swapped.
 * - auto:    foldA/foldB next to a hem edge, otherwise miter, blunted when
 *            the point would stick out more than 3 widths.
 */
import { Pt } from "./model";
import { signedArea, simplifyPolyline } from "./geometry";

export type CornerStyle =
  | "auto"
  | "miter"
  | "blunt"
  | "squareA"
  | "squareB"
  | "foldA"
  | "foldB";

export const CORNER_STYLES: CornerStyle[] = [
  "auto",
  "miter",
  "blunt",
  "squareA",
  "squareB",
  "foldA",
  "foldB",
];

export interface EdgeOffset {
  /** Offset width; > 0 outwards, < 0 inwards. */
  width: number;
  /** Hem edges fold back: corners next to them use foldA/foldB on "auto". */
  hem?: boolean;
  /** Corner at the END of this edge. Default "auto". */
  corner?: CornerStyle;
}

export interface OffsetOptions {
  /** Miter limit for "auto", in multiples of the larger width. Default 3. */
  miterLimit?: number;
  /** Internal joins sharper than this (degrees) get round joins. Default 10. */
  roundAbove?: number;
}

const EPS = 1e-9;
/** Tracing noise removed before offsetting, in pt (≈ 0.26 mm). */
export const NOISE = 0.75;
/** Traced corners are rounded and jagged over about two line widths; ignore vertices this
 * close to an edge's corners (pt, ≈ 2 mm). */
export const CORNER_ROUNDING = 6;

/**
 * Prepare an edge for offsetting: drop tracing noise and the few vertices
 * of a traced corner's rounding, so the corner is treated as sharp.
 */
export function trimCornerRounding(edge: Pt[]): Pt[] {
  if (edge.length <= 2) return edge;
  const a = edge[0];
  const b = edge[edge.length - 1];
  const s = simplifyPolyline(edge, NOISE);
  const L = polylineLength(s);
  const r = Math.min(CORNER_ROUNDING, L / 4);
  const inner = s
    .slice(1, -1)
    .filter((p) => distance(p, a) > r && distance(p, b) > r);
  return [a, ...inner, b];
}

// ---------------------------------------------------------------------------
// Vector helpers
// ---------------------------------------------------------------------------

export const add = (a: Pt, b: Pt): Pt => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a: Pt, b: Pt): Pt => ({ x: a.x - b.x, y: a.y - b.y });
export const mul = (a: Pt, k: number): Pt => ({ x: a.x * k, y: a.y * k });
export const dot = (a: Pt, b: Pt): number => a.x * b.x + a.y * b.y;
export const cross = (a: Pt, b: Pt): number => a.x * b.y - a.y * b.x;
export const len = (a: Pt): number => Math.hypot(a.x, a.y);
export function unit(a: Pt): Pt {
  const l = len(a);
  return l < EPS ? { x: 0, y: 0 } : { x: a.x / l, y: a.y / l };
}
const distance = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

/** +1 if the polygon's signed area is positive (clockwise on screen), else −1. */
export function orientationOf(poly: Pt[]): 1 | -1 {
  return signedArea(poly) >= 0 ? 1 : -1;
}

/** Outward unit normal of the direction `d` for a polygon of orientation `o`. */
export function outwardNormal(d: Pt, o: 1 | -1): Pt {
  const u = unit(d);
  return { x: o * u.y, y: -o * u.x };
}

/**
 * Intersection of the lines p + t·d and q + s·e. Returns t, or null when the
 * lines are (nearly) parallel.
 */
export function intersectLines(p: Pt, d: Pt, q: Pt, e: Pt): number | null {
  const den = cross(d, e);
  if (Math.abs(den) < 1e-12 * Math.max(1, len(d) * len(e))) return null;
  return cross(sub(q, p), e) / den;
}

/** Reflect point `p` across the line through `c` with direction `u`. */
export function reflectPoint(p: Pt, c: Pt, u: Pt): Pt {
  const n = unit(u);
  const v = sub(p, c);
  return add(c, sub(mul(n, 2 * dot(v, n)), v));
}

/** Reflect direction `d` across a line with direction `u`. */
export function reflectDir(d: Pt, u: Pt): Pt {
  const n = unit(u);
  return sub(mul(n, 2 * dot(d, n)), d);
}

/** Segment intersection (proper or touching). Returns [t, u] or null. */
export function segmentIntersection(
  a: Pt,
  b: Pt,
  c: Pt,
  d: Pt,
): [number, number] | null {
  const r = sub(b, a);
  const s = sub(d, c);
  const den = cross(r, s);
  if (Math.abs(den) < 1e-14) return null;
  const qp = sub(c, a);
  const t = cross(qp, s) / den;
  const u = cross(qp, r) / den;
  if (t < -1e-12 || t > 1 + 1e-12 || u < -1e-12 || u > 1 + 1e-12) return null;
  return [t, u];
}

/** Remove consecutive duplicates (and a closing duplicate). */
export function cleanPolyline(pts: Pt[], closed: boolean, eps = 1e-7): Pt[] {
  const out: Pt[] = [];
  for (const p of pts) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    if (out.length && distance(out[out.length - 1], p) <= eps) continue;
    out.push(p);
  }
  if (closed) {
    while (out.length > 1 && distance(out[0], out[out.length - 1]) <= eps) {
      out.pop();
    }
  }
  return out;
}

export function polylineLength(pts: Pt[]): number {
  let l = 0;
  for (let i = 1; i < pts.length; i++) l += distance(pts[i - 1], pts[i]);
  return l;
}

/** Point at arc length `s` along a polyline (clamped). */
export function pointAtLength(pts: Pt[], s: number): Pt {
  if (pts.length === 0) return { x: 0, y: 0 };
  if (s <= 0) return pts[0];
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const l = distance(pts[i - 1], pts[i]);
    if (acc + l >= s && l > 0) {
      const t = (s - acc) / l;
      return add(pts[i - 1], mul(sub(pts[i], pts[i - 1]), t));
    }
    acc += l;
  }
  return pts[pts.length - 1];
}

/** Sub-polyline between arc lengths s0 < s1. */
export function slicePolyline(pts: Pt[], s0: number, s1: number): Pt[] {
  const out: Pt[] = [pointAtLength(pts, s0)];
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    acc += distance(pts[i - 1], pts[i]);
    if (acc > s0 && acc < s1) out.push(pts[i]);
  }
  out.push(pointAtLength(pts, s1));
  return cleanPolyline(out, false);
}

// ---------------------------------------------------------------------------
// Edges
// ---------------------------------------------------------------------------

/** Sorted, unique, in-range corner indices. */
export function normalizeCorners(corners: number[], n: number): number[] {
  return Array.from(
    new Set(
      corners
        .map((c) => Math.round(c))
        .filter((c) => Number.isFinite(c) && c >= 0 && c < n),
    ),
  ).sort((a, b) => a - b);
}

/**
 * Split a closed outline into edges at the corner indices. With no corners
 * the result is one edge that starts and ends at vertex 0.
 */
export function splitEdges(outline: Pt[], corners: number[]): Pt[][] {
  const n = outline.length;
  const cs = normalizeCorners(corners, n);
  if (cs.length === 0) return [[...outline, outline[0]]];
  const edges: Pt[][] = [];
  for (let k = 0; k < cs.length; k++) {
    const from = cs[k];
    const to = cs[(k + 1) % cs.length];
    const e: Pt[] = [];
    let i = from;
    e.push(outline[i]);
    do {
      i = (i + 1) % n;
      e.push(outline[i]);
    } while (i !== to);
    edges.push(e);
  }
  return edges;
}

/**
 * Turn angle (degrees, 0 = straight) at every vertex, measured over chords
 * of about `window` length on each side so that the many tiny steps of a
 * traced curve don't count as corners.
 */
export function turnAngles(poly: Pt[], window: number): number[] {
  const n = poly.length;
  const res: number[] = [];
  for (let i = 0; i < n; i++) {
    const p = poly[i];
    let back = p;
    let acc = 0;
    for (let k = 1; k < n; k++) {
      const q = poly[(i - k + n) % n];
      acc += distance(q, poly[(i - k + 1 + n) % n]);
      back = q;
      if (acc >= window) break;
    }
    let fwd = p;
    acc = 0;
    for (let k = 1; k < n; k++) {
      const q = poly[(i + k) % n];
      acc += distance(q, poly[(i + k - 1) % n]);
      fwd = q;
      if (acc >= window) break;
    }
    const d1 = sub(p, back);
    const d2 = sub(fwd, p);
    if (len(d1) < EPS || len(d2) < EPS) {
      res.push(0);
      continue;
    }
    const a = Math.atan2(cross(d1, d2), dot(d1, d2));
    res.push(Math.abs((a * 180) / Math.PI));
  }
  return res;
}

/**
 * Detect corners of an outline: vertices that turn by more than `minAngle`
 * degrees over a chord window, keeping only the sharpest vertex within a
 * window. Works for clean vector outlines and for traced raster outlines.
 */
export function detectCorners(
  poly: Pt[],
  options: { minAngle?: number; window?: number } = {},
): number[] {
  const n = poly.length;
  if (n < 3) return [];
  const minAngle = options.minAngle ?? 35;
  const window = options.window ?? 8;
  const score = turnAngles(poly, window);
  // Arc position of every vertex, for window distances.
  const pos: number[] = [0];
  for (let i = 1; i < n; i++)
    pos.push(pos[i - 1] + distance(poly[i - 1], poly[i]));
  const total = pos[n - 1] + distance(poly[n - 1], poly[0]);
  const gap = (i: number, j: number) => {
    const d = Math.abs(pos[i] - pos[j]);
    return Math.min(d, total - d);
  };
  // Greedy non-maximum suppression: strongest first, nothing within the
  // window of a kept corner (ties keep the lower index).
  const order = score
    .map((v, i) => i)
    .filter((i) => score[i] >= minAngle)
    .sort((x, y) => score[y] - score[x] || x - y);
  const keep: number[] = [];
  for (const i of order) {
    if (keep.every((k) => gap(i, k) > window)) keep.push(i);
  }
  keep.sort((x, y) => x - y);
  return keep;
}

// ---------------------------------------------------------------------------
// Offsetting
// ---------------------------------------------------------------------------

function arcBetween(
  center: Pt,
  from: Pt,
  to: Pt,
  radius: number,
  maxStepDeg = 10,
): Pt[] {
  const a0 = Math.atan2(from.y - center.y, from.x - center.x);
  let a1 = Math.atan2(to.y - center.y, to.x - center.x);
  let sweep = a1 - a0;
  while (sweep > Math.PI) sweep -= 2 * Math.PI;
  while (sweep < -Math.PI) sweep += 2 * Math.PI;
  a1 = a0 + sweep;
  const n = Math.max(
    1,
    Math.ceil(Math.abs(sweep) / ((maxStepDeg * Math.PI) / 180)),
  );
  const pts: Pt[] = [];
  for (let i = 1; i < n; i++) {
    const a = a0 + (sweep * i) / n;
    pts.push({
      x: center.x + radius * Math.cos(a),
      y: center.y + radius * Math.sin(a),
    });
  }
  return pts;
}

/**
 * Offset an open polyline by `w` (positive = outward for a polygon of
 * orientation `o`). Internal joins: lines are intersected; on the outer side
 * of a sharp turn a round join keeps the distance exact along curves. Loops
 * are left for `removeLoops`.
 */
export function offsetPolyline(
  pts: Pt[],
  w: number,
  o: 1 | -1,
  roundAbove = 10,
): Pt[] {
  const p = cleanPolyline(pts, false);
  if (p.length < 2) return p.slice();
  if (Math.abs(w) < EPS) return p;
  const out: Pt[] = [];
  // Traced outlines have stair-step noise much smaller than the allowance.
  // At vertices where the curve is straight-ish over a window, offset along
  // the windowed normal instead of intersecting the tiny segments.
  const window = Math.max(4, Math.min(Math.abs(w) * 0.6, 16));
  const arc: number[] = [0];
  for (let i = 1; i < p.length; i++)
    arc.push(arc[i - 1] + distance(p[i - 1], p[i]));
  const segs = [];
  for (let i = 0; i + 1 < p.length; i++) {
    const d = unit(sub(p[i + 1], p[i]));
    const n = outwardNormal(d, o);
    segs.push({ a: add(p[i], mul(n, w)), b: add(p[i + 1], mul(n, w)), d });
  }
  out.push(segs[0].a);
  for (let i = 1; i < segs.length; i++) {
    const s1 = segs[i - 1];
    const s2 = segs[i];
    const v = p[i];
    const back = pointAtLength(p, arc[i] - window);
    const fwd = pointAtLength(p, arc[i] + window);
    const d1 = sub(v, back);
    const d2 = sub(fwd, v);
    if (len(d1) > EPS && len(d2) > EPS) {
      const wTurn = Math.abs(
        (Math.atan2(cross(d1, d2), dot(d1, d2)) * 180) / Math.PI,
      );
      if (wTurn < 25) {
        out.push(add(v, mul(outwardNormal(sub(fwd, back), o), w)));
        continue;
      }
    }
    const t = intersectLines(s1.b, s1.d, s2.a, s2.d);
    const turn = Math.abs(
      (Math.atan2(cross(s1.d, s2.d), dot(s1.d, s2.d)) * 180) / Math.PI,
    );
    if (t === null) {
      out.push(s1.b);
      if (distance(s1.b, s2.a) > EPS) out.push(s2.a);
      continue;
    }
    if (t > 0) {
      // Offsets diverge: outer side of the turn.
      if (turn > roundAbove) {
        out.push(s1.b, ...arcBetween(v, s1.b, s2.a, Math.abs(w)), s2.a);
      } else {
        out.push(add(s1.b, mul(s1.d, t)));
      }
    } else if (-t > 4 * Math.abs(w) + 1e-6) {
      // Near-hairpin overlap: keep both ends, the loop is removed later.
      out.push(s1.b, s2.a);
    } else {
      out.push(add(s1.b, mul(s1.d, t)));
    }
  }
  out.push(segs[segs.length - 1].b);
  return out;
}

/**
 * Direction at the start / end of an edge, over a short chord so that
 * stair-step noise of traced outlines doesn't skew corners.
 */
function startDir(pts: Pt[]): Pt {
  const L = polylineLength(pts);
  const d = sub(pointAtLength(pts, Math.min(12, L / 3)), pts[0]);
  if (len(d) > EPS) return unit(d);
  for (let i = 1; i < pts.length; i++) {
    const e = sub(pts[i], pts[0]);
    if (len(e) > EPS) return unit(e);
  }
  return { x: 1, y: 0 };
}
function endDir(pts: Pt[]): Pt {
  return mul(startDir([...pts].reverse()), -1);
}

export function resolveCornerStyle(
  style: CornerStyle | undefined,
  hemA: boolean,
  hemB: boolean,
): CornerStyle {
  if (style && style !== "auto") return style;
  if (hemA && !hemB) return "foldA";
  if (hemB && !hemA) return "foldB";
  return "auto";
}

/**
 * Points of the allowance boundary around one corner `c`.
 * dA: direction of edge A arriving at c; dB: direction of edge B leaving c.
 */
export function cornerPoints(
  c: Pt,
  dA: Pt,
  wA: number,
  dB: Pt,
  wB: number,
  o: 1 | -1,
  style: CornerStyle,
  miterLimit = 3,
): Pt[] {
  const nA = outwardNormal(dA, o);
  const nB = outwardNormal(dB, o);
  const pA = add(c, mul(nA, wA));
  const pB = add(c, mul(nB, wB));
  const maxW = Math.max(Math.abs(wA), Math.abs(wB));
  if (maxW < EPS) return [c];
  const sane = (pts: Pt[]) =>
    pts.every(
      (p) =>
        Number.isFinite(p.x) &&
        Number.isFinite(p.y) &&
        distance(p, c) <= 12 * maxW + 1e-6,
    );

  const miter = (limit: number): Pt[] => {
    const t = intersectLines(pA, dA, pB, dB);
    if (t === null) return distance(pA, pB) < 1e-7 ? [pA] : [pA, pB];
    const x = add(pA, mul(dA, t));
    if (t <= 0) {
      // Concave (or inward) corner: the offsets overlap; trim at the meeting
      // point. Nearly parallel lines of different widths meet far back
      // (past the edge's start): step straight across instead.
      if (-t > 4 * maxW) return [pA, pB];
      return [x];
    }
    const lim = limit * maxW;
    if (distance(x, c) <= lim + 1e-9) return [x];
    // Square the point off perpendicular to its direction, `lim` from c.
    const u = unit(sub(x, c));
    const da = dot(dA, u);
    const db = dot(dB, u);
    if (Math.abs(da) < EPS || Math.abs(db) < EPS) return [x];
    const sa = (lim - dot(sub(pA, c), u)) / da;
    const sb = (lim - dot(sub(pB, c), u)) / db;
    const qa = add(pA, mul(dA, Math.max(0, sa)));
    const qb = add(pB, mul(dB, Math.min(0, sb)));
    return [qa, qb];
  };

  const convex = (() => {
    const t = intersectLines(pA, dA, pB, dB);
    return t !== null && t > 0;
  })();

  switch (style) {
    case "miter":
      return miter(12);
    case "blunt":
      return miter(1);
    case "auto":
      return miter(miterLimit);
    case "squareA": {
      if (!convex) return miter(miterLimit);
      const s = intersectLines(c, dA, pB, dB);
      if (s === null || s < -1e-9) return miter(miterLimit);
      const q1 = add(c, mul(dA, s));
      const q2 = add(q1, mul(nA, wA));
      const r = [q2, q1];
      return sane(r) ? r : miter(miterLimit);
    }
    case "squareB": {
      if (!convex) return miter(miterLimit);
      const back = mul(dB, -1);
      const s = intersectLines(c, back, pA, dA);
      if (s === null || s < -1e-9) return miter(miterLimit);
      const q1 = add(c, mul(back, s));
      const q2 = add(q1, mul(nB, wB));
      const r = [q1, q2];
      return sane(r) ? r : miter(miterLimit);
    }
    case "foldA": {
      // A folds back along its seam line (axis through c along dA).
      const pB2 = reflectPoint(pB, c, dA);
      const dB2 = reflectDir(dB, dA);
      const t2 = intersectLines(pA, dA, pB2, dB2);
      const t1 = intersectLines(pB, dB, c, dA);
      if (t2 === null || t1 === null) return miter(miterLimit);
      const p2 = add(pA, mul(dA, t2));
      const p1 = add(pB, mul(dB, t1));
      const r = [p2, p1];
      return sane(r) ? r : miter(miterLimit);
    }
    case "foldB": {
      const pA2 = reflectPoint(pA, c, dB);
      const dA2 = reflectDir(dA, dB);
      const t1 = intersectLines(pA, dA, c, dB);
      const t2 = intersectLines(pB, dB, pA2, dA2);
      if (t1 === null || t2 === null) return miter(miterLimit);
      const p1 = add(pA, mul(dA, t1));
      const p2 = add(pB, mul(dB, t2));
      const r = [p1, p2];
      return sane(r) ? r : miter(miterLimit);
    }
  }
}

/**
 * Offset a closed outline edge by edge. `corners` are vertex indices;
 * `edges[i]` describes edge i (from corner i to corner i+1). Returns the
 * offset polygon (self-intersections removed) and, per corner (aligned
 * with the sorted corner indices, i.e. the start of each edge), the first
 * point produced for it (useful to find the corners again).
 */
export function offsetOutline(
  outline: Pt[],
  corners: number[],
  edges: EdgeOffset[],
  options: OffsetOptions = {},
): { polygon: Pt[]; cornerPoints: Pt[] } {
  const poly = cleanPolyline(outline, true);
  if (poly.length < 3) return { polygon: poly, cornerPoints: [] };
  const o = orientationOf(poly);
  const roundAbove = options.roundAbove ?? 10;
  const limit = options.miterLimit ?? 3;
  // Re-map corners after cleaning by nearest vertex.
  const cs = normalizeCorners(
    corners.map((ci) => {
      const p = outline[ci];
      if (!p) return -1;
      let best = -1;
      let bd = Infinity;
      poly.forEach((q, j) => {
        const d = distance(p, q);
        if (d < bd) {
          bd = d;
          best = j;
        }
      });
      return best;
    }),
    poly.length,
  );

  if (cs.length === 0) {
    // One smooth closed edge.
    const w = edges[0]?.width ?? 0;
    if (Math.abs(w) < EPS) return { polygon: poly, cornerPoints: [] };
    const closed = [...poly, poly[0], poly[1]];
    const off = offsetPolyline(closed, w, o, roundAbove);
    // Drop the duplicated wrap: the first point belongs to segment 0, the
    // last to segment 1 (again); keep the join at vertex 0/1 from the end.
    const ring = off.slice(1, off.length - 1);
    return { polygon: removeLoops(ring, o), cornerPoints: [] };
  }

  // Remove sub-millimetre tracing noise (stair steps) from each edge; the
  // ends (corners) are kept exactly.
  const parts = splitEdges(poly, cs).map((e) => trimCornerRounding(e));
  const k = parts.length;
  const widths = parts.map((_, i) => edges[i]?.width ?? 0);
  const offs = parts.map((e, i) => offsetPolyline(e, widths[i], o, roundAbove));
  const result: Pt[] = [];
  const cornerPts: Pt[] = [];
  // Corner c_i is where edge i starts (end of edge i−1). Emit it first so
  // the polygon starts at corner 0 and corner indices stay increasing.
  for (let i = 0; i < k; i++) {
    const prev = (i - 1 + k) % k;
    const c = parts[i][0];
    const style = resolveCornerStyle(
      edges[prev]?.corner,
      !!edges[prev]?.hem && widths[prev] > 0,
      !!edges[i]?.hem && widths[i] > 0,
    );
    const pts = cornerPoints(
      c,
      endDir(parts[prev]),
      widths[prev],
      startDir(parts[i]),
      widths[i],
      o,
      style,
      limit,
    );
    cornerPts.push(pts[0]);
    result.push(...pts);
    const off = offs[i];
    for (let j = 1; j < off.length - 1; j++) result.push(off[j]);
  }
  return { polygon: removeLoops(result, o), cornerPoints: cornerPts };
}

// ---------------------------------------------------------------------------
// Loop removal
// ---------------------------------------------------------------------------

function bboxOverlap(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  return !(
    Math.max(a.x, b.x) < Math.min(c.x, d.x) - 1e-9 ||
    Math.max(c.x, d.x) < Math.min(a.x, b.x) - 1e-9 ||
    Math.max(a.y, b.y) < Math.min(c.y, d.y) - 1e-9 ||
    Math.max(c.y, d.y) < Math.min(a.y, b.y) - 1e-9
  );
}

/** First self-intersection (i < j, non-adjacent segments) or null. */
function findSelfIntersection(
  poly: Pt[],
  startI = 0,
): { i: number; j: number; p: Pt } | null {
  const n = poly.length;
  for (let i = startI; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue; // adjacent through the wrap
      const c = poly[j];
      const d = poly[(j + 1) % n];
      if (!bboxOverlap(a, b, c, d)) continue;
      const hit = segmentIntersection(a, b, c, d);
      if (!hit) continue;
      const [t, u] = hit;
      // Ignore touching at shared vertices of nearly-adjacent segments.
      if ((t > 1 - 1e-9 && u < 1e-9) || (t < 1e-9 && u > 1 - 1e-9)) continue;
      return { i, j, p: add(a, mul(sub(b, a), t)) };
    }
  }
  return null;
}

/**
 * Remove zero-width spikes from a closed polygon: runs where the boundary
 * goes out and comes straight back along itself (a cut along an edge).
 */
export function removeSpikes(poly: Pt[], tol = 1e-6): Pt[] {
  const reverses = (a: Pt, b: Pt, c: Pt) => {
    const u = sub(b, a);
    const v = sub(c, b);
    const lu = len(u);
    const lv = len(v);
    if (lu < tol || lv < tol) return true;
    // Straight back (within ~0.5°).
    return dot(u, v) / (lu * lv) < -0.99996;
  };
  let pts = poly.slice();
  for (let pass = 0; pass < 3; pass++) {
    const st: Pt[] = [];
    for (const p of pts) {
      st.push(p);
      while (
        st.length >= 3 &&
        reverses(st[st.length - 3], st[st.length - 2], p)
      ) {
        st.splice(st.length - 2, 1);
      }
      if (st.length >= 2 && distance(st[st.length - 2], p) < tol) st.pop();
    }
    // Rotate so the wrap-around joint is checked on the next pass.
    const h = Math.floor(st.length / 2);
    const next = [...st.slice(h), ...st.slice(0, h)];
    if (next.length === pts.length) {
      pts = next;
      break;
    }
    pts = next;
  }
  return pts.length >= 3 ? pts : [];
}

/**
 * Remove self-intersection loops from an offset polygon. Loops wound the
 * wrong way (the "swallowtails" of offsets around tight curves and concave
 * corners) are dropped; if the polygon splits into several correctly wound
 * parts, the largest is kept.
 */
export function removeLoops(input: Pt[], o: 1 | -1): Pt[] {
  let poly = cleanPolyline(input, true);
  let guard = 0;
  let start = 0;
  while (poly.length > 3 && guard++ < 5000) {
    const hit = findSelfIntersection(poly, start);
    if (!hit) break;
    const { i, j, p } = hit;
    const inner = [p, ...poly.slice(i + 1, j + 1)];
    const outer = [...poly.slice(0, i + 1), p, ...poly.slice(j + 1)];
    const ai = signedArea(inner);
    const ao = signedArea(outer);
    const innerOk = Math.sign(ai) === o && Math.abs(ai) > 1e-9;
    const outerOk = Math.sign(ao) === o && Math.abs(ao) > 1e-9;
    if (!innerOk || (outerOk && Math.abs(ao) >= Math.abs(ai))) {
      poly = cleanPolyline(outer, true);
      start = Math.max(0, i - 1);
    } else {
      poly = cleanPolyline(inner, true);
      start = 0;
    }
  }
  return poly;
}

// ---------------------------------------------------------------------------
// Darts
// ---------------------------------------------------------------------------

export interface DartGeometry {
  /** End of leg A on the seam line. */
  legA: Pt;
  apex: Pt;
  /** End of leg B on the seam line. */
  legB: Pt;
  /** Side the dart intake is pressed toward. */
  pressToward: "A" | "B";
}

/** First intersection of the ray p + t·d (t ≥ tMin) with a closed polygon. */
export function rayPolygonHit(
  p: Pt,
  d: Pt,
  poly: Pt[],
  tMin = 0,
): { t: number; seg: number; u: number; point: Pt } | null {
  let best: { t: number; seg: number; u: number; point: Pt } | null = null;
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    const s = sub(b, a);
    const den = cross(d, s);
    if (Math.abs(den) < 1e-14) continue;
    const t = cross(sub(a, p), s) / den;
    const u = cross(sub(a, p), d) / den;
    if (u < -1e-12 || u > 1 + 1e-12 || t < tMin - 1e-9) continue;
    if (!best || t < best.t) best = { t, seg: i, u, point: add(p, mul(d, t)) };
  }
  return best;
}

/**
 * Shape the cut line across a dart opening (the "dart cap"): fold the dart
 * closed, press it toward one side, cut along that side's cut line, unfold.
 * The cap of the half next to the pressed-toward leg is the mirror image of
 * that side's cut line across the leg; the other half mirrors it across the
 * dart's centre line. Returns the new cut polygon, or null if the dart legs
 * don't reach the cut line (not feasible).
 */
export function applyDartCap(cut: Pt[], dart: DartGeometry): Pt[] | null {
  const n = cut.length;
  if (n < 3) return null;
  const toward = dart.pressToward;
  const legNear = toward === "A" ? dart.legA : dart.legB;
  const legFar = toward === "A" ? dart.legB : dart.legA;
  const uNear = unit(sub(legNear, dart.apex));
  const uFar = unit(sub(legFar, dart.apex));
  if (len(uNear) < EPS || len(uFar) < EPS) return null;
  const angle = Math.acos(Math.max(-1, Math.min(1, dot(uNear, uFar))));
  if (angle < 1e-4 || angle > Math.PI * 0.9) return null;
  const hNear = rayPolygonHit(
    dart.apex,
    uNear,
    cut,
    distance(dart.apex, legNear) * 0.98,
  );
  const hFar = rayPolygonHit(
    dart.apex,
    uFar,
    cut,
    distance(dart.apex, legFar) * 0.98,
  );
  if (!hNear || !hFar) return null;
  // Position along the boundary, in segments.
  const posNear = hNear.seg + hNear.u;
  const posFar = hFar.seg + hFar.u;
  // The dart opening is the shorter way round from near to far.
  const forwardFromNear =
    (posFar - posNear + n) % n <= (posNear - posFar + n) % n;
  const sa = cut[hNear.seg];
  const sb = cut[(hNear.seg + 1) % n];
  // Direction along the cut line pointing away from the dart.
  const awayDir = forwardFromNear ? unit(sub(sa, sb)) : unit(sub(sb, sa));
  if (len(awayDir) < EPS) return null;
  const centre = unit(add(uNear, uFar));
  // Mirror the near-side cut line across the near leg.
  const mDir = reflectDir(awayDir, uNear);
  const tPeak = intersectLines(hNear.point, mDir, dart.apex, centre);
  if (tPeak === null) return null;
  const peak = add(hNear.point, mul(mDir, tPeak));
  const farMirror = reflectPoint(hNear.point, dart.apex, centre);
  const span = distance(hNear.point, hFar.point);
  if (distance(peak, hNear.point) > 6 * span + 1e-6) return null;
  // Rebuild: keep the boundary outside the dart opening, insert the cap.
  const walk = (
    from: { seg: number; u: number; point: Pt },
    to: { seg: number; u: number; point: Pt },
  ): Pt[] => {
    // Boundary from `from` forward (increasing index) to `to`.
    const pts: Pt[] = [from.point];
    if (from.seg === to.seg && to.u > from.u) return [...pts, to.point];
    let i = (from.seg + 1) % n;
    for (let k = 0; k < n; k++) {
      pts.push(cut[i]);
      if (i === to.seg) break;
      i = (i + 1) % n;
    }
    pts.push(to.point);
    return pts;
  };
  const out: Pt[] = forwardFromNear
    ? [...walk(hFar, hNear), peak, farMirror]
    : [...walk(hNear, hFar), farMirror, peak];
  return cleanPolyline(out, true);
}

// ---------------------------------------------------------------------------
// Splitting and clipping
// ---------------------------------------------------------------------------

/**
 * Cut a closed polygon along an open path that crosses it. The path's first
 * and last crossings of the boundary define the cut. Returns the two sides,
 * or null if the path doesn't cross the polygon twice.
 */
export function splitByPath(poly: Pt[], path: Pt[]): [Pt[], Pt[]] | null {
  const n = poly.length;
  const hits: { s: number; seg: number; t: number; p: Pt; k: number }[] = [];
  let acc = 0;
  for (let k = 0; k + 1 < path.length; k++) {
    const a = path[k];
    const b = path[k + 1];
    const l = distance(a, b);
    for (let i = 0; i < n; i++) {
      const h = segmentIntersection(a, b, poly[i], poly[(i + 1) % n]);
      if (!h) continue;
      hits.push({
        s: acc + h[0] * l,
        seg: i,
        t: h[1],
        p: add(a, mul(sub(b, a), h[0])),
        k,
      });
    }
    acc += l;
  }
  if (hits.length < 2) return null;
  hits.sort((x, y) => x.s - y.s);
  const h0 = hits[0];
  const h1 = hits[hits.length - 1];
  if (h1.s - h0.s < 1e-9) return null;
  const inner: Pt[] = [h0.p];
  for (let k = h0.k + 1; k <= h1.k; k++) inner.push(path[k]);
  inner.push(h1.p);
  // Boundary from h1 forward to h0, and from h0 forward to h1.
  const walk = (from: typeof h0, to: typeof h0): Pt[] => {
    const out: Pt[] = [from.p];
    if (from.seg === to.seg && to.t >= from.t) {
      out.push(to.p);
      return out;
    }
    let i = (from.seg + 1) % n;
    let guard = 0;
    while (guard++ <= n) {
      out.push(poly[i]);
      if (i === to.seg) break;
      i = (i + 1) % n;
    }
    out.push(to.p);
    return out;
  };
  const sideA = cleanPolyline(
    [...walk(h1, h0), ...inner.slice(1, inner.length - 1)],
    true,
  );
  const sideB = cleanPolyline(
    [...walk(h0, h1), ...inner.slice(1, inner.length - 1).reverse()],
    true,
  );
  return [sideA, sideB];
}

/**
 * Keep the part of a polygon on the side of the line (p, d) where
 * cross(d, x − p) ≥ 0 (Sutherland–Hodgman against one half-plane).
 */
export function clipHalfPlane(poly: Pt[], p: Pt, d: Pt): Pt[] {
  const side = (x: Pt) => cross(d, sub(x, p));
  const out: Pt[] = [];
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    const sa = side(a);
    const sb = side(b);
    if (sa >= 0) out.push(a);
    if (sa >= 0 !== sb >= 0) {
      const t = sa / (sa - sb);
      out.push(add(a, mul(sub(b, a), t)));
    }
  }
  return cleanPolyline(out, true);
}

/** Uniform offset of a closed outline (all edges, miter/auto corners). */
export function offsetUniform(outline: Pt[], w: number): Pt[] {
  const cs = detectCorners(outline);
  return offsetOutline(
    outline,
    cs,
    (cs.length ? cs : [0]).map(() => ({ width: w, corner: "miter" })),
  ).polygon;
}
