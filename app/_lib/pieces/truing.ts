/**
 * Truing across a seam (EDIT-10). Two pieces are aligned temporarily at a
 * shared seam (an edge on each, matched at one end, "the joint") so the
 * curves that cross the seam, e.g. the neckline across the shoulder, can be
 * checked and smoothed. Nothing here moves a piece: the alignment is a view
 * transform, and adjustments are stored as non-destructive point offsets.
 */
import { Pt } from "./model";
import {
  Affine,
  IDENTITY,
  apply,
  compose,
  rotation,
  scaling,
  translation,
} from "./geometry";
import {
  add,
  cross,
  dot,
  len,
  mul,
  pointAtLength,
  polylineLength,
  sub,
  unit,
} from "./offset";

export interface TruingAlignment {
  /** Maps B's piece-local coordinates to A's frame (world). */
  transform: Affine;
  /** Whether B is mirrored in the aligned view. */
  mirrored: boolean;
  /** Which end of B's edge sits at the joint. */
  jointB: "start" | "end";
}

/**
 * Align B's edge to A's edge at the joint so that the two pieces lie on
 * opposite sides of the seam. Edges are polylines: A's in world space, B's
 * in B's local space. `alternate` picks the other valid alignment (the
 * other end of B, or B mirrored).
 */
export function alignAtSeam(args: {
  aEdge: Pt[];
  aCentroid: Pt;
  bEdge: Pt[];
  bCentroid: Pt;
  jointA: "start" | "end";
  alternate?: boolean;
}): TruingAlignment | null {
  const { aEdge, bEdge } = args;
  if (aEdge.length < 2 || bEdge.length < 2) return null;
  const JA = args.jointA === "start" ? aEdge[0] : aEdge[aEdge.length - 1];
  const OA = args.jointA === "start" ? aEdge[aEdge.length - 1] : aEdge[0];
  const dA = unit(sub(OA, JA));
  if (len(dA) < 1e-9) return null;
  const sideA = Math.sign(cross(dA, sub(args.aCentroid, JA)));
  const candidates: TruingAlignment[] = [];
  for (const mirrored of [false, true]) {
    for (const jointB of ["start", "end"] as const) {
      const JB = jointB === "start" ? bEdge[0] : bEdge[bEdge.length - 1];
      const OB = jointB === "start" ? bEdge[bEdge.length - 1] : bEdge[0];
      const M: Affine = mirrored ? scaling(1, -1) : IDENTITY;
      const dB = unit(sub(apply(M, OB), apply(M, JB)));
      if (len(dB) < 1e-9) continue;
      const angle =
        (Math.atan2(cross(dB, dA), dot(dB, dA)) * 180) / Math.PI;
      const mJB = apply(M, JB);
      const T = compose(
        translation(JA.x, JA.y),
        rotation(angle),
        translation(-mJB.x, -mJB.y),
        M,
      );
      const side = Math.sign(cross(dA, sub(apply(T, args.bCentroid), JA)));
      if (side !== 0 && side !== sideA) {
        candidates.push({ transform: T, mirrored, jointB });
      }
    }
  }
  if (candidates.length === 0) return null;
  return candidates[args.alternate ? Math.min(1, candidates.length - 1) : 0];
}

/** Tangent direction at the start of a polyline over a chord of `window`. */
function tangentFrom(pts: Pt[], window: number): Pt {
  const L = polylineLength(pts);
  return unit(sub(pointAtLength(pts, Math.min(window, L)), pts[0]));
}

/**
 * Angle (degrees) by which the curve turns at the joint: 0 is perfectly
 * smooth. `a` arrives at the joint (ends there), `b` leaves it.
 */
export function kinkAngle(a: Pt[], b: Pt[], window: number): number | null {
  if (a.length < 2 || b.length < 2) return null;
  const ta = mul(tangentFrom([...a].reverse(), window), -1);
  const tb = tangentFrom(b, window);
  if (len(ta) < 1e-9 || len(tb) < 1e-9) return null;
  return Math.abs((Math.atan2(cross(ta, tb), dot(ta, tb)) * 180) / Math.PI);
}

/**
 * Smooth a curve across the joint: `a` arrives at the joint (its last point
 * is the joint), `b` leaves it (its first point is the joint). Points within
 * `window` arc length of the joint are smoothed, including the joint (as
 * on paper, the corner is blended; the caller moves it on both pieces).
 * The far points stay fixed. Returns the new point lists, which share the
 * joint point.
 */
export function smoothAcross(
  a: Pt[],
  b: Pt[],
  window: number,
  iterations = 30,
): { a: Pt[]; b: Pt[] } {
  const pts = [...a, ...b.slice(1)];
  const j = a.length - 1;
  const n = pts.length;
  // Arc distance of every point from the joint.
  const s: number[] = new Array(n).fill(0);
  for (let i = j - 1; i >= 0; i--)
    s[i] = s[i + 1] + len(sub(pts[i + 1], pts[i]));
  for (let i = j + 1; i < n; i++)
    s[i] = s[i - 1] + len(sub(pts[i], pts[i - 1]));
  const free = pts.map((_, i) => i > 0 && i < n - 1 && s[i] <= window);
  let cur = pts.slice();
  for (let it = 0; it < iterations; it++) {
    const next = cur.slice();
    for (let i = 1; i < n - 1; i++) {
      if (!free[i]) continue;
      const mid = mul(add(cur[i - 1], cur[i + 1]), 0.5);
      // Fade the smoothing out toward the window's edge.
      const w = 0.5 * (1 - s[i] / (window * 1.0001));
      next[i] = add(cur[i], mul(sub(mid, cur[i]), w));
    }
    cur = next;
  }
  return { a: cur.slice(0, j + 1), b: cur.slice(j) };
}

