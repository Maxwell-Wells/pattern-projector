import { Matrix } from "ml-matrix";
import { Line } from "@/_lib/interfaces/line";
import { Point } from "@/_lib/point";
import { angle, rotate, transformAboutPoint, translate } from "@/_lib/geometry";
import { centroid } from "@/_lib/rigid-transform";

/**
 * Pure geometry for fabric edge (selvage/fold) registration and the
 * grain-to-selvage aid. All coordinates are in the same space (normally
 * "mat space": CSS pixels at 96 px per inch, with the origin at the top left
 * corner of the calibration grid).
 */

export interface FittedEdge {
  /** The fitted edge, oriented from the first to the last marked point. */
  line: Line;
  /** Largest perpendicular distance of a marked point from the fitted line. */
  maxDeviation: number;
}

/**
 * Fits a straight line through 2 or more points marked along a fabric edge
 * (total least squares). Never bends: a wavy edge is reported via maxDeviation.
 */
export function fitEdge(points: Point[]): FittedEdge {
  if (points.length < 2) {
    throw new Error("At least 2 points are needed to mark an edge");
  }
  const c = centroid(points);
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (const p of points) {
    const dx = p.x - c.x;
    const dy = p.y - c.y;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }
  if (sxx + syy < 1e-9) {
    throw new Error("Edge points must not all be at the same position");
  }
  const theta = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  let u = { x: Math.cos(theta), y: Math.sin(theta) };
  const first = points[0];
  const last = points[points.length - 1];
  if (u.x * (last.x - first.x) + u.y * (last.y - first.y) < 0) {
    u = { x: -u.x, y: -u.y };
  }
  let tMin = Infinity;
  let tMax = -Infinity;
  let maxDeviation = 0;
  for (const p of points) {
    const dx = p.x - c.x;
    const dy = p.y - c.y;
    const t = dx * u.x + dy * u.y;
    tMin = Math.min(tMin, t);
    tMax = Math.max(tMax, t);
    maxDeviation = Math.max(maxDeviation, Math.abs(dx * -u.y + dy * u.x));
  }
  return {
    line: [
      { x: c.x + u.x * tMin, y: c.y + u.y * tMin },
      { x: c.x + u.x * tMax, y: c.y + u.y * tMax },
    ],
    maxDeviation,
  };
}

/** Unit normal of a line; signedDistanceToLine increases along it. */
export function lineNormal(line: Line): Point {
  const [a, b] = line;
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  if (len === 0) {
    throw new Error("Line has no length");
  }
  return { x: -(b.y - a.y) / len, y: (b.x - a.x) / len };
}

/** Signed perpendicular distance from p to the infinite line through `line`. */
export function signedDistanceToLine(line: Line, p: Point): number {
  const n = lineNormal(line);
  return (p.x - line[0].x) * n.x + (p.y - line[0].y) * n.y;
}

/** The point on the infinite line through `line` closest to p. */
export function footOnLine(line: Line, p: Point): Point {
  const n = lineNormal(line);
  const d = signedDistanceToLine(line, p);
  return { x: p.x - n.x * d, y: p.y - n.y * d };
}

export interface GrainEdgeDistances {
  /** Perpendicular distance from the grainline start to the edge. */
  start: number;
  /** Perpendicular distance from the grainline end to the edge. */
  end: number;
  startFoot: Point;
  endFoot: Point;
  /** Difference between the two signed distances (0 when exactly parallel). */
  difference: number;
  /** True if the grainline crosses the edge line. */
  crossesEdge: boolean;
}

export function grainEdgeDistances(
  grain: Line,
  edge: Line,
): GrainEdgeDistances {
  const s = signedDistanceToLine(edge, grain[0]);
  const e = signedDistanceToLine(edge, grain[1]);
  return {
    start: Math.abs(s),
    end: Math.abs(e),
    startFoot: footOnLine(edge, grain[0]),
    endFoot: footOnLine(edge, grain[1]),
    difference: Math.abs(s - e),
    crossesEdge: s * e < 0,
  };
}

/** Grainline is parallel to the edge when both ends are within `tolerance` of each other. */
export function isParallelWithin(
  d: GrainEdgeDistances,
  tolerance: number,
): boolean {
  return !d.crossesEdge && d.difference <= tolerance;
}

function normalizeAngle(a: number): number {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a <= -Math.PI) a += 2 * Math.PI;
  return a;
}

/**
 * Rigid transform that makes `grain` parallel to `edge`, rotating about the
 * grainline midpoint by the smallest angle (never flips the piece end for end).
 *
 * If `offset` is given, the piece is also moved perpendicular to the edge so
 * the grainline lies exactly `offset` from it, on the side it is on now.
 * If `offset` is null the grainline keeps its current midpoint.
 */
export function alignParallelToEdge(
  grain: Line,
  edge: Line,
  offset: number | null,
): Matrix {
  let rotation = normalizeAngle(angle(edge) - angle(grain));
  if (rotation > Math.PI / 2) rotation -= Math.PI;
  if (rotation < -Math.PI / 2) rotation += Math.PI;
  const mid = {
    x: (grain[0].x + grain[1].x) / 2,
    y: (grain[0].y + grain[1].y) / 2,
  };
  const r = transformAboutPoint(rotate(rotation), mid);
  if (offset === null) {
    return r;
  }
  const current = signedDistanceToLine(edge, mid);
  const side = current < 0 ? -1 : 1;
  const shift = side * Math.abs(offset) - current;
  const n = lineNormal(edge);
  return translate({ x: n.x * shift, y: n.y * shift }).mmul(r);
}

/**
 * How far the edge is from being square to the table, in degrees, relative to
 * the nearest table axis. Range (-45, 45].
 */
export function edgeSkewDeg(edge: Line): number {
  let a = (angle(edge) * 180) / Math.PI;
  a = ((a % 90) + 90) % 90;
  if (a > 45) a -= 90;
  return a;
}

export interface Rect {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** Clips the infinite line through `line` to a rectangle (Liang-Barsky). */
export function clipInfiniteLine(line: Line, rect: Rect): Line | null {
  const [a, b] = line;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let t0 = -Infinity;
  let t1 = Infinity;
  const checks: [number, number][] = [
    [-dx, a.x - rect.minX],
    [dx, rect.maxX - a.x],
    [-dy, a.y - rect.minY],
    [dy, rect.maxY - a.y],
  ];
  for (const [p, q] of checks) {
    if (p === 0) {
      if (q < 0) return null;
    } else {
      const t = q / p;
      if (p < 0) {
        t0 = Math.max(t0, t);
      } else {
        t1 = Math.min(t1, t);
      }
    }
  }
  if (t0 > t1 || !isFinite(t0) || !isFinite(t1)) {
    return null;
  }
  return [
    { x: a.x + dx * t0, y: a.y + dy * t0 },
    { x: a.x + dx * t1, y: a.y + dy * t1 },
  ];
}
