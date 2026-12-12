/**
 * Minimal raster types for the digitizer. They mirror ImageData so they can be
 * built from a canvas in the browser, posted to a Web Worker, and created
 * synthetically in unit tests (jsdom has no canvas).
 */

/** RGBA, 8 bits per channel, row-major: the layout of ImageData. */
export interface RgbaImage {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

/** Single channel image, 0 (black) to 255 (white). */
export interface GrayImage {
  width: number;
  height: number;
  data: Float32Array;
}

/** Binary image: 1 = ink (foreground), 0 = background. */
export interface Mask {
  width: number;
  height: number;
  data: Uint8Array;
}

export function createRgba(width: number, height: number): RgbaImage {
  return { width, height, data: new Uint8ClampedArray(width * height * 4) };
}

export function createGray(
  width: number,
  height: number,
  fill = 0,
): GrayImage {
  const data = new Float32Array(width * height);
  if (fill !== 0) data.fill(fill);
  return { width, height, data };
}

export function createMask(width: number, height: number): Mask {
  return { width, height, data: new Uint8Array(width * height) };
}

/** Rec. 601 luma. */
export function toGray(image: RgbaImage): GrayImage {
  const { width, height, data } = image;
  const out = createGray(width, height);
  for (let i = 0, j = 0; i < out.data.length; i++, j += 4) {
    // Transparent pixels (outside a rectified photo) count as white paper.
    const a = data[j + 3] / 255;
    const y = 0.299 * data[j] + 0.587 * data[j + 1] + 0.114 * data[j + 2];
    out.data[i] = y * a + 255 * (1 - a);
  }
  return out;
}

/**
 * Bilinear sample of all four channels at a continuous pixel position, where
 * pixel (i, j) covers [i, i + 1) x [j, j + 1) and its centre is (i + .5, j + .5).
 * Returns false when the position is outside the image.
 */
export function sampleBilinear(
  image: RgbaImage,
  x: number,
  y: number,
  out: Float64Array | number[],
): boolean {
  const fx = x - 0.5;
  const fy = y - 0.5;
  const { width, height, data } = image;
  if (fx < -0.5 || fy < -0.5 || fx > width - 0.5 || fy > height - 0.5) {
    return false;
  }
  let x0 = Math.floor(fx);
  let y0 = Math.floor(fy);
  const tx = fx - x0;
  const ty = fy - y0;
  const x1 = Math.min(width - 1, x0 + 1);
  const y1 = Math.min(height - 1, y0 + 1);
  x0 = Math.max(0, x0);
  y0 = Math.max(0, y0);
  const i00 = (y0 * width + x0) * 4;
  const i10 = (y0 * width + x1) * 4;
  const i01 = (y1 * width + x0) * 4;
  const i11 = (y1 * width + x1) * 4;
  const w00 = (1 - tx) * (1 - ty);
  const w10 = tx * (1 - ty);
  const w01 = (1 - tx) * ty;
  const w11 = tx * ty;
  for (let c = 0; c < 4; c++) {
    out[c] =
      data[i00 + c] * w00 +
      data[i10 + c] * w10 +
      data[i01 + c] * w01 +
      data[i11 + c] * w11;
  }
  return true;
}

/** Nearest-neighbour/box downscale so the longest side is at most maxSide. */
export function downscale(
  image: RgbaImage,
  maxSide: number,
): { image: RgbaImage; scale: number } {
  const longest = Math.max(image.width, image.height);
  if (longest <= maxSide) return { image, scale: 1 };
  const factor = Math.ceil(longest / maxSide);
  const width = Math.floor(image.width / factor);
  const height = Math.floor(image.height / factor);
  const out = createRgba(width, height);
  const n = factor * factor;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const sum = [0, 0, 0, 0];
      for (let dy = 0; dy < factor; dy++) {
        const row = (y * factor + dy) * image.width;
        for (let dx = 0; dx < factor; dx++) {
          const i = (row + x * factor + dx) * 4;
          sum[0] += image.data[i];
          sum[1] += image.data[i + 1];
          sum[2] += image.data[i + 2];
          sum[3] += image.data[i + 3];
        }
      }
      const o = (y * width + x) * 4;
      for (let c = 0; c < 4; c++) out.data[o + c] = sum[c] / n;
    }
  }
  // Exact scale between the coordinate systems (pixel edges line up).
  return { image: out, scale: 1 / factor };
}
