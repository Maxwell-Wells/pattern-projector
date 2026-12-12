import { Point } from "@/_lib/point";
import {
  Homography,
  applyHomography,
  fitHomography,
  homographyResiduals,
  invertHomography,
  leaveOneOutErrors,
  rms,
} from "./homography";
import {
  LensModel,
  distortPoint,
  lineFitResiduals,
  noLens,
  undistortPoint,
} from "./lens";
import { nelderMead } from "./optimize";

/** A point in a photo (pixels) and where it really is on the table (mm). */
export interface Correspondence {
  image: Point;
  world: Point;
}

export type LensMode = "none" | "k1" | "k1k2";

export interface PhotoCalibrationInput {
  width: number;
  height: number;
  references: Correspondence[];
  /** Groups of photo points that lie on one straight line on the table. */
  lines: Point[][];
  lensMode: LensMode;
}

export type CalibrationWarning =
  | "tooFewPoints"
  | "degenerate"
  | "noAccuracyEstimate"
  | "lensNeedsMorePoints"
  | "highResidual"
  | "extrapolating";

export interface PhotoCalibration {
  /** Undistorted photo pixels to table mm. */
  homography: Homography;
  lens: LensModel;
  /** Distance from each reference's true position, after fitting (mm). */
  residualsMm: number[];
  rmsMm: number;
  /** Leave-one-out prediction errors (mm); empty with fewer than 5 references. */
  looErrorsMm: number[];
  /** Honest accuracy figure: max leave-one-out error, null if not measurable. */
  estimatedAccuracyMm: number | null;
  /** RMS distance of straight-line points from straight (mm). */
  lineRmsMm: number | null;
  /** Approximate mm per photo pixel at the centre of the references. */
  mmPerPixel: number;
  warnings: CalibrationWarning[];
}

const HIGH_RESIDUAL_MM = 1;

export function linePointCount(lines: Point[][]): number {
  return lines.filter((l) => l.length >= 3).reduce((s, l) => s + l.length, 0);
}

/** Which lens terms the data can support. */
export function supportedLensMode(
  references: number,
  lines: Point[][],
): LensMode {
  const linePoints = linePointCount(lines);
  if (references >= 10 || (references >= 4 && linePoints >= 8)) return "k1k2";
  if (references >= 6 || (references >= 4 && linePoints >= 3)) return "k1";
  return "none";
}

function fitWithLens(
  refs: Correspondence[],
  lens: LensModel,
): Homography | null {
  return fitHomography(
    refs.map((r) => undistortPoint(r.image, lens)),
    refs.map((r) => r.world),
  );
}

function cost(
  refs: Correspondence[],
  lines: Point[][],
  lens: LensModel,
): number {
  const h = fitWithLens(refs, lens);
  if (!h) return 1e30;
  let sum = 0;
  for (const r of refs) {
    const p = applyHomography(h, undistortPoint(r.image, lens));
    sum += (p.x - r.world.x) ** 2 + (p.y - r.world.y) ** 2;
  }
  for (const line of lines) {
    if (line.length < 3) continue;
    const mapped = line.map((p) => applyHomography(h, undistortPoint(p, lens)));
    for (const d of lineFitResiduals(mapped)) sum += d * d;
  }
  return Number.isFinite(sum) ? sum : 1e30;
}

/** mm per pixel near a photo point, from the homography's local scale. */
function localScale(h: Homography, lens: LensModel, p: Point): number {
  const a = applyHomography(h, undistortPoint(p, lens));
  const b = applyHomography(h, undistortPoint({ x: p.x + 1, y: p.y }, lens));
  const c = applyHomography(h, undistortPoint({ x: p.x, y: p.y + 1 }, lens));
  return Math.sqrt(
    Math.hypot(b.x - a.x, b.y - a.y) * Math.hypot(c.x - a.x, c.y - a.y),
  );
}

