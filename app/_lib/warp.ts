/**
 * Multi-point ("refined") warp calibration.
 *
 * The 4-corner calibration gives a homography H that maps mat coordinates
 * (CSS pixels at 96 px per inch, origin at the top-left calibration corner)
 * to screen coordinates. A homography cannot model lens distortion or a
 * table that isn't flat, so the refined calibration adds a smooth correction
 * D in mat space:
 *
 *     screen = H(D(mat))
 *
 * The user places an N×N grid of control points (N = 3, 4 or 5) on the
 * matching mat-grid intersections. For each control point we store its
 * offset d = H⁻¹(screen) − mat, which is the physical error of the 4-corner
 * model at that point, measured on the mat. D(m) = m + d(m), where d(m) is a
 * tensor-product cubic spline (not-a-knot, so it reproduces cubics exactly)
 * through the offsets, extended linearly outside the calibrated rectangle.
 * The spline is C² inside the grid, C¹ everywhere, and it is exact at
 * the control points.
 *
 * When every offset is zero, D is the identity and the refined calibration is
 * identical to the 4-corner calibration.
 */
import { Matrix, inverse, solve } from "ml-matrix";
import { Point } from "@/_lib/point";
import { transformPoint } from "@/_lib/geometry";
import { CSS_PIXELS_PER_INCH } from "@/_lib/pixels-per-inch";
import { CM } from "@/_lib/unit";

export const CONTROL_GRID_SIZES = [3, 4, 5] as const;
export const DEFAULT_CONTROL_GRID_SIZE = 3;

/** Points with a (refined) error above this are flagged in the report. */
export const FLAG_THRESHOLD_MM = 1;

/** Below this Jacobian determinant the warp is considered folded / invalid. */
const MIN_JACOBIAN_DET = 0.25;

export const MM_PER_PX = 25.4 / CSS_PIXELS_PER_INCH;

export function pxToMm(px: number): number {
  return px * MM_PER_PX;
}

/** Mat coordinates of the N×N control grid, row-major from the top-left. */
export function controlGridMatPoints(
  gridSize: number,
  widthPx: number,
  heightPx: number,
): Point[] {
  const pts: Point[] = [];
  for (let j = 0; j < gridSize; j++) {
    for (let i = 0; i < gridSize; i++) {
      pts.push({
        x: (i * widthPx) / (gridSize - 1),
        y: (j * heightPx) / (gridSize - 1),
      });
    }
  }
  return pts;
}

/** Indices of the four corners of an N×N row-major grid, clockwise from top-left. */
export function cornerIndices(gridSize: number): number[] {
  const n = gridSize;
  return [0, n - 1, n * n - 1, n * (n - 1)];
}

export function isCornerIndex(index: number, gridSize: number): boolean {
  return cornerIndices(gridSize).includes(index);
}

// ---------------------------------------------------------------------------
// 1D cubic spline basis on n equally spaced knots over [0, 1].
// ---------------------------------------------------------------------------

const secondDerivativeCache = new Map<number, number[][]>();

/**
 * Returns an n×n matrix S so that the spline's second derivatives at the knots
 * are M = S·y. It uses not-a-knot end conditions, so for n = 4 the spline is
 * the interpolating cubic, and for n = 3 it is the interpolating parabola.
 */
function secondDerivativeMatrix(n: number): number[][] {
  const cached = secondDerivativeCache.get(n);
  if (cached) return cached;
  if (n < 2) throw new Error("A spline needs at least two knots");
  let result: number[][];
  if (n === 2) {
    result = [
      [0, 0],
      [0, 0],
    ];
  } else {
    const h = 1 / (n - 1);
    const A = Matrix.zeros(n, n);
    const R = Matrix.zeros(n, n);
    for (let i = 1; i < n - 1; i++) {
      A.set(i, i - 1, 1);
      A.set(i, i, 4);
      A.set(i, i + 1, 1);
      R.set(i, i - 1, 6 / (h * h));
      R.set(i, i, -12 / (h * h));
      R.set(i, i + 1, 6 / (h * h));
    }
    if (n === 3) {
      // Constant second derivative: a parabola.
      A.set(0, 0, 1);
      A.set(0, 1, -1);
      A.set(2, 1, 1);
      A.set(2, 2, -1);
    } else {
      // Not-a-knot: third derivative continuous at the second and second-last knots.
      A.set(0, 0, 1);
      A.set(0, 1, -2);
      A.set(0, 2, 1);
      A.set(n - 1, n - 3, 1);
      A.set(n - 1, n - 2, -2);
      A.set(n - 1, n - 1, 1);
    }
    result = solve(A, R).to2DArray();
  }
  secondDerivativeCache.set(n, result);
  return result;
}

