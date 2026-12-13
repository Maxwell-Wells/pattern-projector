import { Point } from "@/_lib/point";
import { TracedPath, pathLength } from "./vectorize";

export interface SnapHit {
  pathIndex: number;
  /** Segment i runs from points[i] to points[(i+1) % n]. */
  segment: number;
  /** 0..1 along that segment. */
  t: number;
  point: Point;
  /** Unit tangent of the segment. */
  tangent: Point;
  distance: number;
}

/** Closest point on any path to `p`, or null when none is within maxDistance. */
export function snapToPaths(
  paths: TracedPath[],
  p: Point,
  maxDistance = Infinity,
): SnapHit | null {
  let best: SnapHit | null = null;
  paths.forEach((path, pathIndex) => {
    const n = path.points.length;
    const segs = path.closed ? n : n - 1;
    for (let i = 0; i < segs; i++) {
      const a = path.points[i];
      const b = path.points[(i + 1) % n];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len2 = dx * dx + dy * dy;
      const t =
        len2 === 0
          ? 0
          : Math.max(
              0,
              Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2),
            );
      const q = { x: a.x + t * dx, y: a.y + t * dy };
      const distance = Math.hypot(p.x - q.x, p.y - q.y);
      if (distance <= maxDistance && (!best || distance < best.distance)) {
        const len = Math.sqrt(len2) || 1;
        best = {
          pathIndex,
          segment: i,
          t,
          point: q,
          tangent: { x: dx / len, y: dy / len },
          distance,
        };
      }
    }
  });
  return best;
}

export interface Notch {
  /** On the outline. */
  from: Point;
  /** Tip of the notch. */
  to: Point;
}

/**
 * A notch mark: starts on the outline at the snapped point and extends
 * `lengthMm` to the side of the line the user clicked on.
 */
export function makeNotch(hit: SnapHit, click: Point, lengthMm: number): Notch {
  let nx = -hit.tangent.y;
  let ny = hit.tangent.x;
  if ((click.x - hit.point.x) * nx + (click.y - hit.point.y) * ny < 0) {
    nx = -nx;
    ny = -ny;
  }
  return {
    from: hit.point,
    to: { x: hit.point.x + nx * lengthMm, y: hit.point.y + ny * lengthMm },
  };
}

export interface Grainline {
  a: Point;
  b: Point;
}

/** Grainline length in the units of the points. */
export function grainlineLength(g: Grainline): number {
  return Math.hypot(g.b.x - g.a.x, g.b.y - g.a.y);
}

/** Angle of the grainline from the table's x axis, degrees in (-90, 90]. */
export function grainlineAngle(g: Grainline): number {
  let deg = (Math.atan2(g.b.y - g.a.y, g.b.x - g.a.x) * 180) / Math.PI;
  if (deg > 90) deg -= 180;
  if (deg <= -90) deg += 180;
  return deg;
}

/* ---------------- straightening ---------------- */

function position(path: TracedPath, hit: SnapHit): number {
  return hit.segment + hit.t;
}

/**
 * Replaces the stretch of `path` between two snapped points by a straight
 * line. For closed paths the shorter way round is replaced.
 */
export function straightenBetween(
  path: TracedPath,
  h1: SnapHit,
  h2: SnapHit,
): TracedPath {
  const [a, b] = position(path, h1) <= position(path, h2) ? [h1, h2] : [h2, h1];
  const n = path.points.length;
  const pts = path.points;
  // Vertices strictly between a and b (going forward).
  const between = (from: SnapHit, to: SnapHit): Point[] => {
    const out: Point[] = [];
    let i = from.segment + 1;
    const end = to.segment;
    if (position(path, from) <= position(path, to)) {
      for (; i <= end; i++) out.push(pts[i % n]);
    } else {
      // wraps around the end of a closed path
      for (; i < n; i++) out.push(pts[i]);
      for (let j = 0; j <= end; j++) out.push(pts[j]);
    }
    return out;
  };
  const inner = between(a, b);
  const outerPts = between(b, a);
  if (!path.closed) {
    const head = pts.slice(0, a.segment + 1);
    const tail = pts.slice(b.segment + 1);
    return { closed: false, points: [...head, a.point, b.point, ...tail] };
  }
  // Closed: keep the longer arc, replace the shorter by a straight line.
  const arcLen = (arc: Point[], from: Point, to: Point) => {
    const seq = [from, ...arc, to];
    return pathLength({ points: seq, closed: false });
  };
  const innerLen = arcLen(inner, a.point, b.point);
  const outerLen = arcLen(outerPts, b.point, a.point);
  const keep = innerLen <= outerLen ? outerPts : inner;
  const from = innerLen <= outerLen ? b.point : a.point;
  const to = innerLen <= outerLen ? a.point : b.point;
  return { closed: true, points: [from, ...keep, to] };
}

