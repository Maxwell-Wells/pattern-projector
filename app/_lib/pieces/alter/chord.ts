/**
 * Polygon plumbing for alterations: boundary positions, chords across a
 * piece, splitting an outline into the two chains either side of a chord,
 * and joining chains back together (filling gaps, trimming overlaps, truing
 * seams). Pure; all lengths in pattern pt.
 */
import { Pt } from "../model";
import { dist, pointInPolygon } from "../geometry";

export interface BoundaryPos {
  /** Edge index: the edge runs from poly[edge] to poly[(edge + 1) % n]. */
  edge: number;
  /** 0..1 along that edge. */
  t: number;
  pt: Pt;
}

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export function fail(error: string): { ok: false; error: string } {
  return { ok: false, error };
}

export function sub(a: Pt, b: Pt): Pt {
  return { x: a.x - b.x, y: a.y - b.y };
}
export function add(a: Pt, b: Pt): Pt {
  return { x: a.x + b.x, y: a.y + b.y };
}
export function mul(a: Pt, k: number): Pt {
  return { x: a.x * k, y: a.y * k };
}
export function dot(a: Pt, b: Pt): number {
  return a.x * b.x + a.y * b.y;
}
export function cross(a: Pt, b: Pt): number {
  return a.x * b.y - a.y * b.x;
}
export function len(a: Pt): number {
  return Math.hypot(a.x, a.y);
}
export function unit(a: Pt): Pt {
  const l = len(a);
  return l === 0 ? { x: 0, y: 0 } : { x: a.x / l, y: a.y / l };
}
export function lerp(a: Pt, b: Pt, t: number): Pt {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}
export function perp(a: Pt): Pt {
  return { x: -a.y, y: a.x };
}

/** Sign (-1, 0, 1) of which side of the line e→f the point p is on. */
export function sideOf(e: Pt, f: Pt, p: Pt, eps = 1e-9): number {
  const c = cross(sub(f, e), sub(p, e));
  return Math.abs(c) <= eps ? 0 : c > 0 ? 1 : -1;
}

/** Closest point on the outline. `d` is the distance to it. */
export function nearestBoundary(
  poly: Pt[],
  p: Pt,
): BoundaryPos & { d: number } {
  let best: (BoundaryPos & { d: number }) | null = null;
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    const ab = sub(b, a);
    const l2 = dot(ab, ab);
    let t = l2 === 0 ? 0 : dot(sub(p, a), ab) / l2;
    t = Math.max(0, Math.min(1, t));
    const q = lerp(a, b, t);
    const d = dist(p, q);
    if (!best || d < best.d) best = { edge: i, t, pt: q, d };
  }
  return best as BoundaryPos & { d: number };
}

/** Cyclic ordering key of a boundary position. */
export function posKey(pos: BoundaryPos): number {
  return pos.edge + pos.t;
}

export function perimeter(poly: Pt[]): number {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    s += dist(poly[i], poly[(i + 1) % poly.length]);
  }
  return s;
}

/** Arc length of an open polyline. */
export function chainLength(chain: Pt[]): number {
  let s = 0;
  for (let i = 1; i < chain.length; i++) s += dist(chain[i - 1], chain[i]);
  return s;
}

/** Remove consecutive duplicate points. */
export function cleanChain(chain: Pt[], eps = 1e-9): Pt[] {
  const out: Pt[] = [];
  for (const p of chain) {
    const last = out[out.length - 1];
    if (!last || dist(last, p) > eps) out.push(p);
  }
  return out;
}

/** Cleaned closed polygon (also drops a repeated closing point). */
export function cleanPolygon(poly: Pt[], eps = 1e-9): Pt[] {
  const out = cleanChain(poly, eps);
  while (out.length > 1 && dist(out[0], out[out.length - 1]) <= eps) out.pop();
  return out;
}

/**
 * The boundary walked forward from one position to another, including both
 * ends: [from.pt, ...vertices..., to.pt].
 */
export function chainBetween(
  poly: Pt[],
  from: BoundaryPos,
  to: BoundaryPos,
): Pt[] {
  const n = poly.length;
  let d = (((to.edge - from.edge) % n) + n) % n;
  if (d === 0 && posKey(to) < posKey(from)) d = n;
  const out: Pt[] = [from.pt];
  for (let k = 1; k <= d; k++) out.push(poly[(from.edge + k) % n]);
  out.push(to.pt);
  return cleanChain(out);
}