/**
 * Values at t of the n cardinal spline basis functions (basis k interpolates
 * 1 at knot k and 0 at all others). Outside [0, 1], the spline continues
 * linearly with its end slope.
 */
export function splineBasis(n: number, t: number): number[] {
  const S = secondDerivativeMatrix(n);
  const h = 1 / (n - 1);
  const out = new Array<number>(n);
  const evalInterval = (k: number, i: number, x: number) => {
    const Mi = S[i][k];
    const Mi1 = S[i + 1][k];
    const yi = i === k ? 1 : 0;
    const yi1 = i + 1 === k ? 1 : 0;
    const x0 = i * h;
    const x1 = x0 + h;
    return (
      (Mi * (x1 - x) ** 3) / (6 * h) +
      (Mi1 * (x - x0) ** 3) / (6 * h) +
      (yi / h - (Mi * h) / 6) * (x1 - x) +
      (yi1 / h - (Mi1 * h) / 6) * (x - x0)
    );
  };
  if (t < 0) {
    for (let k = 0; k < n; k++) {
      const y0 = k === 0 ? 1 : 0;
      const y1 = k === 1 ? 1 : 0;
      const slope = (-S[0][k] * h) / 3 - (S[1][k] * h) / 6 + (y1 - y0) / h;
      out[k] = y0 + slope * t;
    }
    return out;
  }
  if (t > 1) {
    for (let k = 0; k < n; k++) {
      const yl = k === n - 1 ? 1 : 0;
      const yp = k === n - 2 ? 1 : 0;
      const slope =
        (S[n - 1][k] * h) / 3 + (S[n - 2][k] * h) / 6 + (yl - yp) / h;
      out[k] = yl + slope * (t - 1);
    }
    return out;
  }
  const i = Math.min(n - 2, Math.max(0, Math.floor(t / h)));
  for (let k = 0; k < n; k++) {
    out[k] = evalInterval(k, i, t);
  }
  return out;
}

// ---------------------------------------------------------------------------
// The warp
// ---------------------------------------------------------------------------

/** Mat → mat correction D(m) = m + d(m). See the file comment. */
export class MeshWarp {
  readonly isIdentity: boolean;

  constructor(
    readonly gridSize: number,
    readonly widthPx: number,
    readonly heightPx: number,
    readonly offsets: readonly Point[],
  ) {
    if (gridSize < 2) throw new Error("gridSize must be at least 2");
    if (offsets.length !== gridSize * gridSize) {
      throw new Error("offsets must have gridSize² entries");
    }
    if (!(widthPx > 0) || !(heightPx > 0)) {
      throw new Error("width and height must be positive");
    }
    this.isIdentity = offsets.every((o) => o.x === 0 && o.y === 0);
  }

  /** The offset d(m) at a mat point. */
  displacement(m: Point): Point {
    if (this.isIdentity) return { x: 0, y: 0 };
    const n = this.gridSize;
    const bu = splineBasis(n, m.x / this.widthPx);
    const bv = splineBasis(n, m.y / this.heightPx);
    let x = 0;
    let y = 0;
    for (let j = 0; j < n; j++) {
      const wv = bv[j];
      if (wv === 0) continue;
      for (let i = 0; i < n; i++) {
        const w = bu[i] * wv;
        const o = this.offsets[j * n + i];
        x += w * o.x;
        y += w * o.y;
      }
    }
    return { x, y };
  }

  forward(m: Point): Point {
    const d = this.displacement(m);
    return { x: m.x + d.x, y: m.y + d.y };
  }

