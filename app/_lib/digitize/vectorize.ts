import { Point } from "@/_lib/point";
import { Mask, createMask } from "./raster";

/** A traced line. `closed` paths do not repeat their first point at the end. */
export interface TracedPath {
  points: Point[];
  closed: boolean;
}

/* ------------------------------------------------------------------ */
/* Skeletonisation (Zhang-Suen thinning)                               */
/* ------------------------------------------------------------------ */

/** Thins ink to one-pixel-wide centrelines. Input is not modified. */
export function skeletonize(mask: Mask): Mask {
  const { width, height } = mask;
  const cur = createMask(width, height);
  cur.data.set(mask.data);
  const d = cur.data;
  const at = (x: number, y: number) =>
    x < 0 || y < 0 || x >= width || y >= height ? 0 : d[y * width + x];
  const toClear: number[] = [];
  let changed = true;
  while (changed) {
    changed = false;
    for (let pass = 0; pass < 2; pass++) {
      toClear.length = 0;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          if (!d[y * width + x]) continue;
          const p2 = at(x, y - 1);
          const p3 = at(x + 1, y - 1);
          const p4 = at(x + 1, y);
          const p5 = at(x + 1, y + 1);
          const p6 = at(x, y + 1);
          const p7 = at(x - 1, y + 1);
          const p8 = at(x - 1, y);
          const p9 = at(x - 1, y - 1);
          const b = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
          if (b < 2 || b > 6) continue;
          const a =
            (!p2 && p3 ? 1 : 0) +
            (!p3 && p4 ? 1 : 0) +
            (!p4 && p5 ? 1 : 0) +
            (!p5 && p6 ? 1 : 0) +
            (!p6 && p7 ? 1 : 0) +
            (!p7 && p8 ? 1 : 0) +
            (!p8 && p9 ? 1 : 0) +
            (!p9 && p2 ? 1 : 0);
          if (a !== 1) continue;
          if (pass === 0) {
            if (p2 * p4 * p6 !== 0 || p4 * p6 * p8 !== 0) continue;
          } else if (p2 * p4 * p8 !== 0 || p2 * p6 * p8 !== 0) {
            continue;
          }
          toClear.push(y * width + x);
        }
      }
      if (toClear.length) changed = true;
      for (const i of toClear) d[i] = 0;
    }
  }
  return cur;
}

/** Walks a one-pixel-wide skeleton into polylines between junctions/endpoints. */
export function skeletonToPaths(skeleton: Mask): TracedPath[] {
  const { width, height, data } = skeleton;
  const on = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < width && y < height && data[y * width + x] === 1;
  const neighbours = (i: number): number[] => {
    const x = i % width;
    const y = (i - x) / width;
    const out: number[] = [];
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        if (!on(x + dx, y + dy)) continue;
        // A diagonal step is redundant when an orthogonal route exists.
        if (dx !== 0 && dy !== 0 && (on(x + dx, y) || on(x, y + dy))) continue;
        out.push((y + dy) * width + x + dx);
      }
    }
    return out;
  };
  const nbrs = new Map<number, number[]>();
  for (let i = 0; i < data.length; i++) if (data[i]) nbrs.set(i, neighbours(i));
  // Redundant-diagonal removal must be symmetric, or a walk can dead-end.
  nbrs.forEach((list, i) => {
    for (const j of list) {
      const back = nbrs.get(j)!;
      if (!back.includes(i)) back.push(i);
    }
  });
  const isNode = (i: number) => nbrs.get(i)!.length !== 2;
  const key = (a: number, b: number) =>
    a < b ? a * data.length + b : b * data.length + a;
  const used = new Set<number>();
  const toPoint = (i: number): Point => ({
    x: (i % width) + 0.5,
    y: Math.floor(i / width) + 0.5,
  });
  const paths: TracedPath[] = [];

  const walk = (start: number, first: number, closed: boolean) => {
    const idx = [start, first];
    used.add(key(start, first));
    let prev = start;
    let cur = first;
    while (true) {
      if (!closed && isNode(cur)) break;
      const next = nbrs
        .get(cur)!
        .find((n) => n !== prev && !used.has(key(cur, n)));
      if (next === undefined) break;
      used.add(key(cur, next));
      idx.push(next);
      if (next === start) break; // back where we began
      prev = cur;
      cur = next;
    }
    // A loop returns to its first pixel; store it as a closed path without repeating it.
    if (idx.length > 2 && idx[idx.length - 1] === idx[0]) {
      idx.pop();
      paths.push({ points: idx.map(toPoint), closed: true });
    } else {
      paths.push({ points: idx.map(toPoint), closed: false });
    }
  };

  for (const [i] of nbrs) {
    if (!isNode(i)) continue;
    for (const n of nbrs.get(i)!) {
      if (!used.has(key(i, n))) walk(i, n, false);
    }
  }
  // Whatever is left is an isolated loop.
  for (const [i, list] of nbrs) {
    if (list.length !== 2) continue;
    if (list.every((n) => used.has(key(i, n)))) continue;
    walk(i, list[0], true);
  }
  return paths.filter((p) => p.points.length >= 2);
}

/* ------------------------------------------------------------------ */
/* Contour tracing (outline of ink regions)                            */
/* ------------------------------------------------------------------ */

