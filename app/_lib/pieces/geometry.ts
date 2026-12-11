/**
 * Pure 2D geometry for pattern pieces: affine transforms, polygon queries and
 * simplification. No DOM, no React.
 */
import { Pt, PtLine, PtRect } from "./model";

/**
 * 2D affine transform in CSS/SVG order [a, b, c, d, e, f]:
 *   x' = a·x + c·y + e
 *   y' = b·x + d·y + f
 */
export type Affine = [number, number, number, number, number, number];

export const IDENTITY: Affine = [1, 0, 0, 1, 0, 0];

/** Returns m1 ∘ m2 (apply m2 first, then m1). */
export function multiply(m1: Affine, m2: Affine): Affine {
  const [a1, b1, c1, d1, e1, f1] = m1;
  const [a2, b2, c2, d2, e2, f2] = m2;
  return [
    a1 * a2 + c1 * b2,
    b1 * a2 + d1 * b2,
    a1 * c2 + c1 * d2,
    b1 * c2 + d1 * d2,
    a1 * e2 + c1 * f2 + e1,
    b1 * e2 + d1 * f2 + f1,
  ];
}

/** Compose transforms left to right as written: compose(A, B, C) = A ∘ B ∘ C. */
export function compose(...ms: Affine[]): Affine {
  return ms.reduce((acc, m) => multiply(acc, m), IDENTITY);
}

export function apply(m: Affine, p: Pt): Pt {
  return {
    x: m[0] * p.x + m[2] * p.y + m[4],
    y: m[1] * p.x + m[3] * p.y + m[5],
  };
}

export function applyAll(m: Affine, pts: Pt[]): Pt[] {
  return pts.map((p) => apply(m, p));
}

export function determinant(m: Affine): number {
  return m[0] * m[3] - m[1] * m[2];
}

export function invert(m: Affine): Affine {
  const [a, b, c, d, e, f] = m;
  const det = determinant(m);
  if (Math.abs(det) < 1e-12) {
    throw new Error("Affine transform is not invertible");
  }
  const ia = d / det;
  const ib = -b / det;
  const ic = -c / det;
  const id = a / det;
  return [ia, ib, ic, id, -(ia * e + ic * f), -(ib * e + id * f)];
}

export function translation(x: number, y: number): Affine {
  return [1, 0, 0, 1, x, y];
}

export function scaling(sx: number, sy: number = sx): Affine {
  return [sx, 0, 0, sy, 0, 0];
}

/** Rotation by `deg` degrees, clockwise on screen (y axis points down). */
export function rotation(deg: number): Affine {
  const r = (deg * Math.PI) / 180;
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  return [cos, sin, -sin, cos, 0, 0];
}

/** Rotation of the transformed x axis, in degrees (−180, 180]. */
export function rotationOf(m: Affine): number {
  return (Math.atan2(m[1], m[0]) * 180) / Math.PI;
}

/** True when the transform mirrors (negative determinant). */
export function isMirrored(m: Affine): boolean {
  return determinant(m) < 0;
}

/** Uniform scale factor of a similarity transform. */
export function scaleOf(m: Affine): number {
  return Math.sqrt(Math.abs(determinant(m)));
}

export function toCssMatrix(m: Affine): string {
  return `matrix(${m.map((v) => round(v, 6)).join(",")})`;
}

/** Normalise an angle in degrees to [0, 360). */
export function normalizeDeg(deg: number): number {
  const r = deg % 360;
  return r < 0 ? r + 360 : r;
}

export function round(v: number, digits = 3): number {
  const f = Math.pow(10, digits);
  return Math.round(v * f) / f;
}

// ---------------------------------------------------------------------------
// Polygons
// ---------------------------------------------------------------------------

/** Signed area (positive when clockwise on screen, i.e. y down). */
export function signedArea(poly: Pt[]): number {
  let s = 0;
  for (let i = 0, n = poly.length; i < n; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % n];
    s += p.x * q.y - q.x * p.y;
  }
  return s / 2;
}

export function area(poly: Pt[]): number {
  return Math.abs(signedArea(poly));
}

/** Area of an outline minus its holes. */
export function areaWithHoles(outline: Pt[], holes: Pt[][] = []): number {
  return holes.reduce((a, h) => a - area(h), area(outline));
}