  /** Solves forward(m) = q for m with Newton's method. */
  inverse(q: Point): Point {
    if (this.isIdentity) return { x: q.x, y: q.y };
    const d0 = this.displacement(q);
    let m = { x: q.x - d0.x, y: q.y - d0.y };
    for (let iter = 0; iter < 20; iter++) {
      const f = this.forward(m);
      const rx = f.x - q.x;
      const ry = f.y - q.y;
      if (Math.abs(rx) < 1e-9 && Math.abs(ry) < 1e-9) break;
      const [a, b, c, d] = this.jacobian(m);
      const det = a * d - b * c;
      if (!isFinite(det) || Math.abs(det) < 1e-12) break;
      m = {
        x: m.x - (d * rx - b * ry) / det,
        y: m.y - (-c * rx + a * ry) / det,
      };
    }
    return m;
  }

  /** Jacobian [∂x/∂mx, ∂x/∂my, ∂y/∂mx, ∂y/∂my] of forward(), by central differences. */
  jacobian(m: Point): [number, number, number, number] {
    const e = 0.5;
    const px = this.forward({ x: m.x + e, y: m.y });
    const nx = this.forward({ x: m.x - e, y: m.y });
    const py = this.forward({ x: m.x, y: m.y + e });
    const ny = this.forward({ x: m.x, y: m.y - e });
    return [
      (px.x - nx.x) / (2 * e),
      (py.x - ny.x) / (2 * e),
      (px.y - nx.y) / (2 * e),
      (py.y - ny.y) / (2 * e),
    ];
  }

  /** Smallest Jacobian determinant over (and a little beyond) the calibrated area. */
  minJacobianDeterminant(samples = 24): number {
    if (this.isIdentity) return 1;
    let min = Infinity;
    for (let j = 0; j <= samples; j++) {
      for (let i = 0; i <= samples; i++) {
        const m = {
          x: (-0.1 + (1.2 * i) / samples) * this.widthPx,
          y: (-0.1 + (1.2 * j) / samples) * this.heightPx,
        };
        const [a, b, c, d] = this.jacobian(m);
        min = Math.min(min, a * d - b * c);
      }
    }
    return min;
  }

  /** False when the control points fold the warp over itself. */
  isValid(): boolean {
    return this.minJacobianDeterminant() > MIN_JACOBIAN_DET;
  }
}

/**
 * Maps between mat coordinates and screen coordinates. With no warp this is
 * exactly the 4-corner homography.
 */
/**
 * A mat → mat correction: the refined warp, possibly re-expressed in another
 * frame (see `shiftWarp`). `origin` is where the warp's own mat origin lies in
 * the frame its points are given in.
 */
export interface MatWarp {
  readonly isIdentity: boolean;
  readonly origin?: Point;
  forward(m: Point): Point;
  inverse(q: Point): Point;
}

/**
 * Re-expresses a window-local warp in table coordinates, for multi-projector
 * tiling: this window's mat origin sits at `origin` on the shared table. The
 * result is W'(t) = W(t − o) + o, so that with the window's table-frame
 * transform H·T(−o) the full map is H(W(t − o)): the offset is removed before
 * the warp, which is defined over this window's own calibration grid.
 * With a zero origin the warp is returned unchanged.
 */
export function shiftWarp(warp: MatWarp | null, origin: Point): MatWarp | null {
  if (warp === null || (origin.x === 0 && origin.y === 0)) return warp;
  const o = {
    x: origin.x + (warp.origin?.x ?? 0),
    y: origin.y + (warp.origin?.y ?? 0),
  };
  const base = warp;
  return {
    isIdentity: base.isIdentity,
    origin: o,
    forward(t: Point) {
      const q = base.forward({ x: t.x - origin.x, y: t.y - origin.y });
      return { x: q.x + origin.x, y: q.y + origin.y };
    },
    inverse(t: Point) {
      const m = base.inverse({ x: t.x - origin.x, y: t.y - origin.y });
      return { x: m.x + origin.x, y: m.y + origin.y };
    },
  };
}