/** Traces the boundary of every ink region and hole as closed paths. */
export function traceContours(mask: Mask): TracedPath[] {
  const { width, height, data } = mask;
  const ink = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < width && y < height && data[y * width + x] === 1;
  const vw = width + 1;
  // Directed boundary edges with ink on the right: start vertex -> end vertices.
  const out = new Map<number, number[]>();
  const add = (x0: number, y0: number, x1: number, y1: number) => {
    const a = y0 * vw + x0;
    const list = out.get(a);
    if (list) list.push(y1 * vw + x1);
    else out.set(a, [y1 * vw + x1]);
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!ink(x, y)) continue;
      if (!ink(x, y - 1)) add(x, y, x + 1, y);
      if (!ink(x + 1, y)) add(x + 1, y, x + 1, y + 1);
      if (!ink(x, y + 1)) add(x + 1, y + 1, x, y + 1);
      if (!ink(x - 1, y)) add(x, y + 1, x, y);
    }
  }
  const paths: TracedPath[] = [];
  for (const [startV] of out) {
    while (out.get(startV)?.length) {
      const pts: Point[] = [];
      let v = startV;
      do {
        pts.push({ x: v % vw, y: Math.floor(v / vw) });
        const list = out.get(v);
        if (!list || list.length === 0) break;
        v = list.pop()!;
      } while (v !== startV);
      if (pts.length >= 3) paths.push({ points: pts, closed: true });
    }
  }
  return paths;
}

/** Signed area (positive for clockwise on screen, y down). */
export function signedArea(points: Point[]): number {
  let a = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const q = points[(i + 1) % points.length];
    a += p.x * q.y - q.x * p.y;
  }
  return a / 2;
}

/* ------------------------------------------------------------------ */
/* Simplification and smoothing                                        */
/* ------------------------------------------------------------------ */

function pointSegmentDistance(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(
    0,
    Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2),
  );
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function rdpOpen(points: Point[], epsilon: number): Point[] {
  const n = points.length;
  if (n < 3) return points.slice();
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const stack: [number, number][] = [[0, n - 1]];
  while (stack.length) {
    const [s, e] = stack.pop()!;
    let best = -1;
    let bestD = epsilon;
    for (let i = s + 1; i < e; i++) {
      const d = pointSegmentDistance(points[i], points[s], points[e]);
      if (d > bestD) {
        bestD = d;
        best = i;
      }
    }
    if (best >= 0) {
      keep[best] = 1;
      stack.push([s, best], [best, e]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

/** Ramer-Douglas-Peucker simplification (closed paths keep their loop). */
export function simplifyPath(path: TracedPath, epsilon: number): TracedPath {
  const pts = path.points;
  if (!path.closed) return { ...path, points: rdpOpen(pts, epsilon) };
  if (pts.length < 4) return path;
  // Split a loop at the point farthest from vertex 0, and simplify both halves.
  let far = 0;
  let farD = -1;
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i].x - pts[0].x, pts[i].y - pts[0].y);
    if (d > farD) {
      farD = d;
      far = i;
    }
  }
  const a = rdpOpen(pts.slice(0, far + 1), epsilon);
  const b = rdpOpen([...pts.slice(far), pts[0]], epsilon);
  return { closed: true, points: [...a, ...b.slice(1, -1)] };
}

function turnDegrees(a: Point, b: Point, c: Point): number {
  const v1x = b.x - a.x;
  const v1y = b.y - a.y;
  const v2x = c.x - b.x;
  const v2y = c.y - b.y;
  const l1 = Math.hypot(v1x, v1y);
  const l2 = Math.hypot(v2x, v2y);
  if (l1 === 0 || l2 === 0) return 0;
  const cos = (v1x * v2x + v1y * v2y) / (l1 * l2);
  return (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
}

/**
 * Chaikin corner cutting. Vertices that turn more than `cornerDegrees` stay
 * sharp (pattern corners must remain corners); open path ends are fixed.
 */
export function smoothPath(
  path: TracedPath,
  iterations: number,
  cornerDegrees = 50,
): TracedPath {
  let pts = path.points;
  const closed = path.closed;
  for (let it = 0; it < iterations; it++) {
    const n = pts.length;
    if (n < 3) break;
    const corner = pts.map((p, i) => {
      if (!closed && (i === 0 || i === n - 1)) return true;
      const a = pts[(i - 1 + n) % n];
      const c = pts[(i + 1) % n];
      return turnDegrees(a, p, c) > cornerDegrees;
    });
    const next: Point[] = [];
    const segs = closed ? n : n - 1;
    for (let i = 0; i < segs; i++) {
      const p = pts[i];
      const q = pts[(i + 1) % n];
      if (corner[i]) next.push(p);
      else
        next.push({ x: 0.75 * p.x + 0.25 * q.x, y: 0.75 * p.y + 0.25 * q.y });
      if (!corner[(i + 1) % n]) {
        next.push({ x: 0.25 * p.x + 0.75 * q.x, y: 0.25 * p.y + 0.75 * q.y });
      }
    }
    if (!closed) next.push(pts[n - 1]);
    pts = next;
  }
  return { closed, points: pts };
}

export function pathLength(path: TracedPath): number {
  let len = 0;
  const n = path.points.length;
  const segs = path.closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const a = path.points[i];
    const b = path.points[(i + 1) % n];
    len += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return len;
}

/** Drops paths shorter than minLength (same units as the points). */
export function dropShortPaths(
  paths: TracedPath[],
  minLength: number,
): TracedPath[] {
  return paths.filter((p) => pathLength(p) >= minLength);
}
