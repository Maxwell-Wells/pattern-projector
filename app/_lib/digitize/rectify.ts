import { Point } from "@/_lib/point";
import {
  Bounds,
  PhotoCalibration,
  photoFootprint,
  unionBounds,
  Correspondence,
} from "./calibration";
import { applyHomography, invertHomography } from "./homography";
import { distortPoint } from "./lens";
import { RgbaImage, createRgba, sampleBilinear } from "./raster";

export interface RectifyPhoto {
  image: RgbaImage;
  calibration: PhotoCalibration;
  references: Correspondence[];
}

export interface RectifyResult {
  /** Top-down raster; transparent where no photo covers the table. */
  image: RgbaImage;
  /** Table area (mm) the raster covers: pixel (0,0) is at (bounds.x, bounds.y). */
  bounds: Bounds;
  /** The DPI actually produced (may be below the request, see `clamped`). */
  dpi: number;
  /** True when the requested DPI would exceed maxSide, so a lower DPI was used. */
  clamped: boolean;
}

export const MM_PER_INCH = 25.4;

/** Table area covered by a set of photos (union of their footprints). */
export function rectifyBounds(photos: RectifyPhoto[]): Bounds | null {
  return unionBounds(
    photos.map((p) =>
      photoFootprint(
        p.calibration,
        p.image.width,
        p.image.height,
        p.references,
      ),
    ),
  );
}

/**
 * Warps each photo into the shared table frame at the requested DPI. Where
 * photos overlap, a pixel comes from the photo in which it lies farthest from
 * the photo edge (where lens and perspective error are smallest).
 *
 * The DPI is never changed silently: if it has to be reduced to stay under
 * maxSide the result says so, and `dpi` is what was really produced.
 */
export function rectifyPhotos(
  photos: RectifyPhoto[],
  requestedDpi: number,
  maxSide = 8000,
): RectifyResult | null {
  const bounds = rectifyBounds(photos);
  if (!bounds || bounds.width <= 0 || bounds.height <= 0) return null;
  let dpi = requestedDpi;
  let pxPerMm = dpi / MM_PER_INCH;
  const longest = Math.max(bounds.width, bounds.height) * pxPerMm;
  let clamped = false;
  if (longest > maxSide) {
    pxPerMm *= maxSide / longest;
    dpi = pxPerMm * MM_PER_INCH;
    clamped = true;
  }
  const width = Math.max(1, Math.ceil(bounds.width * pxPerMm));
  const height = Math.max(1, Math.ceil(bounds.height * pxPerMm));
  const out = createRgba(width, height);
  const best = new Float32Array(width * height).fill(-1);

  const sample = [0, 0, 0, 0];
  for (const photo of photos) {
    const { image, calibration } = photo;
    const inv = invertHomography(calibration.homography);
    const footprint = photoFootprint(
      calibration,
      image.width,
      image.height,
      photo.references,
    );
    const fx1 = footprint.x + footprint.width;
    const fy1 = footprint.y + footprint.height;
    // Points behind the camera's horizon have the opposite sign of w.
    const ref = photo.references[0].world;
    const refW = inv[6] * ref.x + inv[7] * ref.y + inv[8];
    for (let py = 0; py < height; py++) {
      const wy = bounds.y + (py + 0.5) / pxPerMm;
      if (wy < footprint.y || wy > fy1) continue;
      for (let px = 0; px < width; px++) {
        const wx = bounds.x + (px + 0.5) / pxPerMm;
        if (wx < footprint.x || wx > fx1) continue;
        const w = inv[6] * wx + inv[7] * wy + inv[8];
        if (w * refW <= 0) continue;
        const ideal = applyHomography(inv, { x: wx, y: wy });
        const src: Point = distortPoint(ideal, calibration.lens);
        if (
          !(
            src.x >= 0 &&
            src.y >= 0 &&
            src.x < image.width &&
            src.y < image.height
          )
        ) {
          continue;
        }
        const edge = Math.min(
          src.x,
          src.y,
          image.width - src.x,
          image.height - src.y,
        );
        const idx = py * width + px;
        if (edge <= best[idx]) continue;
        if (!sampleBilinear(image, src.x, src.y, sample)) continue;
        best[idx] = edge;
        const o = idx * 4;
        out.data[o] = sample[0];
        out.data[o + 1] = sample[1];
        out.data[o + 2] = sample[2];
        out.data[o + 3] = 255;
      }
    }
  }
  return { image: out, bounds, dpi, clamped };
}