/**
 * The window's table-frame calibration: table → screen when this window's mat
 * origin sits at `origin` on the shared table (multi-projector tiling). Equals
 * `calibrationTransform` when the origin is zero.
 */
export function windowCalibration(
  calibrationTransform: Matrix,
  origin: Point,
): Matrix {
  if (origin.x === 0 && origin.y === 0) return calibrationTransform;
  const shift = new Matrix([
    [1, 0, -origin.x],
    [0, 1, -origin.y],
    [0, 0, 1],
  ]);
  return calibrationTransform.mmul(shift);
}

export interface Projection {
  warp: MatWarp | null;
  toScreen(mat: Point): Point;
  toMat(screen: Point): Point;
}

/**
 * Mat ↔ screen through the calibration and the refined warp. Give the
 * window's table-frame calibration and the shifted warp (`windowCalibration`,
 * `shiftWarp`) to work in table coordinates while tiling.
 */
export function makeProjection(
  calibrationTransform: Matrix,
  warp: MatWarp | null,
  perspective?: Matrix,
): Projection {
  const inv = perspective ?? inverse(calibrationTransform);
  if (warp === null || warp.isIdentity) {
    return {
      warp: null,
      toScreen: (m) => transformPoint(m, calibrationTransform),
      toMat: (s) => transformPoint(s, inv),
    };
  }
  return {
    warp,
    toScreen: (m) => transformPoint(warp.forward(m), calibrationTransform),
    toMat: (s) => warp.inverse(transformPoint(s, inv)),
  };
}

/**
 * Maps a straight mat-space segment to a screen polyline. Without a warp the
 * result is the two transformed end points, as before. With a warp the
 * segment is subdivided so that the drawn curve follows the warp.
 */
export function projectSegment(
  a: Point,
  b: Point,
  toScreen: (p: Point) => Point,
  warped: boolean,
  maxStepPx = 8,
): Point[] {
  const sa = toScreen(a);
  const sb = toScreen(b);
  if (!warped) return [sa, sb];
  const len = Math.hypot(sb.x - sa.x, sb.y - sa.y);
  const steps = Math.min(256, Math.max(1, Math.ceil(len / maxStepPx)));
  const out = [sa];
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    out.push(toScreen({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }));
  }
  out.push(sb);
  return out;
}

// ---------------------------------------------------------------------------
// Converting between screen control points and stored offsets
// ---------------------------------------------------------------------------

/**
 * @param homography - the 4-corner homography from mat px to screen px.
 * @returns offset d = H⁻¹(screen) − mat for every control point.
 */
export function offsetsFromScreenPoints(
  screen: Point[],
  homography: Matrix,
  gridSize: number,
  widthPx: number,
  heightPx: number,
): Point[] {
  const inv = inverse(homography);
  const mat = controlGridMatPoints(gridSize, widthPx, heightPx);
  const corners = cornerIndices(gridSize);
  return screen.map((s, i) => {
    if (corners.includes(i)) return { x: 0, y: 0 };
    const u = transformPoint(s, inv);
    return { x: u.x - mat[i].x, y: u.y - mat[i].y };
  });
}

/** Screen positions of the control points: H(mat + offset). */
export function screenPointsFromOffsets(
  offsets: Point[],
  homography: Matrix,
  gridSize: number,
  widthPx: number,
  heightPx: number,
): Point[] {
  const mat = controlGridMatPoints(gridSize, widthPx, heightPx);
  return mat.map((m, i) =>
    transformPoint(
      { x: m.x + offsets[i].x, y: m.y + offsets[i].y },
      homography,
    ),
  );
}

/**
 * Resamples offsets onto a grid of a different size. This keeps the user's
 * work when they switch between 3×3, 4×4 and 5×5.
 */
export function resampleOffsets(
  offsets: Point[],
  fromSize: number,
  toSize: number,
): Point[] {
  if (fromSize === toSize) return offsets.map((o) => ({ ...o }));
  const w = new MeshWarp(fromSize, 1, 1, offsets);
  const corners = cornerIndices(toSize);
  return controlGridMatPoints(toSize, 1, 1).map((m, i) =>
    corners.includes(i) ? { x: 0, y: 0 } : w.displacement(m),
  );
}