/** Segment intersection (including touching ends). */
export function segIntersect(
  a: Pt,
  b: Pt,
  c: Pt,
  d: Pt,
): { t: number; u: number; pt: Pt } | null {
  const r = sub(b, a);
  const s = sub(d, c);
  const den = cross(r, s);
  if (Math.abs(den) < 1e-12) return null;
  const ca = sub(c, a);
  const t = cross(ca, s) / den;
  const u = cross(ca, r) / den;
  const eps = 1e-9;
  if (t < -eps || t > 1 + eps || u < -eps || u > 1 + eps) return null;
  return { t, u, pt: { x: a.x + r.x * t, y: a.y + r.y * t } };
}

export interface Crossing extends BoundaryPos {
  /** Position along the line a→b measured in units of |ab|. */
  s: number;
}

/** All crossings of the infinite line through a, b with the outline. */
export function lineCrossings(poly: Pt[], a: Pt, b: Pt): Crossing[] {
  const d = sub(b, a);
  const dd = dot(d, d);
  const out: Crossing[] = [];
  if (dd === 0) return out;
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % n];
    const e = sub(q, p);
    const den = cross(d, e);
    if (Math.abs(den) < 1e-12) continue;
    // solve a + d*s = p + e*t
    const tt = cross(sub(a, p), d) / cross(e, d);
    if (tt < 0 || tt >= 1) continue;
    const pt = lerp(p, q, tt);
    const s = dot(sub(pt, a), d) / dd;
    out.push({ edge: i, t: tt, pt, s });
  }
  out.sort((x, y) => x.s - y.s);
  return out;
}

/**
 * The chord of the piece along the line a→b: the pair of consecutive crossings
 * whose segment lies inside the piece and is closest to `ref` (a position
 * along a→b in units of |ab|; defaults to the middle of a and b).
 */
export function pickChord(
  poly: Pt[],
  a: Pt,
  b: Pt,
  ref = 0.5,
): Result<{ e: Crossing; f: Crossing }> {
  const cs = lineCrossings(poly, a, b);
  let best: { e: Crossing; f: Crossing; d: number } | null = null;
  for (let i = 0; i + 1 < cs.length; i++) {
    const e = cs[i];
    const f = cs[i + 1];
    if (f.s - e.s < 1e-9) continue;
    const mid = lerp(e.pt, f.pt, 0.5);
    if (!pointInPolygon(mid, poly)) continue;
    const d = ref < e.s ? e.s - ref : ref > f.s ? ref - f.s : 0;
    if (!best || d < best.d) best = { e, f, d };
  }
  if (!best) return fail("lineMissesPiece");
  return { ok: true, e: best.e, f: best.f };
}

/** Both chains either side of a chord: e→f and f→e along the boundary. */
export function splitChains(
  poly: Pt[],
  e: BoundaryPos,
  f: BoundaryPos,
): { ef: Pt[]; fe: Pt[] } {
  return { ef: chainBetween(poly, e, f), fe: chainBetween(poly, f, e) };
}

/** Which side of the chord e→f a chain is on (by its farthest vertex). */
export function chainSide(chain: Pt[], e: Pt, f: Pt): number {
  let best = 0;
  let side = 0;
  const l = dist(e, f) || 1;
  for (const p of chain) {
    const c = cross(sub(f, e), sub(p, e)) / l;
    if (Math.abs(c) > Math.abs(best)) {
      best = c;
      side = c > 0 ? 1 : -1;
    }
  }
  return side;
}

/** Point at arc distance `d` back from the end of a chain, and the cut chain. */
export function trimEnd(chain: Pt[], d: number): Pt[] {
  if (d <= 0 || chain.length < 2) return chain;
  let remaining = d;
  for (let i = chain.length - 1; i > 0; i--) {
    const l = dist(chain[i], chain[i - 1]);
    if (l >= remaining) {
      const p = lerp(chain[i], chain[i - 1], remaining / l);
      return cleanChain([...chain.slice(0, i), p]);
    }
    remaining -= l;
  }
  return chain.slice(0, 1);
}

/** Drop the first `d` of arc length from a chain. */
export function trimStart(chain: Pt[], d: number): Pt[] {
  return trimEnd(chain.slice().reverse(), d).reverse();
}

/**
 * Resolve the joint between the end of chain `a` and the start of chain `b`:
 *  - if the end segments cross (an overlap, e.g. a wedge taken out), both are
 *    trimmed at the crossing;
 *  - otherwise they are left as they are (the gap is closed by a straight
 *    line when the chains are concatenated);
 *  - `trueDist` > 0 additionally cuts back `trueDist` of arc length on both
 *    sides so that one straight line replaces the joint (seam re-truing).
 */