/** Whole path replaced by the straight line between its ends. */
export function straightenWhole(path: TracedPath): TracedPath {
  const pts = path.points;
  if (path.closed || pts.length < 2) return path;
  return { closed: false, points: [pts[0], pts[pts.length - 1]] };
}

/* ---------------- follow a line through crossings ---------------- */

function directionAt(
  path: TracedPath,
  atStart: boolean,
  length: number,
): Point {
  const pts = atStart ? path.points : [...path.points].reverse();
  const origin = pts[0];
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    acc += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    if (acc >= length || i === pts.length - 1) {
      const dx = pts[i].x - origin.x;
      const dy = pts[i].y - origin.y;
      const l = Math.hypot(dx, dy) || 1;
      return { x: dx / l, y: dy / l };
    }
  }
  return { x: 1, y: 0 };
}

/**
 * Starting from one path, collects the paths that continue it through
 * junctions and crossings, always taking the branch that goes most nearly
 * straight (and not turning more than maxTurnDegrees). This is how one
 * outline is picked out of the overlapping lines of a magazine sheet.
 */
export function followLine(
  paths: TracedPath[],
  start: number,
  joinTolerance: number,
  maxTurnDegrees = 50,
): Set<number> {
  const picked = new Set<number>([start]);
  const ends = (i: number): [Point, Point] => [
    paths[i].points[0],
    paths[i].points[paths[i].points.length - 1],
  ];
  const dirLen = joinTolerance * 4;
  const extend = (index: number, atStart: boolean) => {
    let curIdx = index;
    let curAtStart = atStart;
    for (let guard = 0; guard < paths.length; guard++) {
      const path = paths[curIdx];
      if (path.closed) return;
      const e = ends(curIdx)[curAtStart ? 0 : 1];
      // Direction leaving the path at that end (outward).
      const out = directionAt(path, curAtStart, dirLen);
      const outward = { x: -out.x, y: -out.y };
      let best: { i: number; atStart: boolean; turn: number } | null = null;
      paths.forEach((cand, i) => {
        if (picked.has(i) || cand.closed) return;
        const [s, t] = ends(i);
        for (const candAtStart of [true, false]) {
          const q = candAtStart ? s : t;
          if (Math.hypot(q.x - e.x, q.y - e.y) > joinTolerance) continue;
          const d = directionAt(cand, candAtStart, dirLen);
          // d points into cand, away from the junction.
          const dot = Math.max(
            -1,
            Math.min(1, d.x * outward.x + d.y * outward.y),
          );
          const turn = (Math.acos(dot) * 180) / Math.PI;
          if (turn <= maxTurnDegrees && (!best || turn < best.turn)) {
            best = { i, atStart: candAtStart, turn };
          }
        }
      });
      if (!best) return;
      const chosen: { i: number; atStart: boolean } = best;
      picked.add(chosen.i);
      curIdx = chosen.i;
      curAtStart = !chosen.atStart; // continue from the far end
    }
  };
  extend(start, true);
  extend(start, false);
  return picked;
}

/** Index of the path nearest to p within maxDistance, else -1. */
export function pickPath(
  paths: TracedPath[],
  p: Point,
  maxDistance: number,
): number {
  const hit = snapToPaths(paths, p, maxDistance);
  return hit ? hit.pathIndex : -1;
}
