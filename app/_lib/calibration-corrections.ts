/**
 * Pure geometry for calibration corrections:
 *
 * - Material thickness compensation (CAL-07): a projector is (to a very good
 *   approximation) a pinhole. A ray leaving the lens hits the top of material
 *   of thickness t closer to the point directly under the lens (the "nadir")
 *   than it would hit the calibration surface. Every point is pulled towards
 *   the nadir by the factor k = (h - t) / h, where h is the lens height above
 *   the calibration surface. To make the pattern true-scale on top of the
 *   material, the pattern is enlarged on the calibration plane by 1 / k about
 *   the nadir.
 *
 * - Drift re-registration (CAL-05): fit a 2D similarity (translation +
 *   rotation, optionally uniform scale) from the stored reference marks to where
 *   the user says the physical marks are now, and fold that into the
 *   calibration corners.
 *
 * All coordinates here are calibration ("table") coordinates in the calibration
 * unit (inches or centimetres) unless stated otherwise. Screen coordinates are
 * CSS pixels.
 */
import { Matrix, inverse } from "ml-matrix";
import { Point } from "@/_lib/point";
import {
  getPerspectiveTransformFromPoints,
  rectCorners,
  scaleAboutPoint,
  transformPoint,
  transformPoints,
} from "@/_lib/geometry";

export type ThicknessUnit = "MM" | "IN";

export interface ThicknessSettings {
  /** Whether compensation is applied. Easy to turn off; nothing is applied silently. */
  enabled: boolean;
  /** Height of the lens above the calibration surface, in `unit`. 0 = unknown. */
  lensHeight: number;
  /** Thickness of the material on top of the calibration surface, in `unit`. */
  materialThickness: number;
  unit: ThicknessUnit;
  /**
   * The point directly under the lens, in calibration units (same as the grid).
   * null = use the centre of the calibration grid.
   */
  center: Point | null;
}

export function getDefaultThicknessSettings(
  calibrationUnit?: string,
): ThicknessSettings {
  return {
    enabled: false,
    lensHeight: 0,
    materialThickness: 0,
    unit: calibrationUnit === "IN" ? "IN" : "MM",
    center: null,
  };
}

export type ThicknessError =
  | "lensHeightMissing"
  | "thicknessNegative"
  | "thicknessTooLarge"
  | null;

/** Validates lens height and material thickness (both in the same unit). */
export function validateThickness(
  lensHeight: number,
  thickness: number,
): ThicknessError {
  if (!Number.isFinite(lensHeight) || lensHeight <= 0) {
    return "lensHeightMissing";
  }
  if (!Number.isFinite(thickness) || thickness < 0) {
    return "thicknessNegative";
  }
  // More than half the throw is surely a typo (and would mean a 2x enlargement).
  if (thickness >= lensHeight * 0.5) {
    return "thicknessTooLarge";
  }
  return null;
}

/**
 * How much a projected image shrinks when it lands on top of material
 * instead of on the calibration surface: k = (h - t) / h.
 */
export function thicknessShrinkFactor(
  lensHeight: number,
  thickness: number,
): number {
  if (validateThickness(lensHeight, thickness) !== null) {
    return 1;
  }
  return (lensHeight - thickness) / lensHeight;
}

/**
 * The scale applied on the calibration plane to compensate: 1 / k = h / (h - t).
 * This is the factor shown to the user.
 */
export function thicknessCompensationScale(
  lensHeight: number,
  thickness: number,
): number {
  return 1 / thicknessShrinkFactor(lensHeight, thickness);
}

export interface ThicknessCorrection {
  /** True when a non-identity correction is being applied. */
  active: boolean;
  /** Compensation scale (>= 1) applied about `center`. 1 when not active. */
  factor: number;
  /** Centre of scaling in calibration units. */
  center: Point;
  /** Validation error if enabled but not usable. */
  error: ThicknessError;
  /**
   * Correction matrix in calibration units (pattern -> calibration plane).
   * Multiply on the right of a calibration homography in units.
   */
  matrix: Matrix;
}