export function perimeter(poly: Pt[]): number {
  let s = 0;
  for (let i = 0, n = poly.length; i < n; i++) {
    s += dist(poly[i], poly[(i + 1) % n]);
  }
  return s;
}

export function centroid(poly: Pt[]): Pt {
  const a = signedArea(poly);
  if (Math.abs(a) < 1e-9) {
    const b = bounds(poly);
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  }
  let cx = 0;
  let cy = 0;
  for (let i = 0, n = poly.length; i < n; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % n];
    const cross = p.x * q.y - q.x * p.y;
    cx += (p.x + q.x) * cross;
    cy += (p.y + q.y) * cross;
  }
  return { x: cx / (6 * a), y: cy / (6 * a) };
}

export function bounds(pts: Pt[]): PtRect {
  if (pts.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

export function rectCenter(r: PtRect): Pt {
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
}

export function dist(a: Pt, b: Pt): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Even-odd point in polygon test. Points exactly on an edge may go either way. */
export function pointInPolygon(p: Pt, poly: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (
      a.y > p.y !== b.y > p.y &&
      p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x
    ) {
      inside = !inside;
    }
  }
  return inside;
}

export function pointInShape(
  p: Pt,
  outline: Pt[],
  holes: Pt[][] = [],
): boolean {
  if (!pointInPolygon(p, outline)) return false;
  return !holes.some((h) => pointInPolygon(p, h));
}

export function distToSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return dist(p, a);
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

export function distToPolygonEdges(p: Pt, poly: Pt[]): number {
  let d = Infinity;
  for (let i = 0, n = poly.length; i < n; i++) {
    d = Math.min(d, distToSegment(p, poly[i], poly[(i + 1) % n]));
  }
  return d;
}

/**
 * Pole of inaccessibility: the point inside the shape farthest from any edge
 * (a good place for a label). Grid search with iterative refinement; precise
 * to roughly `precision` pt.
 */
export function poleOfInaccessibility(
  outline: Pt[],
  holes: Pt[][] = [],
  precision = 1,
): { point: Pt; distance: number } {
  const b = bounds(outline);
  const rings = [outline, ...holes];
  const signedDist = (p: Pt) => {
    const d = Math.min(...rings.map((r) => distToPolygonEdges(p, r)));
    return pointInShape(p, outline, holes) ? d : -d;
  };
  let best = { point: centroid(outline), distance: -Infinity };
  best.distance = signedDist(best.point);

  let cell = Math.max(b.width, b.height) / 16;
  if (cell <= 0) return { point: best.point, distance: 0 };
  let cx = b.x + b.width / 2;
  let cy = b.y + b.height / 2;
  let halfW = b.width / 2;
  let halfH = b.height / 2;
  for (let iter = 0; iter < 20 && cell > precision / 2; iter++) {
    for (let x = cx - halfW; x <= cx + halfW + 1e-9; x += cell) {
      for (let y = cy - halfH; y <= cy + halfH + 1e-9; y += cell) {
        const p = { x, y };
        const d = signedDist(p);
        if (d > best.distance) best = { point: p, distance: d };
      }
    }
    cx = best.point.x;
    cy = best.point.y;
    halfW = cell * 2;
    halfH = cell * 2;
    cell /= 4;
  }
  return { point: best.point, distance: Math.max(0, best.distance) };
}

/**
 * Douglas–Peucker simplification of an open polyline.
 */
export function simplifyPolyline(pts: Pt[], tolerance: number): Pt[] {
  if (pts.length <= 2) return pts.slice();
  const keep = new Uint8Array(pts.length);
  keep[0] = 1;
  keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop()!;
    let maxD = -1;
    let idx = -1;
    for (let i = s + 1; i < e; i++) {
      const d = distToSegment(pts[i], pts[s], pts[e]);
      if (d > maxD) {
        maxD = d;
        idx = i;
      }
    }
    if (idx >= 0 && maxD > tolerance) {
      keep[idx] = 1;
      stack.push([s, idx], [idx, e]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

/**
 * Douglas–Peucker simplification of a closed polygon (no repeated end point).
 * Splits the ring at the two mutually farthest-apart vertices so the result
 * doesn't depend on where the ring starts.
 */
export function simplifyPolygon(poly: Pt[], tolerance: number): Pt[] {
  const ring = dedupe(poly);
  if (ring.length <= 3) return ring;
  // Pick vertex 0 and the vertex farthest from it as split points.
  let far = 0;
  let farD = -1;
  for (let i = 1; i < ring.length; i++) {
    const d = dist(ring[0], ring[i]);
    if (d > farD) {
      farD = d;
      far = i;
    }
  }
  const a = simplifyPolyline(ring.slice(0, far + 1), tolerance);
  const b = simplifyPolyline([...ring.slice(far), ring[0]], tolerance);
  const result = [...a.slice(0, -1), ...b.slice(0, -1)];
  return result.length >= 3 ? result : ring;
}

/** Remove consecutive duplicate points and a closing duplicate. */
export function dedupe(poly: Pt[], eps = 1e-9): Pt[] {
  const out: Pt[] = [];
  for (const p of poly) {
    const last = out[out.length - 1];
    if (!last || Math.abs(last.x - p.x) > eps || Math.abs(last.y - p.y) > eps) {
      out.push(p);
    }
  }
  if (out.length > 1) {
    const f = out[0];
    const l = out[out.length - 1];
    if (Math.abs(f.x - l.x) <= eps && Math.abs(f.y - l.y) <= eps) out.pop();
  }
  return out;
}

/**
 * Intersections of the infinite line through `line` with the polygon's edges,
 * as parameters t where point = line[0] + t·(line[1] − line[0]). Sorted.
 */
export function linePolygonIntersections(line: PtLine, poly: Pt[]): number[] {
  const [p, q] = line;
  const rx = q.x - p.x;
  const ry = q.y - p.y;
  const ts: number[] = [];
  for (let i = 0, n = poly.length; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    const sx = b.x - a.x;
    const sy = b.y - a.y;
    const denom = rx * sy - ry * sx;
    if (Math.abs(denom) < 1e-12) continue;
    const t = ((a.x - p.x) * sy - (a.y - p.y) * sx) / denom;
    const u = ((a.x - p.x) * ry - (a.y - p.y) * rx) / denom;
    if (u >= 0 && u <= 1) ts.push(t);
  }
  return ts.sort((x, y) => x - y);
}

/**
 * Extend a line so that it crosses the whole polygon, then by `beyond` pt past
 * each side. Returns the original line (extended by `beyond`) if it doesn't
 * cross the polygon.
 */
export function extendAcross(line: PtLine, poly: Pt[], beyond: number): PtLine {
  const [p, q] = line;
  const len = dist(p, q);
  if (len === 0) return line;
  const ts = linePolygonIntersections(line, poly);
  let t0 = Math.min(0, ts.length ? ts[0] : 0);
  let t1 = Math.max(1, ts.length ? ts[ts.length - 1] : 1);
  t0 -= beyond / len;
  t1 += beyond / len;
  const at = (t: number) => ({
    x: p.x + t * (q.x - p.x),
    y: p.y + t * (q.y - p.y),
  });
  return [at(t0), at(t1)];
}

/** Points along a circular arc (angles in degrees, clockwise on screen). */
export function arcPoints(
  center: Pt,
  radius: number,
  startDeg: number,
  endDeg: number,
  maxChordError = 0.1,
): Pt[] {
  const sweep = endDeg - startDeg;
  // chord error e = r(1 − cos(θ/2)) → θ = 2·acos(1 − e/r)
  const step =
    radius > maxChordError
      ? (2 * Math.acos(1 - maxChordError / radius) * 180) / Math.PI
      : 30;
  const n = Math.max(8, Math.ceil(Math.abs(sweep) / Math.min(step, 10)));
  const pts: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const a = ((startDeg + (sweep * i) / n) * Math.PI) / 180;
    pts.push({
      x: center.x + radius * Math.cos(a),
      y: center.y + radius * Math.sin(a),
    });
  }
  return pts;
}

/** SVG path data for an outline plus holes (use fill-rule evenodd). */
export function toPathData(outline: Pt[], holes: Pt[][] = []): string {
  const ring = (r: Pt[]) =>
    r.length === 0
      ? ""
      : "M" + r.map((p) => `${round(p.x)} ${round(p.y)}`).join("L") + "Z";
  return [outline, ...holes].map(ring).join("");
}

export function translatePts(pts: Pt[], dx: number, dy: number): Pt[] {
  return pts.map((p) => ({ x: p.x + dx, y: p.y + dy }));
}