// ---------------------------------------------------------------------------
// Residual report
// ---------------------------------------------------------------------------

export interface PointResidual {
  index: number;
  row: number;
  column: number;
  /** Error of the 4-corner model at this point, in mm on the mat. */
  fourPointMm: number;
  /**
   * Estimated error of the refined model near this point, in mm: how far the
   * point is from where its neighbours predict it (leave-one-out). The refined
   * model passes exactly through every point, so this estimates the error
   * between points. A large value means a misplaced point or strong local
   * distortion. It is null for the corners, which anchor the 4-corner model.
   */
  refinedMm: number | null;
  flagged: boolean;
}

export interface ResidualStats {
  maxMm: number;
  rmsMm: number;
  /** Index of the point with the largest error, or -1. */
  maxIndex: number;
}

export interface ResidualReport {
  gridSize: number;
  points: PointResidual[];
  fourPoint: ResidualStats;
  refined: ResidualStats;
  flaggedCount: number;
  /** ISO time the report was computed. */
  createdAt: string;
}

/** Lagrange interpolation at x through (xs, ys). */
function lagrange(xs: number[], ys: number[], x: number): number {
  let sum = 0;
  for (let i = 0; i < xs.length; i++) {
    let w = 1;
    for (let j = 0; j < xs.length; j++) {
      if (j !== i) w *= (x - xs[j]) / (xs[i] - xs[j]);
    }
    sum += w * ys[i];
  }
  return sum;
}

/** Predicts value at `index` from up to four nearest other knots on a line. */
function predictOnLine(values: Point[], index: number): Point {
  const others = values
    .map((v, i) => ({ v, i }))
    .filter(({ i }) => i !== index)
    .sort((a, b) => Math.abs(a.i - index) - Math.abs(b.i - index))
    .slice(0, 4);
  const xs = others.map((o) => o.i);
  return {
    x: lagrange(
      xs,
      others.map((o) => o.v.x),
      index,
    ),
    y: lagrange(
      xs,
      others.map((o) => o.v.y),
      index,
    ),
  };
}

function stats(values: (number | null)[]): ResidualStats {
  let max = 0;
  let maxIndex = -1;
  let sumSq = 0;
  let count = 0;
  values.forEach((v, i) => {
    if (v === null) return;
    count++;
    sumSq += v * v;
    if (v > max || maxIndex === -1) {
      max = v;
      maxIndex = i;
    }
  });
  return {
    maxMm: max,
    rmsMm: count ? Math.sqrt(sumSq / count) : 0,
    maxIndex,
  };
}

/**
 * Builds the residual report from the stored offsets (mat px).
 *
 * - 4-corner error at a point is |offset|: how far, on the mat, the 4-corner
 *   model puts that intersection from where it really is.
 * - Refined error is a leave-one-out estimate. Each point is predicted from
 *   its neighbours along its row and column, using the same polynomial order
 *   as the refined model. Points on an edge use only the neighbours along
 *   that edge.
 */
export function computeResidualReport(
  offsets: Point[],
  gridSize: number,
  now: Date = new Date(),
): ResidualReport {
  const n = gridSize;
  const corners = cornerIndices(n);
  const points: PointResidual[] = offsets.map((o, index) => {
    const row = Math.floor(index / n);
    const column = index % n;
    const fourPointMm = pxToMm(Math.hypot(o.x, o.y));
    if (corners.includes(index)) {
      return {
        index,
        row,
        column,
        fourPointMm,
        refinedMm: null,
        flagged: false,
      };
    }
    const rowValues = offsets.slice(row * n, row * n + n);
    const colValues = Array.from(
      { length: n },
      (_, j) => offsets[j * n + column],
    );
    const onTopOrBottom = row === 0 || row === n - 1;
    const onLeftOrRight = column === 0 || column === n - 1;
    const predictions: Point[] = [];
    if (!onLeftOrRight || onTopOrBottom) {
      predictions.push(predictOnLine(rowValues, column));
    }
    if (!onTopOrBottom || onLeftOrRight) {
      predictions.push(predictOnLine(colValues, row));
    }
    const p = {
      x: predictions.reduce((s, q) => s + q.x, 0) / predictions.length,
      y: predictions.reduce((s, q) => s + q.y, 0) / predictions.length,
    };
    const refinedMm = pxToMm(Math.hypot(p.x - o.x, p.y - o.y));
    return {
      index,
      row,
      column,
      fourPointMm,
      refinedMm,
      flagged: refinedMm > FLAG_THRESHOLD_MM,
    };
  });
  return {
    gridSize: n,
    points,
    fourPoint: stats(points.map((p) => p.fourPointMm)),
    refined: stats(points.map((p) => p.refinedMm)),
    flaggedCount: points.filter((p) => p.flagged).length,
    createdAt: now.toISOString(),
  };
}

