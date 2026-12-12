import { Point } from "@/_lib/point";
import { Gray, connectedComponents } from "./gray";

export interface DotDetection {
  /** Intensity-weighted centroid in image pixels. */
  centroid: Point;
  area: number;
  /** Peak difference value above the dark frame. */
  peak: number;
  /** Peak over threshold; low values mean a weak, unreliable dot. */
  contrast: number;
}

export type DotResult =
  | { ok: true; dot: DotDetection }
  | { ok: false; reason: "none" | "ambiguous" | "weak" | "saturated" };

export interface DetectDotOptions {
  /** Absolute floor for the difference (0..255). */
  minPeak?: number;
  /** Threshold as a fraction of the peak difference. */
  fraction?: number;
  minArea?: number;
  maxArea?: number;
  /** A second blob with at least this share of the first one's mass makes the result ambiguous. */
  ambiguityRatio?: number;
}

/**
 * Finds the single projected dot in `frame` by differencing against `dark`
 * (the same view with the projector showing black). Threshold, blob labelling,
 * then an intensity-weighted centroid for sub-pixel accuracy.
 */
export function detectDot(
  frame: Gray,
  dark: Gray,
  options: DetectDotOptions = {},
): DotResult {
  const { width, height } = frame;
  const diff = new Float32Array(width * height);
  let peak = 0;
  for (let i = 0; i < diff.length; i++) {
    const d = frame.data[i] - dark.data[i];
    diff[i] = d > 0 ? d : 0;
    if (d > peak) peak = d;
  }
  const minPeak = options.minPeak ?? 25;
  if (peak < minPeak) return { ok: false, reason: peak < 8 ? "none" : "weak" };
  const thr = Math.max(minPeak * 0.5, peak * (options.fraction ?? 0.35));
  const mask = new Uint8Array(diff.length);
  for (let i = 0; i < mask.length; i++) mask[i] = diff[i] >= thr ? 1 : 0;
  const blobs = connectedComponents(
    mask,
    width,
    height,
    options.minArea ?? 4,
    options.maxArea ?? Math.floor(width * height * 0.02),
    true,
  );
  if (blobs.length === 0) return { ok: false, reason: "none" };
  const mass = (pixels: number[]) =>
    pixels.reduce((s, i) => s + diff[i], 0);
  const scored = blobs
    .map((b) => ({ b, m: mass(b.pixels as number[]) }))
    .sort((a, b) => b.m - a.m);
  if (
    scored.length > 1 &&
    scored[1].m >= scored[0].m * (options.ambiguityRatio ?? 0.4)
  ) {
    return { ok: false, reason: "ambiguous" };
  }
  const best = scored[0].b;
  // Weighted centroid over the blob plus a 2 px margin, using (diff - thr/2)
  // so that the soft edge contributes without a hard threshold bias.
  const base = thr * 0.5;
  let sw = 0;
  let sx = 0;
  let sy = 0;
  const margin = 2;
  for (
    let y = Math.max(0, best.minY - margin);
    y <= Math.min(height - 1, best.maxY + margin);
    y++
  ) {
    for (
      let x = Math.max(0, best.minX - margin);
      x <= Math.min(width - 1, best.maxX + margin);
      x++
    ) {
      const w = diff[y * width + x] - base;
      if (w > 0) {
        sw += w;
        sx += w * x;
        sy += w * y;
      }
    }
  }
  if (sw === 0) return { ok: false, reason: "none" };
  // a dot that saturates the sensor over a huge area still centroids, but flag a flat top
  return {
    ok: true,
    dot: {
      centroid: { x: sx / sw, y: sy / sw },
      area: best.area,
      peak,
      contrast: peak / thr,
    },
  };
}

/** Dot grid in projector pixels: cols x rows, inset by `inset` fraction of each side. */
export function dotGrid(
  screenWidth: number,
  screenHeight: number,
  cols = 4,
  rows = 4,
  inset = 0.08,
): Point[] {
  const out: Point[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      out.push({
        x: screenWidth * (inset + ((1 - 2 * inset) * c) / (cols - 1)),
        y: screenHeight * (inset + ((1 - 2 * inset) * r) / (rows - 1)),
      });
    }
  }
  return out;
}