/** Computes the thickness correction for the given settings and grid centre. */
export function getThicknessCorrection(
  settings: ThicknessSettings | null | undefined,
  gridCenter: Point,
): ThicknessCorrection {
  const center = settings?.center ?? gridCenter;
  const identity: ThicknessCorrection = {
    active: false,
    factor: 1,
    center,
    error: null,
    matrix: Matrix.eye(3),
  };
  if (!settings || !settings.enabled) {
    return identity;
  }
  const error = validateThickness(
    settings.lensHeight,
    settings.materialThickness,
  );
  if (error !== null) {
    return { ...identity, error };
  }
  const factor = thicknessCompensationScale(
    settings.lensHeight,
    settings.materialThickness,
  );
  if (factor === 1) {
    return identity;
  }
  return {
    active: true,
    factor,
    center,
    error: null,
    matrix: scaleAboutPoint(factor, center),
  };
}

/**
 * Converts a correction in calibration units into one in CSS pixel units of
 * the pattern (ptDensity pixels per unit). Used by the pattern transform.
 */
export function correctionInPatternPixels(
  correction: Matrix,
  ptDensity: number,
): Matrix {
  const s = Matrix.from1DArray(3, 3, [
    ptDensity,
    0,
    0,
    0,
    ptDensity,
    0,
    0,
    0,
    1,
  ]);
  const sInv = Matrix.from1DArray(3, 3, [
    1 / ptDensity,
    0,
    0,
    0,
    1 / ptDensity,
    0,
    0,
    0,
    1,
  ]);
  return s.mmul(correction).mmul(sInv);
}

/**
 * Derives the lens height from a two-level measurement, for users who can't
 * measure it directly (e.g. a mirror in the light path):
 * project a line of known length L on the calibration surface, lay a flat
 * object of known thickness d under it, and measure the projected length l on
 * top of the object. Then l / L = (h - d) / h, so h = d * L / (L - l).
 * Returns null if the numbers are inconsistent.
 */
export function lensHeightFromMeasurement(
  objectThickness: number,
  lengthOnSurface: number,
  lengthOnObject: number,
): number | null {
  if (
    !(objectThickness > 0) ||
    !(lengthOnSurface > 0) ||
    !(lengthOnObject > 0) ||
    lengthOnObject >= lengthOnSurface
  ) {
    return null;
  }
  return (
    (objectThickness * lengthOnSurface) / (lengthOnSurface - lengthOnObject)
  );
}

/** Converts a length between thickness units (mm, in) and calibration units (cm, in). */
export function thicknessUnitToCalibrationUnit(
  value: number,
  from: ThicknessUnit,
  calibrationUnit: string,
): number {
  const mm = from === "MM" ? value : value * 25.4;
  return calibrationUnit === "CM" ? mm / 10 : mm / 25.4;
}

// ---------------------------------------------------------------------------
// Drift re-registration
// ---------------------------------------------------------------------------

export interface SimilarityFit {
  /** x' = a*x - b*y + tx ; y' = b*x + a*y + ty */
  a: number;
  b: number;
  tx: number;
  ty: number;
  /** Uniform scale (1 if scale was not allowed). */
  scale: number;
  /** Rotation in degrees (positive = clockwise on screen, since y points down). */
  rotationDeg: number;
  /** Distance of each fitted source point from its target, in units. */
  residuals: number[];
  /** Root-mean-square residual in units. */
  rms: number;
  /** Largest residual in units. */
  maxResidual: number;
}

export function similarityMatrix(fit: SimilarityFit): Matrix {
  return Matrix.from1DArray(3, 3, [
    fit.a,
    -fit.b,
    fit.tx,
    fit.b,
    fit.a,
    fit.ty,
    0,
    0,
    1,
  ]);
}

export function applySimilarity(fit: SimilarityFit, p: Point): Point {
  return {
    x: fit.a * p.x - fit.b * p.y + fit.tx,
    y: fit.b * p.x + fit.a * p.y + fit.ty,
  };
}

