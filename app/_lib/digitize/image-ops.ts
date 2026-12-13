import { GrayImage, Mask, RgbaImage, createMask } from "./raster";

/** Otsu's global threshold of a gray image: pixels below it are "dark". */
export function otsuThreshold(gray: GrayImage): number {
  const hist = new Float64Array(256);
  for (let i = 0; i < gray.data.length; i++) {
    hist[Math.max(0, Math.min(255, Math.round(gray.data[i])))]++;
  }
  const total = gray.data.length;
  let sum = 0;
  for (let t = 0; t < 256; t++) sum += t * hist[t];
  let sumB = 0;
  let wB = 0;
  let best = 0;
  let threshold = 128;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) ** 2;
    if (between > best) {
      best = between;
      threshold = t;
    }
  }
  return threshold + 1;
}

/** Mask of pixels darker than `threshold`. */
export function darkMask(gray: GrayImage, threshold: number): Mask {
  const mask = createMask(gray.width, gray.height);
  for (let i = 0; i < gray.data.length; i++) {
    mask.data[i] = gray.data[i] < threshold ? 1 : 0;
  }
  return mask;
}

/**
 * Local-mean adaptive threshold (integral image). A pixel is ink when it is
 * more than `offset` gray levels darker than the mean of its `window` square.
 * Copes with the uneven lighting of a photo that a single global threshold
 * cannot.
 */
export function adaptiveThreshold(
  gray: GrayImage,
  window: number,
  offset: number,
): Mask {
  const { width, height, data } = gray;
  const r = Math.max(1, Math.floor(window / 2));
  const stride = width + 1;
  const integral = new Float64Array(stride * (height + 1));
  for (let y = 0; y < height; y++) {
    let row = 0;
    for (let x = 0; x < width; x++) {
      row += data[y * width + x];
      integral[(y + 1) * stride + x + 1] = integral[y * stride + x + 1] + row;
    }
  }
  const mask = createMask(width, height);
  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - r);
    const y1 = Math.min(height, y + r + 1);
    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(width, x + r + 1);
      const sum =
        integral[y1 * stride + x1] -
        integral[y0 * stride + x1] -
        integral[y1 * stride + x0] +
        integral[y0 * stride + x0];
      const mean = sum / ((x1 - x0) * (y1 - y0));
      mask.data[y * width + x] = data[y * width + x] < mean - offset ? 1 : 0;
    }
  }
  return mask;
}

/** Ink = pixels within `tolerance` (RGB distance, 0..441) of a picked colour. */
export function colourMask(
  image: RgbaImage,
  colour: [number, number, number],
  tolerance: number,
): Mask {
  const mask = createMask(image.width, image.height);
  const t2 = tolerance * tolerance;
  for (let i = 0, j = 0; i < mask.data.length; i++, j += 4) {
    if (image.data[j + 3] < 128) continue;
    const dr = image.data[j] - colour[0];
    const dg = image.data[j + 1] - colour[1];
    const db = image.data[j + 2] - colour[2];
    mask.data[i] = dr * dr + dg * dg + db * db <= t2 ? 1 : 0;
  }
  return mask;
}

/** Mean colour of a small square around a pixel, for picking a line colour. */
export function pickColour(
  image: RgbaImage,
  x: number,
  y: number,
  radius = 1,
): [number, number, number] {
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const px = Math.round(x) + dx;
      const py = Math.round(y) + dy;
      if (px < 0 || py < 0 || px >= image.width || py >= image.height) continue;
      const i = (py * image.width + px) * 4;
      r += image.data[i];
      g += image.data[i + 1];
      b += image.data[i + 2];
      n++;
    }
  }
  return n === 0 ? [0, 0, 0] : [r / n, g / n, b / n];
}

export interface Component {
  label: number;
  area: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  /** Centroid in pixel-edge coordinates (pixel (i, j) centre is (i+.5, j+.5)). */
  cx: number;
  cy: number;
}

/**
 * Labels the connected foreground regions of a mask. `labels` holds 0 for
 * background and 1-based component indices otherwise.
 */
export function connectedComponents(
  mask: Mask,
  eight = true,
): { labels: Int32Array; components: Component[] } {
  const { width, height, data } = mask;
  const labels = new Int32Array(width * height);
  const components: Component[] = [];
  const stack: number[] = [];
  for (let start = 0; start < data.length; start++) {
    if (!data[start] || labels[start]) continue;
    const label = components.length + 1;
    const comp: Component = {
      label,
      area: 0,
      minX: width,
      minY: height,
      maxX: 0,
      maxY: 0,
      cx: 0,
      cy: 0,
    };
    labels[start] = label;
    stack.push(start);
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % width;
      const y = (i - x) / width;
      comp.area++;
      comp.cx += x + 0.5;
      comp.cy += y + 0.5;
      if (x < comp.minX) comp.minX = x;
      if (x > comp.maxX) comp.maxX = x;
      if (y < comp.minY) comp.minY = y;
      if (y > comp.maxY) comp.maxY = y;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if ((dx === 0 && dy === 0) || (!eight && dx !== 0 && dy !== 0)) {
            continue;
          }
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const j = ny * width + nx;
          if (data[j] && !labels[j]) {
            labels[j] = label;
            stack.push(j);
          }
        }
      }
    }
    comp.cx /= comp.area;
    comp.cy /= comp.area;
    components.push(comp);
  }
  return { labels, components };
}

/** Removes ink blobs smaller than `minArea` pixels (dust, JPEG speckle). */
export function removeSmallBlobs(mask: Mask, minArea: number): Mask {
  const { labels, components } = connectedComponents(mask);
  const out = createMask(mask.width, mask.height);
  const keep = components.map((c) => c.area >= minArea);
  for (let i = 0; i < labels.length; i++) {
    if (labels[i] && keep[labels[i] - 1]) out.data[i] = 1;
  }
  return out;
}

/** Grows ink by one pixel (8-neighbourhood) `iterations` times, to close gaps. */
export function dilate(mask: Mask, iterations = 1): Mask {
  let cur = mask;
  for (let it = 0; it < iterations; it++) {
    const next = createMask(cur.width, cur.height);
    for (let y = 0; y < cur.height; y++) {
      for (let x = 0; x < cur.width; x++) {
        let on = 0;
        for (let dy = -1; dy <= 1 && !on; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= cur.width || ny >= cur.height) {
              continue;
            }
            if (cur.data[ny * cur.width + nx]) {
              on = 1;
              break;
            }
          }
        }
        next.data[y * cur.width + x] = on;
      }
    }
    cur = next;
  }
  return cur;
}
