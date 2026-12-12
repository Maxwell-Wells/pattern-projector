/**
 * Polygon collision and clearance tests for fabric layouts (LAY-01, D#14).
 * Pure functions, pt units. Polygons are closed (last point joins the first).
 */
import { Pt, PtRect } from "@/_lib/pieces/model";
import { bounds, pointInPolygon } from "@/_lib/pieces/geometry";

export interface Shape {
  polys: Pt[][];
  box: PtRect;
}

export function makeShape(polys: Pt[][]): Shape {
  const all = polys.flat();
  return { polys, box: bounds(all) };
}

export function boxesNear(a: PtRect, b: PtRect, gap: number): boolean {
  return !(
    a.x + a.width + gap <= b.x ||
    b.x + b.width + gap <= a.x ||
    a.y + a.height + gap <= b.y ||
    b.y + b.height + gap <= a.y
  );
}

function cross(o: Pt, a: Pt, b: Pt): number {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}

/** Proper or touching intersection of segments ab and cd. */
export function segmentsIntersect(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const d1 = cross(c, d, a);
  const d2 = cross(c, d, b);
  const d3 = cross(a, b, c);
  const d4 = cross(a, b, d);
  if (
    ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) &&
    ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))
  ) {
    return true;
  }
  const on = (p: Pt, q: Pt, r: Pt) =>
    Math.min(p.x, q.x) <= r.x &&
    r.x <= Math.max(p.x, q.x) &&
    Math.min(p.y, q.y) <= r.y &&
    r.y <= Math.max(p.y, q.y);
  if (d1 === 0 && on(c, d, a)) return true;
  if (d2 === 0 && on(c, d, b)) return true;
  if (d3 === 0 && on(a, b, c)) return true;
  if (d4 === 0 && on(a, b, d)) return true;
  return false;
}

function segDist(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  let t = l2 === 0 ? 0 : ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

export function segmentDistance(a: Pt, b: Pt, c: Pt, d: Pt): number {
  if (segmentsIntersect(a, b, c, d)) return 0;
  return Math.min(
    segDist(a, c, d),
    segDist(b, c, d),
    segDist(c, a, b),
    segDist(d, a, b),
  );
}

/** Whether two simple polygons overlap (interiors or edges). */
export function polygonsIntersect(a: Pt[], b: Pt[]): boolean {
  if (a.length < 3 || b.length < 3) return false;
  for (let i = 0; i < a.length; i++) {
    const a1 = a[i];
    const a2 = a[(i + 1) % a.length];
    for (let j = 0; j < b.length; j++) {
      if (segmentsIntersect(a1, a2, b[j], b[(j + 1) % b.length])) return true;
    }
  }
  return pointInPolygon(a[0], b) || pointInPolygon(b[0], a);
}

/** Minimum distance between two polygons; 0 when they overlap. */
export function polygonDistance(a: Pt[], b: Pt[], stopBelow = 0): number {
  if (polygonsIntersect(a, b)) return 0;
  let best = Infinity;
  for (let i = 0; i < a.length; i++) {
    const a1 = a[i];
    const a2 = a[(i + 1) % a.length];
    for (let j = 0; j < b.length; j++) {
      const d = segmentDistance(a1, a2, b[j], b[(j + 1) % b.length]);
      if (d < best) {
        best = d;
        if (best < stopBelow) return best;
      }
    }
  }
  return best;
}

/** Distance from a point to a polygon (0 inside). */
export function pointPolygonDistance(p: Pt, poly: Pt[]): number {
  if (pointInPolygon(p, poly)) return 0;
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    best = Math.min(best, segDist(p, poly[i], poly[(i + 1) % poly.length]));
  }
  return best;
}

/**
 * Clearance between two shapes, for overlap/gap checks.
 * Returns "overlap", "tooClose" (less than `gap`) or "ok".
 */
export function clearance(
  a: Shape,
  b: Shape,
  gap: number,
): "overlap" | "tooClose" | "ok" {
  if (!boxesNear(a.box, b.box, gap)) return "ok";
  let min = Infinity;
  for (const pa of a.polys) {
    for (const pb of b.polys) {
      const d = polygonDistance(pa, pb, gap);
      if (d === 0) return "overlap";
      min = Math.min(min, d);
    }
  }
  // Tolerance so pieces nested exactly `gap` apart count as ok.
  return min < gap - 1e-6 ? "tooClose" : "ok";
}

/** True when the shapes overlap or are closer than gap. */
export function collides(a: Shape, b: Shape, gap: number): boolean {
  return clearance(a, b, gap) !== "ok";
}

/** Whether a shape overlaps a circle (flaw). */
export function hitsCircle(s: Shape, c: Pt, r: number): boolean {
  const { box } = s;
  if (
    c.x < box.x - r ||
    c.x > box.x + box.width + r ||
    c.y < box.y - r ||
    c.y > box.y + box.height + r
  ) {
    return false;
  }
  return s.polys.some((p) => pointPolygonDistance(c, p) < r);
}

/**
 * Whether a shape is inside the canvas [0, length] × [0, width].
 * length ≤ 0 means unlimited. `tol` allows tiny numerical overshoot.
 */
export function insideCanvas(
  s: Shape,
  length: number,
  width: number,
  tol = 0.01,
): boolean {
  const { box } = s;
  if (box.x < -tol || box.y < -tol) return false;
  if (box.y + box.height > width + tol) return false;
  if (length > 0 && box.x + box.width > length + tol) return false;
  return true;
}

export function translateShape(s: Shape, dx: number, dy: number): Shape {
  return {
    polys: s.polys.map((p) => p.map((q) => ({ x: q.x + dx, y: q.y + dy }))),
    box: { ...s.box, x: s.box.x + dx, y: s.box.y + dy },
  };
}