/**
 * Least-squares 2D similarity (Procrustes / Umeyama) mapping src[i] -> dst[i].
 * - 1 pair: translation only.
 * - 2+ pairs: translation + rotation, and uniform scale if allowScale.
 */
export function fitSimilarity(
  src: Point[],
  dst: Point[],
  allowScale: boolean,
): SimilarityFit {
  if (src.length !== dst.length || src.length === 0) {
    throw new Error("fitSimilarity needs matching, non-empty point lists");
  }
  const n = src.length;
  const cs = centroid(src);
  const cd = centroid(dst);

  let a = 1;
  let b = 0;
  if (n >= 2) {
    let sxx = 0; // sum(dot(s, d))
    let sxy = 0; // sum(cross(s, d))
    let ss = 0; // sum(|s|^2)
    for (let i = 0; i < n; i++) {
      const sx = src[i].x - cs.x;
      const sy = src[i].y - cs.y;
      const dx = dst[i].x - cd.x;
      const dy = dst[i].y - cd.y;
      sxx += sx * dx + sy * dy;
      sxy += sx * dy - sy * dx;
      ss += sx * sx + sy * sy;
    }
    if (ss > 1e-12) {
      if (allowScale) {
        a = sxx / ss;
        b = sxy / ss;
      } else {
        const theta = Math.atan2(sxy, sxx);
        a = Math.cos(theta);
        b = Math.sin(theta);
      }
    }
  }
  const tx = cd.x - (a * cs.x - b * cs.y);
  const ty = cd.y - (b * cs.x + a * cs.y);
  const partial = { a, b, tx, ty };
  const residuals = src.map((p, i) => {
    const q = {
      x: a * p.x - b * p.y + tx,
      y: b * p.x + a * p.y + ty,
    };
    return Math.hypot(q.x - dst[i].x, q.y - dst[i].y);
  });
  const rms = Math.sqrt(
    residuals.reduce((acc, r) => acc + r * r, 0) / residuals.length,
  );
  return {
    ...partial,
    scale: Math.hypot(a, b),
    rotationDeg: (Math.atan2(b, a) * 180) / Math.PI,
    residuals,
    rms,
    maxResidual: Math.max(...residuals),
  };
}

function centroid(points: Point[]): Point {
  const sum = points.reduce((acc, p) => ({ x: acc.x + p.x, y: acc.y + p.y }), {
    x: 0,
    y: 0,
  });
  return { x: sum.x / points.length, y: sum.y / points.length };
}

/** Calibration homography in calibration units (units -> screen pixels). */
export function unitsToScreen(
  points: Point[],
  width: number,
  height: number,
): Matrix {
  return getPerspectiveTransformFromPoints(points, width, height, 1, false);
}

export function tableToScreen(
  p: Point,
  points: Point[],
  width: number,
  height: number,
): Point {
  return transformPoint(p, unitsToScreen(points, width, height));
}

export function screenToTable(
  p: Point,
  points: Point[],
  width: number,
  height: number,
): Point {
  return transformPoint(p, inverse(unitsToScreen(points, width, height)));
}

export interface ReRegistration {
  /** New screen positions of the four calibration corners. */
  points: Point[];
  fit: SimilarityFit;
}

/**
 * Quick re-registration after the table or projector has moved.
 *
 * `marks` are where the reference marks were at calibration time, in table
 * units. `observed` are where the user says the physical marks are now, in the
 * *old* table frame (i.e. the screen positions they dragged the crosshairs to,
 * mapped back through the old calibration). The fit T maps marks -> observed,
 * so the corrected calibration is H' = H * T and the new corners are
 * H(T(corner)).
 */
export function reRegisterCalibration(
  points: Point[],
  width: number,
  height: number,
  marks: Point[],
  observed: Point[],
  allowScale: boolean,
): ReRegistration {
  const fit = fitSimilarity(marks, observed, allowScale && marks.length >= 2);
  const h = unitsToScreen(points, width, height);
  const corrected = h.mmul(similarityMatrix(fit));
  return {
    points: transformPoints(rectCorners(width, height), corrected),
    fit,
  };
}