/**
 * Formats an error for display: mm with one decimal for metric users, or
 * the nearest 1/64 inch fraction for imperial users.
 */
export function formatError(mm: number, unitOfMeasure: string): string {
  if (unitOfMeasure === CM) {
    return `${mm.toFixed(1)} mm`;
  }
  const inches = mm / 25.4;
  const sixtyFourths = Math.round(inches * 64);
  if (sixtyFourths === 0) {
    return mm === 0 ? '0"' : '<1/64"';
  }
  const whole = Math.floor(sixtyFourths / 64);
  let num = sixtyFourths % 64;
  let den = 64;
  while (num > 0 && num % 2 === 0) {
    num /= 2;
    den /= 2;
  }
  if (num === 0) return `${whole}"`;
  return whole > 0 ? `${whole} ${num}/${den}"` : `${num}/${den}"`;
}

// ---------------------------------------------------------------------------
// Persistence
// ---------------------------------------------------------------------------

export const REFINED_CALIBRATION_KEY = "refinedCalibration";

export interface RefinedCalibration {
  /** True when the refined model is applied to the projection. */
  enabled: boolean;
  gridSize: number;
  /** Row-major offsets in mat px (1/96 inch). Corners are always zero. */
  offsets: Point[];
  report: ResidualReport | null;
}

export function emptyOffsets(gridSize: number): Point[] {
  return Array.from({ length: gridSize * gridSize }, () => ({ x: 0, y: 0 }));
}

