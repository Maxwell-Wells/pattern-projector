/**
 * Plane geometry used by the niche modes: segment/polygon intersection,
 * containment, overlap and polygon insetting. Pure; any consistent unit.
 */
import {
  area,
  distToPolygonEdges,
  pointInPolygon,
  signedArea,
} from "../pieces/geometry";
import type { Pt } from "../pieces/model";

const EPS = 1e-9;

/** Whether segments ab and cd properly or improperly intersect. */
export function segmentsIntersect(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const o = (p: Pt, q: Pt, r: Pt) =>
    (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const onSeg = (p: Pt, q: Pt, r: Pt) =>
    Math.min(p.x, r.x) - EPS <= q.x &&
    q.x <= Math.max(p.x, r.x) + EPS &&
    Math.min(p.y, r.y) - EPS <= q.y &&
    q.y <= Math.max(p.y, r.y) + EPS;
  const o1 = o(a, b, c);
  const o2 = o(a, b, d);
  const o3 = o(c, d, a);
  const o4 = o(c, d, b);
  if (
    ((o1 > EPS && o2 < -EPS) || (o1 < -EPS && o2 > EPS)) &&
    ((o3 > EPS && o4 < -EPS) || (o3 < -EPS && o4 > EPS))
  )
    return true;
  if (Math.abs(o1) <= EPS && onSeg(a, c, b)) return true;
  if (Math.abs(o2) <= EPS && onSeg(a, d, b)) return true;
  if (Math.abs(o3) <= EPS && onSeg(c, a, d)) return true;
  if (Math.abs(o4) <= EPS && onSeg(c, b, d)) return true;
  return false;
}

/** Whether any edge of polygon `a` crosses or touches any edge of `b`. */
export function edgesCross(a: Pt[], b: Pt[]): boolean {
  for (let i = 0; i < a.length; i++) {
    const a1 = a[i];
    const a2 = a[(i + 1) % a.length];
    for (let j = 0; j < b.length; j++) {
      if (segmentsIntersect(a1, a2, b[j], b[(j + 1) % b.length])) return true;
    }
  }
  return false;
}

/** Whether two simple polygons share any area (or touch). */
export function polygonsOverlap(a: Pt[], b: Pt[]): boolean {
  if (a.length < 3 || b.length < 3) return false;
  if (edgesCross(a, b)) return true;
  return pointInPolygon(a[0], b) || pointInPolygon(b[0], a);
}

/** Whether `inner` lies completely inside `outer` (edges may not cross). */
export function polygonContained(inner: Pt[], outer: Pt[]): boolean {
  if (inner.length < 3 || outer.length < 3) return false;
  if (!inner.every((p) => pointInPolygon(p, outer))) return false;
  // Edges may leave and re-enter a concave outer polygon.
  for (let i = 0; i < inner.length; i++) {
    const a = inner[i];
    const b = inner[(i + 1) % inner.length];
    for (let j = 0; j < outer.length; j++) {
      const c = outer[j];
      const d = outer[(j + 1) % outer.length];
      if (properCross(a, b, c, d)) return false;
    }
  }
  return true;
}

function properCross(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const o = (p: Pt, q: Pt, r: Pt) =>
    (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const o1 = o(a, b, c);
  const o2 = o(a, b, d);
  const o3 = o(c, d, a);
  const o4 = o(c, d, b);
  return o1 * o2 < -EPS && o3 * o4 < -EPS;
}

/** Whether a disc (centre, radius) touches the polygon (inside or within r of an edge). */
export function discTouchesPolygon(c: Pt, r: number, poly: Pt[]): boolean {
  if (poly.length < 3) return false;
  return pointInPolygon(c, poly) || distToPolygonEdges(c, poly) <= r;
}

/** Fraction (0..1) of polygon `a`'s area that lies inside `b`, by sampling. */
export function overlapFraction(a: Pt[], b: Pt[], samples = 24): number {
  if (a.length < 3 || b.length < 3) return 0;
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const p of a) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  let inA = 0;
  let inBoth = 0;
  for (let i = 0; i < samples; i++) {
    for (let j = 0; j < samples; j++) {
      const p = {
        x: minX + ((i + 0.5) / samples) * (maxX - minX),
        y: minY + ((j + 0.5) / samples) * (maxY - minY),
      };
      if (!pointInPolygon(p, a)) continue;
      inA++;
      if (pointInPolygon(p, b)) inBoth++;
    }
  }
  return inA === 0 ? 0 : inBoth / inA;
}

function lineIntersection(p1: Pt, d1: Pt, p2: Pt, d2: Pt): Pt | null {
  const den = d1.x * d2.y - d1.y * d2.x;
  if (Math.abs(den) < 1e-12) return null;
  const t = ((p2.x - p1.x) * d2.y - (p2.y - p1.y) * d2.x) / den;
  return { x: p1.x + d1.x * t, y: p1.y + d1.y * t };
}

/**
 * Offset a closed polygon inwards by `distance` (outwards when negative),
 * mitring the corners. Edge directions are preserved, so the result has the
 * same vertex count. Mitres are limited to `miterLimit`·distance and fall
 * back to a bevel-free clamp of the corner point. Returns null if the polygon
 * collapses (the inset exceeds the shape's width).
 */
export function insetPolygon(
  poly: Pt[],
  distance: number,
  miterLimit = 4,
): Pt[] | null {
  const n = poly.length;
  if (n < 3) return null;
  const sa = signedArea(poly);
  if (Math.abs(sa) < EPS) return null;
  // Inward normal of an edge: for y-down screen coordinates and positive
  // signed area (clockwise on screen), the inside is to the right of travel.
  const sign = sa > 0 ? 1 : -1;
  const edges = poly.map((p, i) => {
    const q = poly[(i + 1) % n];
    const dx = q.x - p.x;
    const dy = q.y - p.y;
    const len = Math.hypot(dx, dy);
    return { p, dir: { x: dx / len, y: dy / len }, len };
  });
  if (edges.some((e) => !(e.len > EPS))) {
    // Drop zero-length edges.
    const cleaned = poly.filter(
      (p, i) =>
        Math.hypot(p.x - poly[(i + 1) % n].x, p.y - poly[(i + 1) % n].y) > EPS,
    );
    return cleaned.length < n
      ? insetPolygon(cleaned, distance, miterLimit)
      : null;
  }
  const offset = edges.map((e) => ({
    p: {
      x: e.p.x - sign * e.dir.y * distance,
      y: e.p.y + sign * e.dir.x * distance,
    },
    dir: e.dir,
  }));
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const prev = offset[(i + n - 1) % n];
    const cur = offset[i];
    let v = lineIntersection(prev.p, prev.dir, cur.p, cur.dir);
    const limit = Math.abs(distance) * miterLimit;
    if (!v || Math.hypot(v.x - poly[i].x, v.y - poly[i].y) > limit) {
      // Parallel or very sharp corner: use the midpoint of the two offset points.
      const a = { x: cur.p.x, y: cur.p.y };
      const prevEnd = {
        x: prev.p.x + prev.dir.x * edges[(i + n - 1) % n].len,
        y: prev.p.y + prev.dir.y * edges[(i + n - 1) % n].len,
      };
      v = { x: (a.x + prevEnd.x) / 2, y: (a.y + prevEnd.y) / 2 };
    }
    out.push(v);
  }
  // Collapsed or inverted result.
  if (distance > 0) {
    if (Math.sign(signedArea(out)) !== Math.sign(sa)) return null;
    if (area(out) >= area(poly)) return null;
    if (out.some((p) => !pointInPolygon(p, poly))) return null;
    // An edge that shrank past zero length has flipped direction.
    for (let i = 0; i < n; i++) {
      const q = out[(i + 1) % n];
      const flow =
        (q.x - out[i].x) * edges[i].dir.x + (q.y - out[i].y) * edges[i].dir.y;
      if (flow < 0) return null;
    }
  }
  return out;
}
