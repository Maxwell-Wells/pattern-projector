import { Line } from "@/_lib/interfaces/line";
import { Point } from "@/_lib/point";

/**
 * Pure geometry for the measuring tools (SIZE-05, POS-04) and the bias and
 * angle helpers (LAY-12).
 */

export function segmentLength(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/** Sum of the straight segments between successive points. */
export function polylineLength(points: Point[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += segmentLength(points[i - 1], points[i]);
  }
  return total;
}

/**
 * Samples a centripetal Catmull-Rom spline passing through every point, so
 * a curve tapped point by point (a neckline, an armhole) is followed smoothly
 * instead of being cut short by straight chords. End points are duplicated
 * so the curve starts and ends exactly on the first and last taps.
 */
export function smoothCurve(points: Point[], samplesPerSegment = 16): Point[] {
  if (points.length < 3) {
    return points.slice();
  }
  const result: Point[] = [points[0]];
  const p = [points[0], ...points, points[points.length - 1]];
  for (let i = 1; i < p.length - 2; i++) {
    const [p0, p1, p2, p3] = [p[i - 1], p[i], p[i + 1], p[i + 2]];
    if (segmentLength(p1, p2) === 0) {
      continue;
    }
    for (let s = 1; s <= samplesPerSegment; s++) {
      result.push(
        centripetalCatmullRom(p0, p1, p2, p3, s / samplesPerSegment),
      );
    }
  }
  return result;
}

function knot(t: number, a: Point, b: Point): number {
  // alpha = 0.5 (centripetal); guard against coincident points.
  return t + Math.max(Math.sqrt(segmentLength(a, b)), 1e-6);
}

function lerp(a: Point, b: Point, ta: number, tb: number, t: number): Point {
  const w = tb - ta;
  return {
    x: ((tb - t) / w) * a.x + ((t - ta) / w) * b.x,
    y: ((tb - t) / w) * a.y + ((t - ta) / w) * b.y,
  };
}

function centripetalCatmullRom(
  p0: Point,
  p1: Point,
  p2: Point,
  p3: Point,
  u: number,
): Point {
  const t0 = 0;
  const t1 = knot(t0, p0, p1);
  const t2 = knot(t1, p1, p2);
  const t3 = knot(t2, p2, p3);
  const t = t1 + (t2 - t1) * u;
  const a1 = lerp(p0, p1, t0, t1, t);
  const a2 = lerp(p1, p2, t1, t2, t);
  const a3 = lerp(p2, p3, t2, t3, t);
  const b1 = lerp(a1, a2, t0, t2, t);
  const b2 = lerp(a2, a3, t1, t3, t);
  return lerp(b1, b2, t1, t2, t);
}

/** Length along the tapped points, optionally following a smooth curve. */
export function pathLength(points: Point[], smooth: boolean): number {
  return polylineLength(smooth ? smoothCurve(points) : points);
}

export interface NetLengthOptions {
  /** Seam allowance subtracted at each selected end. */
  seamAllowance: number;
  /** Number of ends (0, 1 or 2) that the seam allowance is subtracted from. */
  seamAllowanceEnds: number;
  /** Dart intakes to subtract. */
  dartIntakes: number[];
  /** Double the result for pieces cut on the fold. */
  onFold: boolean;
}

export interface NetLength {
  raw: number;
  seamAllowance: number;
  darts: number;
  multiplier: number;
  net: number;
}

/**
 * Converts a measured length along a cut line into the finished length:
 * (raw − seam allowances − dart intakes) × (2 if cut on fold).
 */
export function netLength(raw: number, options: NetLengthOptions): NetLength {
  const ends = Math.max(0, Math.min(2, Math.round(options.seamAllowanceEnds)));
  const seamAllowance = Math.max(0, options.seamAllowance) * ends;
  const darts = options.dartIntakes.reduce((sum, d) => sum + Math.max(0, d), 0);
  const multiplier = options.onFold ? 2 : 1;
  return {
    raw,
    seamAllowance,
    darts,
    multiplier,
    net: (raw - seamAllowance - darts) * multiplier,
  };
}

export interface TallyItem {
  id: number;
  label: string;
  /** Length in inches. */
  value: number;
}

export function tallyTotal(items: TallyItem[]): number {
  return items.reduce((sum, item) => sum + item.value, 0);
}

/** Direction (radians) of a line from its first to its second point. */
export function lineAngle(line: Line): number {
  return Math.atan2(line[1].y - line[0].y, line[1].x - line[0].x);
}

/**
 * The target line used by "rotate to angle": a line through `origin` at
 * `degrees` counter-clockwise (as displayed on the projection, where y points
 * down) from the reference direction `referenceAngle` (radians, canvas
 * coordinates).
 */
export function lineAtAngle(
  origin: Point,
  referenceAngle: number,
  degrees: number,
): Line {
  const a = referenceAngle - (degrees * Math.PI) / 180;
  return [origin, { x: origin.x + Math.cos(a), y: origin.y + Math.sin(a) }];
}

/** Displayed (counter-clockwise, 0..360) angle of `line` from the reference. */
export function displayedAngle(line: Line, referenceAngle: number): number {
  let a = ((referenceAngle - lineAngle(line)) * 180) / Math.PI;
  a = ((a % 360) + 360) % 360;
  return a;
}

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export function boundsOf(points: Point[]): Bounds {
  return {
    minX: Math.min(...points.map((p) => p.x)),
    minY: Math.min(...points.map((p) => p.y)),
    maxX: Math.max(...points.map((p) => p.x)),
    maxY: Math.max(...points.map((p) => p.y)),
  };
}

export type BiasDirection = "both" | "plus" | "minus";

/**
 * Parallel guide lines at 45° to the reference line, spaced `spacing` apart
 * (measured perpendicular to the guides), passing through the reference
 * line's first point and covering `bounds`. Returns lines in the same
 * coordinate space as the inputs. At most `maxLines` per direction.
 */
export function biasGuideLines(
  reference: Line,
  spacing: number,
  bounds: Bounds,
  direction: BiasDirection = "both",
  maxLines = 300,
): Line[] {
  if (!(spacing > 0) || !Number.isFinite(spacing)) {
    return [];
  }
  const base = lineAngle(reference);
  const angles: number[] = [];
  if (direction !== "minus") angles.push(base + Math.PI / 4);
  if (direction !== "plus") angles.push(base - Math.PI / 4);
  const origin = reference[0];
  const corners: Point[] = [
    { x: bounds.minX, y: bounds.minY },
    { x: bounds.maxX, y: bounds.minY },
    { x: bounds.maxX, y: bounds.maxY },
    { x: bounds.minX, y: bounds.maxY },
  ];
  const diagonal =
    Math.hypot(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY) +
    corners.reduce((m, c) => Math.max(m, segmentLength(c, origin)), 0);

  const lines: Line[] = [];
  for (const a of angles) {
    const d = { x: Math.cos(a), y: Math.sin(a) };
    const n = { x: -d.y, y: d.x };
    const offsets = corners.map(
      (c) => (c.x - origin.x) * n.x + (c.y - origin.y) * n.y,
    );
    const kMin = Math.ceil(Math.min(...offsets) / spacing);
    const kMax = Math.floor(Math.max(...offsets) / spacing);
    if (kMax - kMin + 1 > maxLines) {
      continue; // Too dense to be useful; draw nothing rather than a blur.
    }
    for (let k = kMin; k <= kMax; k++) {
      const c = {
        x: origin.x + n.x * k * spacing,
        y: origin.y + n.y * k * spacing,
      };
      lines.push([
        { x: c.x - d.x * diagonal, y: c.y - d.y * diagonal },
        { x: c.x + d.x * diagonal, y: c.y + d.y * diagonal },
      ]);
    }
  }
  return lines;
}

/** Extends a line in both directions to length `length` around its midpoint. */
export function extendLine(line: Line, length: number): Line {
  const a = lineAngle(line);
  const m = {
    x: (line[0].x + line[1].x) / 2,
    y: (line[0].y + line[1].y) / 2,
  };
  const h = length / 2;
  return [
    { x: m.x - Math.cos(a) * h, y: m.y - Math.sin(a) * h },
    { x: m.x + Math.cos(a) * h, y: m.y + Math.sin(a) * h },
  ];
}

/**
 * Continuous bias: side of the square needed to make `length` of bias strip
 * `stripWidth` wide. Area is conserved: side² = width × length. Seams and the
 * offset when sewing the tube use a little extra, so round up.
 */
export function continuousBiasSquare(
  stripWidth: number,
  length: number,
): number | null {
  if (!(stripWidth > 0) || !(length > 0)) {
    return null;
  }
  return Math.sqrt(stripWidth * length);
}

/** Continuous bias: approximate length of strip yielded by a square. */
export function continuousBiasLength(
  squareSide: number,
  stripWidth: number,
): number | null {
  if (!(stripWidth > 0) || !(squareSide > 0)) {
    return null;
  }
  return (squareSide * squareSide) / stripWidth;
}