// ---------------------------------------------------------------------------
// View model for the UI
// ---------------------------------------------------------------------------

export interface TruingHandle {
  pieceId: string;
  /** Vertex index in the piece's original outline. */
  vertex: number;
  /** Position in layout px. */
  at: Pt;
}

export interface TruingView {
  /** Piece-local → layout px for A (its real position) and B (aligned). */
  aMatrix: Affine;
  bMatrix: Affine;
  /** Curves across the joint in layout px: `a` arrives, `b` leaves. */
  aCurve: Pt[];
  bCurve: Pt[];
  aCurveVertices: (number | null)[];
  bCurveVertices: (number | null)[];
  /** Kink at the joint in degrees (0 = smooth). */
  kink: number | null;
  /** Seam lengths (true pt) of the two matched edges. */
  aLength: number;
  bLength: number;
  handles: TruingHandle[];
  mirrored: boolean;
}

/**
 * Everything the truing view draws. `seamEdges`/`working`/`corners` come
 * from each piece's seam geometry (piece-local), `lengths` in true pt,
 * `layoutPerTruePt` converts true pt to layout px.
 */
export function truingView(args: {
  a: { id: string; matrix: Affine; geometry: TruingGeometry };
  b: { id: string; matrix: Affine; geometry: TruingGeometry };
  aEdge: number;
  bEdge: number;
  jointA: "start" | "end";
  alternate: boolean;
  window: number;
}): TruingView | null {
  const { a, b } = args;
  const ga = a.geometry;
  const gb = b.geometry;
  const na = ga.seamEdges.length;
  const nb = gb.seamEdges.length;
  if (!ga.seamEdges[args.aEdge] || !gb.seamEdges[args.bEdge]) return null;
  const aEdgeL = ga.seamEdges[args.aEdge].map((p) => apply(a.matrix, p));
  const bEdgeL = gb.seamEdges[args.bEdge].map((p) => apply(b.matrix, p));
  const centroidOf = (pts: Pt[], m: Affine) => {
    let x = 0;
    let y = 0;
    for (const p of pts) {
      x += p.x;
      y += p.y;
    }
    return apply(m, { x: x / pts.length, y: y / pts.length });
  };
  const al = alignAtSeam({
    aEdge: aEdgeL,
    aCentroid: centroidOf(ga.seam, a.matrix),
    bEdge: bEdgeL,
    bCentroid: centroidOf(gb.seam, b.matrix),
    jointA: args.jointA,
    alternate: args.alternate,
  });
  if (!al) return null;
  const bMatrix = compose(al.transform, b.matrix);
  // Neighbouring curves at the joint, piece-local.
  const aNeighbour =
    args.jointA === "start"
      ? ga.seamEdges[(args.aEdge - 1 + na) % na]
      : [...ga.seamEdges[(args.aEdge + 1) % na]].reverse();
  const bNeighbour =
    al.jointB === "start"
      ? [...gb.seamEdges[(args.bEdge - 1 + nb) % nb]].reverse()
      : gb.seamEdges[(args.bEdge + 1) % nb];
  const vertexOf = (g: TruingGeometry, p: Pt): number | null => {
    let best = -1;
    let bd = Infinity;
    g.outline.forEach((q, i) => {
      const w = g.working[i];
      const d = Math.hypot(w.x - p.x, w.y - p.y);
      if (d < bd) {
        bd = d;
        best = i;
      }
      void q;
    });
    return bd < 0.5 ? best : null;
  };
  const aCurve = aNeighbour.map((p) => apply(a.matrix, p));
  const bCurve = bNeighbour.map((p) => apply(bMatrix, p));
  const aCurveVertices = aNeighbour.map((p) => vertexOf(ga, p));
  const bCurveVertices = bNeighbour.map((p) => vertexOf(gb, p));
  const handles: TruingHandle[] = [];
  let acc = 0;
  for (let i = aCurve.length - 1; i >= 0; i--) {
    if (i < aCurve.length - 1) acc += len(sub(aCurve[i + 1], aCurve[i]));
    if (acc > args.window) break;
    const v = aCurveVertices[i];
    if (v !== null) handles.push({ pieceId: a.id, vertex: v, at: aCurve[i] });
  }
  acc = 0;
  for (let i = 1; i < bCurve.length; i++) {
    acc += len(sub(bCurve[i], bCurve[i - 1]));
    if (acc > args.window) break;
    const v = bCurveVertices[i];
    if (v !== null) handles.push({ pieceId: b.id, vertex: v, at: bCurve[i] });
  }
  return {
    aMatrix: a.matrix,
    bMatrix,
    aCurve,
    bCurve,
    aCurveVertices,
    bCurveVertices,
    kink: kinkAngle(aCurve, bCurve, args.window / 6),
    aLength: ga.lengths[args.aEdge] ?? 0,
    bLength: gb.lengths[args.bEdge] ?? 0,
    handles,
    mirrored: al.mirrored,
  };
}

/** The parts of a SeamGeometry the truing view needs. */
export interface TruingGeometry {
  outline: Pt[];
  working: Pt[];
  seam: Pt[];
  seamEdges: Pt[][];
  lengths: number[];
}
