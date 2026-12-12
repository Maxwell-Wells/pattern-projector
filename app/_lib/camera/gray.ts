/** Single-channel image, 0..255 floats or ints. Pixel (x, y) is centred on integer coordinates. */
export interface Gray {
  width: number;
  height: number;
  data: Float32Array;
}

export function makeGray(width: number, height: number): Gray {
  return { width, height, data: new Float32Array(width * height) };
}

/** Rec. 601 luma from RGBA bytes (ImageData-compatible). */
export function grayFromRgba(
  rgba: ArrayLike<number>,
  width: number,
  height: number,
): Gray {
  const g = makeGray(width, height);
  for (let i = 0, n = width * height; i < n; i++) {
    g.data[i] =
      0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2];
  }
  return g;
}

export function sampleBilinear(g: Gray, x: number, y: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  if (x0 < 0 || y0 < 0 || x0 >= g.width - 1 || y0 >= g.height - 1) {
    const cx = Math.min(g.width - 1, Math.max(0, Math.round(x)));
    const cy = Math.min(g.height - 1, Math.max(0, Math.round(y)));
    return g.data[cy * g.width + cx];
  }
  const fx = x - x0;
  const fy = y - y0;
  const i = y0 * g.width + x0;
  const d = g.data;
  return (
    d[i] * (1 - fx) * (1 - fy) +
    d[i + 1] * fx * (1 - fy) +
    d[i + g.width] * (1 - fx) * fy +
    d[i + g.width + 1] * fx * fy
  );
}

/** Otsu threshold over 0..255. */
export function otsu(g: Gray): number {
  const hist = new Array(256).fill(0);
  for (let i = 0; i < g.data.length; i++) {
    hist[Math.max(0, Math.min(255, Math.round(g.data[i])))]++;
  }
  const total = g.data.length;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0;
  let wB = 0;
  let best = 0;
  let bestT = 128;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > best) {
      best = between;
      bestT = t;
    }
  }
  return bestT;
}

/** Average several frames to reduce sensor noise. */
export function averageGray(frames: Gray[]): Gray {
  const out = makeGray(frames[0].width, frames[0].height);
  for (const f of frames) {
    for (let i = 0; i < out.data.length; i++) out.data[i] += f.data[i];
  }
  for (let i = 0; i < out.data.length; i++) out.data[i] /= frames.length;
  return out;
}

export interface Blob {
  /** Pixel indices in the label image order. */
  area: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  sumX: number;
  sumY: number;
  /** Boundary pixel coordinates (4-neighbour boundary). */
  boundary: { x: number; y: number }[];
  /** Pixel coordinates of the whole blob (only kept when keepPixels). */
  pixels?: number[];
}

/**
 * 4-connected components of pixels where mask[i] is truthy.
 * Components smaller than minArea or larger than maxArea are dropped.
 */
export function connectedComponents(
  mask: Uint8Array,
  width: number,
  height: number,
  minArea: number,
  maxArea: number,
  keepPixels = false,
): Blob[] {
  const visited = new Uint8Array(mask.length);
  const blobs: Blob[] = [];
  const stack: number[] = [];
  for (let s = 0; s < mask.length; s++) {
    if (!mask[s] || visited[s]) continue;
    visited[s] = 1;
    stack.length = 0;
    stack.push(s);
    const pixels: number[] = [];
    let minX = width;
    let minY = height;
    let maxX = 0;
    let maxY = 0;
    let sumX = 0;
    let sumY = 0;
    while (stack.length) {
      const i = stack.pop() as number;
      pixels.push(i);
      const x = i % width;
      const y = (i - x) / width;
      sumX += x;
      sumY += y;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (x > 0 && mask[i - 1] && !visited[i - 1]) {
        visited[i - 1] = 1;
        stack.push(i - 1);
      }
      if (x < width - 1 && mask[i + 1] && !visited[i + 1]) {
        visited[i + 1] = 1;
        stack.push(i + 1);
      }
      if (y > 0 && mask[i - width] && !visited[i - width]) {
        visited[i - width] = 1;
        stack.push(i - width);
      }
      if (y < height - 1 && mask[i + width] && !visited[i + width]) {
        visited[i + width] = 1;
        stack.push(i + width);
      }
    }
    if (pixels.length < minArea || pixels.length > maxArea) continue;
    const boundary: { x: number; y: number }[] = [];
    for (const i of pixels) {
      const x = i % width;
      const y = (i - x) / width;
      if (
        x === 0 ||
        y === 0 ||
        x === width - 1 ||
        y === height - 1 ||
        !mask[i - 1] ||
        !mask[i + 1] ||
        !mask[i - width] ||
        !mask[i + width]
      ) {
        boundary.push({ x, y });
      }
    }
    blobs.push({
      area: pixels.length,
      minX,
      minY,
      maxX,
      maxY,
      sumX,
      sumY,
      boundary,
      pixels: keepPixels ? pixels : undefined,
    });
  }
  return blobs;
}