export function parseRefinedCalibration(
  json: string | null,
): RefinedCalibration | null {
  if (json === null) return null;
  try {
    const v = JSON.parse(json);
    const gridSize = Number(v.gridSize);
    if (
      !(CONTROL_GRID_SIZES as readonly number[]).includes(gridSize) ||
      !Array.isArray(v.offsets) ||
      v.offsets.length !== gridSize * gridSize ||
      !v.offsets.every(
        (o: any) => o && isFinite(Number(o.x)) && isFinite(Number(o.y)),
      )
    ) {
      return null;
    }
    return {
      enabled: Boolean(v.enabled),
      gridSize,
      offsets: v.offsets.map((o: any) => ({ x: Number(o.x), y: Number(o.y) })),
      report: v.report ?? null,
    };
  } catch (e) {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Render mesh
// ---------------------------------------------------------------------------

export interface WarpMesh {
  cols: number;
  rows: number;
  /** Screen position (CSS px) of each vertex, interleaved x, y. */
  screen: Float32Array;
  /** Pattern position (pattern CSS px) of each vertex, interleaved x, y. */
  pattern: Float32Array;
}

/**
 * Builds a mesh over the part of the mat that is visible on screen. Vertices
 * are placed on a regular grid in mat space and mapped to the screen through
 * the warp, so the mesh follows the warp. The pattern position of each vertex
 * is mat → pattern through the (affine) local transform; that map is linear,
 * so interpolating it across a triangle is exact.
 */
export function buildWarpMesh(
  projection: Projection,
  matToPattern: Matrix,
  screenWidth: number,
  screenHeight: number,
  calibrationWidthPx: number,
  calibrationHeightPx: number,
  targetCellPx = 24,
): WarpMesh {
  // Visible part of the mat: the screen's outline mapped back to the mat.
  const outline: Point[] = [];
  const steps = 8;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    outline.push({ x: t * screenWidth, y: 0 });
    outline.push({ x: t * screenWidth, y: screenHeight });
    outline.push({ x: 0, y: t * screenHeight });
    outline.push({ x: screenWidth, y: t * screenHeight });
  }
  const limit = 2 * Math.max(calibrationWidthPx, calibrationHeightPx);
  // The calibrated grid's top-left in the projection's frame (non-zero for a
  // tiled window working in table coordinates).
  const ox = projection.warp?.origin?.x ?? 0;
  const oy = projection.warp?.origin?.y ?? 0;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const s of outline) {
    const m = projection.toMat(s);
    if (!isFinite(m.x) || !isFinite(m.y)) continue;
    minX = Math.min(minX, m.x);
    minY = Math.min(minY, m.y);
    maxX = Math.max(maxX, m.x);
    maxY = Math.max(maxY, m.y);
  }
  minX = Math.max(minX, ox - limit);
  minY = Math.max(minY, oy - limit);
  maxX = Math.min(maxX, ox + calibrationWidthPx + limit);
  maxY = Math.min(maxY, oy + calibrationHeightPx + limit);
  if (!(maxX > minX) || !(maxY > minY)) {
    minX = ox - limit;
    minY = oy - limit;
    maxX = ox + calibrationWidthPx + limit;
    maxY = oy + calibrationHeightPx + limit;
  }
  const marginX = (maxX - minX) * 0.02;
  const marginY = (maxY - minY) * 0.02;
  minX -= marginX;
  maxX += marginX;
  minY -= marginY;
  maxY += marginY;

  const cols = Math.min(
    160,
    Math.max(8, Math.ceil(screenWidth / targetCellPx)),
  );
  const rows = Math.min(
    120,
    Math.max(8, Math.ceil(screenHeight / targetCellPx)),
  );
  const count = (cols + 1) * (rows + 1);
  const screen = new Float32Array(count * 2);
  const pattern = new Float32Array(count * 2);
  const a = matToPattern.to1DArray();
  let k = 0;
  for (let j = 0; j <= rows; j++) {
    const y = minY + ((maxY - minY) * j) / rows;
    for (let i = 0; i <= cols; i++) {
      const x = minX + ((maxX - minX) * i) / cols;
      const s = projection.toScreen({ x, y });
      const w = a[6] * x + a[7] * y + a[8];
      screen[k] = s.x;
      screen[k + 1] = s.y;
      pattern[k] = (a[0] * x + a[1] * y + a[2]) / w;
      pattern[k + 1] = (a[3] * x + a[4] * y + a[5]) / w;
      k += 2;
    }
  }
  return { cols, rows, screen, pattern };
}

/** Triangle indices for a (cols+1)×(rows+1) vertex grid. */
export function meshIndices(cols: number, rows: number): Uint16Array {
  const out = new Uint16Array(cols * rows * 6);
  let k = 0;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const a = j * (cols + 1) + i;
      const b = a + 1;
      const c = a + cols + 1;
      const d = c + 1;
      out.set([a, b, c, b, d, c], k);
      k += 6;
    }
  }
  return out;
}

/**
 * Moves one control point by a screen-space delta and returns the new
 * offsets. Corners are fixed by the 4-corner calibration and don't move.
 */
export function moveControlPointOffsets(
  offsets: Point[],
  index: number,
  screenDelta: Point,
  homography: Matrix,
  gridSize: number,
  widthPx: number,
  heightPx: number,
): Point[] {
  if (index < 0 || index >= offsets.length || isCornerIndex(index, gridSize)) {
    return offsets;
  }
  const mat = controlGridMatPoints(gridSize, widthPx, heightPx)[index];
  const o = offsets[index];
  const s = transformPoint({ x: mat.x + o.x, y: mat.y + o.y }, homography);
  const u = transformPoint(
    { x: s.x + screenDelta.x, y: s.y + screenDelta.y },
    inverse(homography),
  );
  const next = [...offsets];
  next[index] = { x: u.x - mat.x, y: u.y - mat.y };
  return next;
}