export function joinPair(
  a: Pt[],
  b: Pt[],
  trueDist = 0,
  avoid: Pt[] = [],
): { tail: Pt[]; head: Pt[] } {
  let tail = a;
  let head = b;
  const la = chainLength(a);
  const lb = chainLength(b);
  outer: for (let i = a.length - 2; i >= 0; i--) {
    for (let j = 0; j < b.length - 1; j++) {
      const x = segIntersect(a[i], a[i + 1], b[j], b[j + 1]);
      if (!x) continue;
      // Only crossings near this joint count, not the one at the other end.
      const da = dist(x.pt, a[a.length - 1]);
      const db = dist(x.pt, b[0]);
      if (da > la * 0.5 || db > lb * 0.5) continue;
      if (avoid.some((q) => dist(q, x.pt) < 1e-6)) continue;
      tail = [...a.slice(0, i + 1), x.pt];
      head = [x.pt, ...b.slice(j + 1)];
      break outer;
    }
  }
  if (trueDist > 0) {
    tail = trimEnd(tail, Math.min(trueDist, chainLength(tail) * 0.45));
    head = trimStart(head, Math.min(trueDist, chainLength(head) * 0.45));
  }
  return { tail: cleanChain(tail), head: cleanChain(head) };
}

export function joinChains(a: Pt[], b: Pt[], trueDist = 0): Pt[] {
  const { tail, head } = joinPair(a, b, trueDist);
  return cleanChain([...tail, ...head]);
}

/**
 * Assemble a polygon from a fixed chain and a moved chain whose ends meet at
 * two joints. The fixed chain's end meets the moved chain's start, and the
 * moved chain's end meets the fixed chain's start.
 */
export function assemble(fixed: Pt[], moved: Pt[], trueDist = 0): Pt[] {
  const f0 = fixed[0];
  const fEnd = fixed[fixed.length - 1];
  const m0 = moved[0];
  const mEnd = moved[moved.length - 1];
  const j1 = joinPair(fixed, moved, trueDist, [mEnd, f0]);
  const j2 = joinPair(j1.head, j1.tail, trueDist, [fEnd, m0]);
  return cleanPolygon([...j2.head, ...j2.tail]);
}

/** Insert a boundary position as a vertex; returns the new polygon and index. */
export function insertVertex(
  poly: Pt[],
  pos: BoundaryPos,
  eps = 1e-6,
): { poly: Pt[]; index: number } {
  const n = poly.length;
  const a = poly[pos.edge];
  const b = poly[(pos.edge + 1) % n];
  if (dist(pos.pt, a) <= eps) return { poly, index: pos.edge };
  if (dist(pos.pt, b) <= eps) return { poly, index: (pos.edge + 1) % n };
  const out = poly.slice();
  out.splice(pos.edge + 1, 0, pos.pt);
  return { poly: out, index: pos.edge + 1 };
}

/** Subdivide edges so none is longer than maxSeg. */
export function densify(poly: Pt[], maxSeg: number): Pt[] {
  const out: Pt[] = [];
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    out.push(a);
    const k = Math.ceil(dist(a, b) / maxSeg);
    for (let j = 1; j < k; j++) out.push(lerp(a, b, j / k));
  }
  return out;
}

/** Arc length along the (closed) outline from one position forward to another. */
export function arcBetween(
  poly: Pt[],
  from: BoundaryPos,
  to: BoundaryPos,
): number {
  return chainLength(chainBetween(poly, from, to));
}

/** Point at arc distance d along the closed outline, forward (or back if d<0) from pos. */
export function walk(poly: Pt[], pos: BoundaryPos, d: number): BoundaryPos {
  const n = poly.length;
  if (d === 0) return pos;
  const dir = d > 0 ? 1 : -1;
  let remaining = Math.abs(d);
  let edge = pos.edge;
  let t = pos.t;
  const total = perimeter(poly);
  if (total === 0) return pos;
  remaining = remaining % total;
  for (let guard = 0; guard < n * 2 + 2; guard++) {
    const a = poly[edge];
    const b = poly[(edge + 1) % n];
    const l = dist(a, b);
    const avail = dir > 0 ? (1 - t) * l : t * l;
    if (remaining <= avail || l === 0) {
      const nt = l === 0 ? t : dir > 0 ? t + remaining / l : t - remaining / l;
      return { edge, t: nt, pt: lerp(a, b, nt) };
    }
    remaining -= avail;
    edge = dir > 0 ? (edge + 1) % n : (edge - 1 + n) % n;
    t = dir > 0 ? 0 : 1;
  }
  return pos;
}
