import { Point } from "@/_lib/point";
import {
  Bounds,
  Correspondence,
  LensMode,
  PhotoCalibration,
  calibratePhoto,
} from "./calibration";
import { SheetSpec, detectSheet } from "./fiducials";
import {
  adaptiveThreshold,
  colourMask,
  dilate,
  otsuThreshold,
  darkMask,
  removeSmallBlobs,
} from "./image-ops";
import { RgbaImage, downscale, toGray } from "./raster";
import { RectifyResult, rectifyPhotos } from "./rectify";
import {
  TracedPath,
  dropShortPaths,
  simplifyPath,
  skeletonToPaths,
  skeletonize,
  smoothPath,
  traceContours,
} from "./vectorize";

/**
 * The heavy operations, as plain functions of plain data. The Web Worker is a
 * thin dispatcher over these; tests call them directly.
 */

export interface CalibrateRequest {
  width: number;
  height: number;
  references: Correspondence[];
  lines: Point[][];
  lensMode: LensMode;
}

export function runCalibrate(req: CalibrateRequest): PhotoCalibration | null {
  return calibratePhoto(req);
}

export function runDetectSheet(
  image: RgbaImage,
  spec: SheetSpec,
  offset: Point,
): Correspondence[] | null {
  return detectSheet(image, spec, offset);
}

export interface RectifyRequestPhoto {
  image: RgbaImage;
  references: Correspondence[];
  lines: Point[][];
  lensMode: LensMode;
}

export interface RectifyOutput extends RectifyResult {
  calibrations: PhotoCalibration[];
}

/** Calibrates every photo and warps them into one table-frame raster. */
export function runRectify(
  photos: RectifyRequestPhoto[],
  dpi: number,
  maxSide?: number,
): RectifyOutput | null {
  const cals: PhotoCalibration[] = [];
  for (const p of photos) {
    const cal = calibratePhoto({
      width: p.image.width,
      height: p.image.height,
      references: p.references,
      lines: p.lines,
      lensMode: p.lensMode,
    });
    if (!cal) return null;
    cals.push(cal);
  }
  const result = rectifyPhotos(
    photos.map((p, i) => ({
      image: p.image,
      calibration: cals[i],
      references: p.references,
    })),
    dpi,
    maxSide,
  );
  return result && { ...result, calibrations: cals };
}

export interface TraceOptions {
  /** "adaptive": dark lines on light paper. "colour": pick the line colour. */
  source: "adaptive" | "colour";
  /** Adaptive window, mm (about 5x the line spacing of detail you want). */
  windowMm: number;
  /** Gray levels darker than the local mean that count as ink. */
  offset: number;
  colour?: [number, number, number];
  tolerance: number;
  /** "centreline" thins strokes to a single line; "outline" traces both edges. */
  shape: "centreline" | "outline";
  /** Resolution used for tracing (lower is faster and ignores fine texture). */
  workDpi: number;
  speckleMm: number;
  simplifyMm: number;
  smoothing: number;
  minLengthMm: number;
}

export const DEFAULT_TRACE: TraceOptions = {
  source: "adaptive",
  windowMm: 12,
  offset: 14,
  tolerance: 70,
  shape: "centreline",
  workDpi: 100,
  speckleMm: 0.8,
  simplifyMm: 0.5,
  smoothing: 2,
  minLengthMm: 15,
};

/**
 * Traces a rectified raster into vector paths in table millimetres.
 * `dpi` and `bounds` come from the rectification.
 */
export function runTrace(
  image: RgbaImage,
  dpi: number,
  bounds: Bounds,
  options: TraceOptions,
): TracedPath[] {
  const factor = Math.max(1, Math.round(dpi / options.workDpi));
  const longest = Math.max(image.width, image.height);
  const { image: work, scale } = downscale(image, Math.ceil(longest / factor));
  const pxPerMm = (dpi / 25.4) * scale;
  const gray = toGray(work);
  let mask =
    options.source === "colour" && options.colour
      ? colourMask(work, options.colour, options.tolerance)
      : options.source === "colour"
        ? darkMask(gray, otsuThreshold(gray))
        : adaptiveThreshold(
            gray,
            Math.max(5, Math.round(options.windowMm * pxPerMm)),
            options.offset,
          );
  mask = removeSmallBlobs(
    mask,
    Math.max(2, Math.round(options.speckleMm * pxPerMm) ** 2),
  );
  if (options.source === "colour") mask = dilate(mask, 1); // bridge dashes
  const raw =
    options.shape === "outline"
      ? traceContours(mask)
      : skeletonToPaths(skeletonize(mask));
  const toMm = (p: Point): Point => ({
    x: bounds.x + p.x / pxPerMm,
    y: bounds.y + p.y / pxPerMm,
  });
  const out: TracedPath[] = [];
  for (const path of raw) {
    // Simplify in pixels first (the staircase), smooth, then simplify in mm.
    let p = simplifyPath(
      path,
      Math.max(0.7, options.simplifyMm * pxPerMm * 0.5),
    );
    p = smoothPath(p, options.smoothing);
    p = { closed: p.closed, points: p.points.map(toMm) };
    p = simplifyPath(p, options.simplifyMm * 0.25);
    out.push(p);
  }
  return dropShortPaths(out, options.minLengthMm);
}