export function calibratePhoto(
  input: PhotoCalibrationInput,
): PhotoCalibration | null {
  const { width, height, references: refs, lensMode } = input;
  const lines = input.lines.filter((l) => l.length >= 3);
  if (refs.length < 4) return null;
  let lens = noLens(width, height);
  const warnings: CalibrationWarning[] = [];

  const supported = supportedLensMode(refs.length, lines);
  const mode: LensMode =
    lensMode === "k1k2" && supported !== "k1k2"
      ? supported
      : lensMode === "k1" && supported === "none"
        ? "none"
        : lensMode;
  if (mode !== lensMode) warnings.push("lensNeedsMorePoints");

  if (mode !== "none") {
    const withK = (k: number[]): LensModel => ({
      ...lens,
      k1: k[0],
      k2: mode === "k1k2" ? k[1] : 0,
    });
    // Tiny penalty keeps k bounded when the data barely constrains it.
    const penalty = (k: number[]) =>
      1e-9 * k.reduce((s, v) => s + v * v, 0) * (1 + cost(refs, lines, lens));
    const start = mode === "k1k2" ? [0, 0] : [0];
    const result = nelderMead(
      (k) => {
        if (k.some((v) => Math.abs(v) > 2)) return 1e30;
        return cost(refs, lines, withK(k)) + penalty(k);
      },
      start,
      { step: 0.02, maxIterations: 600 },
    );
    lens = withK(result.x);
    // Keep only a lens that maps the photo corners monotonically.
    const corner = distortPoint({ x: 0, y: 0 }, lens);
    if (!Number.isFinite(corner.x)) lens = noLens(width, height);
  }

  const h = fitWithLens(refs, lens);
  if (!h) {
    return null;
  }
  const ideal = refs.map((r) => undistortPoint(r.image, lens));
  const worlds = refs.map((r) => r.world);
  const residualsMm = homographyResiduals(h, ideal, worlds);
  const looErrorsMm = leaveOneOutErrors(ideal, worlds);
  if (looErrorsMm.length === 0) warnings.push("noAccuracyEstimate");
  const rmsMm = rms(residualsMm);
  const estimatedAccuracyMm =
    looErrorsMm.length > 0 ? Math.max(...looErrorsMm) : null;
  if (
    rmsMm > HIGH_RESIDUAL_MM ||
    (estimatedAccuracyMm ?? 0) > 2 * HIGH_RESIDUAL_MM
  ) {
    warnings.push("highResidual");
  }

  let lineRmsMm: number | null = null;
  if (lines.length > 0) {
    const all = lines.flatMap((line) =>
      lineFitResiduals(
        line.map((p) => applyHomography(h, undistortPoint(p, lens))),
      ),
    );
    lineRmsMm = rms(all);
  }
  const cx = refs.reduce((s, r) => s + r.image.x, 0) / refs.length;
  const cy = refs.reduce((s, r) => s + r.image.y, 0) / refs.length;

  return {
    homography: h,
    lens,
    residualsMm,
    rmsMm,
    looErrorsMm,
    estimatedAccuracyMm,
    lineRmsMm,
    mmPerPixel: localScale(h, lens, { x: cx, y: cy }),
    warnings,
  };
}

/** Table mm to photo pixel (for drawing and for rectification). */
export function worldToImage(cal: PhotoCalibration, world: Point): Point {
  const inv = invertHomography(cal.homography);
  return distortPoint(applyHomography(inv, world), cal.lens);
}

/** Photo pixel to table mm. */
export function imageToWorld(cal: PhotoCalibration, image: Point): Point {
  return applyHomography(cal.homography, undistortPoint(image, cal.lens));
}

export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Table area covered by a photo: its outline mapped to mm, limited to the
 * references' extent grown by `margin` of their size, since far beyond the
 * references the mapping is extrapolated (and near the horizon it explodes).
 */
export function photoFootprint(
  cal: PhotoCalibration,
  width: number,
  height: number,
  references: Correspondence[],
  margin = 0.5,
): Bounds {
  const outline: Point[] = [];
  const steps = 8;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    outline.push({ x: t * width, y: 0 });
    outline.push({ x: t * width, y: height });
    outline.push({ x: 0, y: t * height });
    outline.push({ x: width, y: t * height });
  }
  const pts = outline
    .map((p) => imageToWorld(cal, p))
    .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
  const rx = references.map((r) => r.world.x);
  const ry = references.map((r) => r.world.y);
  const minRx = Math.min(...rx);
  const maxRx = Math.max(...rx);
  const minRy = Math.min(...ry);
  const maxRy = Math.max(...ry);
  const mx = (maxRx - minRx) * margin;
  const my = (maxRy - minRy) * margin;
  const clampX = (v: number) => Math.min(maxRx + mx, Math.max(minRx - mx, v));
  const clampY = (v: number) => Math.min(maxRy + my, Math.max(minRy - my, v));
  const xs = pts.map((p) => clampX(p.x));
  const ys = pts.map((p) => clampY(p.y));
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return {
    x,
    y,
    width: Math.max(...xs) - x,
    height: Math.max(...ys) - y,
  };
}

export function unionBounds(bounds: Bounds[]): Bounds | null {
  if (bounds.length === 0) return null;
  const x = Math.min(...bounds.map((b) => b.x));
  const y = Math.min(...bounds.map((b) => b.y));
  const r = Math.max(...bounds.map((b) => b.x + b.width));
  const btm = Math.max(...bounds.map((b) => b.y + b.height));
  return { x, y, width: r - x, height: btm - y };
}
