/**
 * Raster outline detection for "auto-detect" piece separation (IMP-10).
 *
 * Pipeline (all pure, operating on Uint8Array masks, 1 = set):
 *  1. inkMask:     dark pixels of the rendered page are "ink".
 *  2. dilate:      thicken ink by `gapClose` px so small gaps in dashed or
 *                  broken lines don't leak.
 *  3. floodFill:   4-connected fill from the click through non-ink pixels.
 *                  Touching the raster border means the outline isn't closed.
 *  4. dilate:      grow the region back by `gapClose` to undo step 2.
 *  5. absorbInk:   grow into the ink of the cut line (up to `maxLineWidth` px),
 *                  so the outline sits on the outer edge of the printed line
 *                  and the clip keeps the whole line visible.
 *  6. fillHoles:   text, grainline arrows etc. inside the piece become part of it.
 *  7. traceOuterContour + simplifyPolygon.
 */
import { Pt } from "./model";
import { simplifyPolygon } from "./geometry";

export interface Mask {
  data: Uint8Array;
  width: number;
  height: number;
}

export function createMask(width: number, height: number): Mask {
  return { data: new Uint8Array(width * height), width, height };
}

/** Pixels darker than `threshold` (0–255 luminance) and not transparent. */
export function inkMask(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  threshold = 200,
): Mask {
  const m = createMask(width, height);
  for (let i = 0, n = width * height; i < n; i++) {
    const o = i * 4;
    const a = rgba[o + 3];
    if (a < 16) continue;
    const lum = 0.299 * rgba[o] + 0.587 * rgba[o + 1] + 0.114 * rgba[o + 2];
    if (lum < threshold) m.data[i] = 1;
  }
  return m;
}

/** Dilate with a (2r+1)×(2r+1) square kernel (separable, O(n)). */
export function dilate(mask: Mask, r: number): Mask {
  if (r <= 0) return { ...mask, data: mask.data.slice() };
  const { width: w, height: h } = mask;
  const tmp = new Uint8Array(w * h);
  const out = new Uint8Array(w * h);
  // horizontal pass
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let count = 0;
    for (let x = 0; x < Math.min(r, w); x++) count += mask.data[row + x];
    for (let x = 0; x < w; x++) {
      const add = x + r;
      if (add < w) count += mask.data[row + add];
      const rem = x - r - 1;
      if (rem >= 0) count -= mask.data[row + rem];
      tmp[row + x] = count > 0 ? 1 : 0;
    }
  }
  // vertical pass
  for (let x = 0; x < w; x++) {
    let count = 0;
    for (let y = 0; y < Math.min(r, h); y++) count += tmp[y * w + x];
    for (let y = 0; y < h; y++) {
      const add = y + r;
      if (add < h) count += tmp[add * w + x];
      const rem = y - r - 1;
      if (rem >= 0) count -= tmp[rem * w + x];
      out[y * w + x] = count > 0 ? 1 : 0;
    }
  }
  return { data: out, width: w, height: h };
}

export interface FillResult {
  region: Mask;
  area: number;
  touchesBorder: boolean;
}

/** 4-connected flood fill of pixels where `blocked` is 0, from (sx, sy). */
export function floodFill(blocked: Mask, sx: number, sy: number): FillResult {
  const { width: w, height: h } = blocked;
  const region = createMask(w, h);
  sx = Math.floor(sx);
  sy = Math.floor(sy);
  if (sx < 0 || sy < 0 || sx >= w || sy >= h || blocked.data[sy * w + sx]) {
    return { region, area: 0, touchesBorder: false };
  }
  let area = 0;
  let touchesBorder = false;
  const stack: number[] = [sy * w + sx];
  region.data[sy * w + sx] = 1;
  while (stack.length) {
    const i = stack.pop()!;
    area++;
    const x = i % w;
    const y = (i - x) / w;
    if (x === 0 || y === 0 || x === w - 1 || y === h - 1) touchesBorder = true;
    if (x > 0) visit(i - 1);
    if (x < w - 1) visit(i + 1);
    if (y > 0) visit(i - w);
    if (y < h - 1) visit(i + w);
  }
  return { region, area, touchesBorder };

  function visit(j: number) {
    if (!region.data[j] && !blocked.data[j]) {
      region.data[j] = 1;
      stack.push(j);
    }
  }
}

/** Grow `region` into connected `ink` pixels, at most `steps` pixels deep. */
export function absorbInk(region: Mask, ink: Mask, steps: number): Mask {
  const { width: w, height: h } = region;
  const out = region.data.slice();
  let frontier: number[] = [];
  for (let i = 0; i < out.length; i++) if (out[i]) frontier.push(i);
  for (let s = 0; s < steps && frontier.length; s++) {
    const next: number[] = [];
    for (const i of frontier) {
      const x = i % w;
      const y = (i - x) / w;
      const ns = [
        x > 0 ? i - 1 : -1,
        x < w - 1 ? i + 1 : -1,
        y > 0 ? i - w : -1,
        y < h - 1 ? i + w : -1,
      ];
      for (const j of ns) {
        if (j >= 0 && !out[j] && ink.data[j]) {
          out[j] = 1;
          next.push(j);
        }
      }
    }
    frontier = next;
  }
  return { data: out, width: w, height: h };
}

/** Fill enclosed holes: everything not reachable from the border is region. */
export function fillHoles(region: Mask): Mask {
  const { width: w, height: h } = region;
  const outside = new Uint8Array(w * h);
  const stack: number[] = [];
  const seed = (i: number) => {
    if (!region.data[i] && !outside[i]) {
      outside[i] = 1;
      stack.push(i);
    }
  };
  for (let x = 0; x < w; x++) {
    seed(x);
    seed((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    seed(y * w);
    seed(y * w + w - 1);
  }
  while (stack.length) {
    const i = stack.pop()!;
    const x = i % w;
    const y = (i - x) / w;
    if (x > 0) seed(i - 1);
    if (x < w - 1) seed(i + 1);
    if (y > 0) seed(i - w);
    if (y < h - 1) seed(i + w);
  }
  const out = new Uint8Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = outside[i] ? 0 : 1;
  return { data: out, width: w, height: h };
}

export function union(a: Mask, b: Mask): Mask {
  const out = new Uint8Array(a.data.length);
  for (let i = 0; i < out.length; i++) out[i] = a.data[i] | b.data[i];
  return { data: out, width: a.width, height: a.height };
}

/**
 * Trace the outer boundary of the 4-connected component containing the
 * top-most, left-most set pixel. Returns pixel-corner coordinates, clockwise
 * on screen, with only the corner vertices. Empty if the mask is empty.
 */
export function traceOuterContour(mask: Mask): Pt[] {
  const { width: w, height: h, data } = mask;
  let start = -1;
  for (let i = 0; i < data.length; i++) {
    if (data[i]) {
      start = i;
      break;
    }
  }
  if (start < 0) return [];
  const at = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < w && y < h ? data[y * w + x] === 1 : false;

  const sx = start % w;
  const sy = (start - sx) / w;
  // Walk along pixel edges with the region on the right-hand side.
  let x = sx;
  let y = sy;
  let dx = 1;
  let dy = 0;
  const pts: Pt[] = [{ x, y }];
  const maxSteps = 4 * (w + 1) * (h + 1);
  for (let step = 0; step < maxSteps; step++) {
    x += dx;
    y += dy;
    if (x === sx && y === sy && dx === 1 && dy === 0) break;
    // pixels ahead-left / ahead-right of vertex (x, y) for direction (dx, dy)
    let al: boolean;
    let ar: boolean;
    if (dx === 1) {
      al = at(x, y - 1);
      ar = at(x, y);
    } else if (dx === -1) {
      al = at(x - 1, y);
      ar = at(x - 1, y - 1);
    } else if (dy === 1) {
      al = at(x, y);
      ar = at(x - 1, y);
    } else {
      al = at(x - 1, y - 1);
      ar = at(x, y - 1);
    }
    let ndx = dx;
    let ndy = dy;
    if (!ar) {
      // turn right
      ndx = -dy;
      ndy = dx;
    } else if (al) {
      // turn left
      ndx = dy;
      ndy = -dx;
    }
    if (ndx !== dx || ndy !== dy) {
      pts.push({ x, y });
      dx = ndx;
      dy = ndy;
      if (x === sx && y === sy && dx === 1 && dy === 0) break;
    }
  }
  // The start vertex is a corner (we arrive going up or left), drop repeat.
  const last = pts[pts.length - 1];
  if (pts.length > 1 && last.x === pts[0].x && last.y === pts[0].y) pts.pop();
  return pts;
}

export interface DetectOptions {
  /** Luminance below which a pixel counts as ink. */
  inkThreshold: number;
  /** Close gaps in lines up to ~2× this many pixels. */
  gapClose: number;
  /** How far (px) to grow into the cut line's ink. */
  maxLineWidth: number;
  /** Douglas–Peucker tolerance in px. */
  simplifyTolerance: number;
  /** Reject regions covering more than this fraction of the raster. */
  maxAreaFraction: number;
  /** Reject regions smaller than this many pixels. */
  minArea: number;
}

export const DEFAULT_DETECT_OPTIONS: DetectOptions = {
  inkThreshold: 200,
  gapClose: 2,
  maxLineWidth: 4,
  simplifyTolerance: 0.6,
  maxAreaFraction: 0.9,
  minArea: 64,
};

export type DetectFailure = "onLine" | "open" | "tooSmall" | "tooLarge";

export type DetectResult =
  | { ok: true; region: Mask; outline: Pt[] }
  | { ok: false; reason: DetectFailure };

/** Find the filled region of the closed outline around (sx, sy). */
export function detectRegion(
  ink: Mask,
  sx: number,
  sy: number,
  options: Partial<DetectOptions> = {},
): { ok: true; region: Mask } | { ok: false; reason: DetectFailure } {
  const o = { ...DEFAULT_DETECT_OPTIONS, ...options };
  const blocked = dilate(ink, o.gapClose);
  const fill = floodFill(blocked, sx, sy);
  if (fill.area === 0) return { ok: false, reason: "onLine" };
  if (fill.touchesBorder) return { ok: false, reason: "open" };
  if (fill.area > o.maxAreaFraction * ink.width * ink.height) {
    return { ok: false, reason: "tooLarge" };
  }
  if (fill.area < o.minArea) return { ok: false, reason: "tooSmall" };
  // Restore the area eaten by gap closing, but never past the ink itself.
  const grown = dilate(fill.region, o.gapClose);
  for (let i = 0; i < grown.data.length; i++) {
    if (grown.data[i] && ink.data[i] && !fill.region.data[i]) {
      // Ink pixels are handled by absorbInk below so the line keeps its shape.
      grown.data[i] = 0;
    }
  }
  const withLine = absorbInk(grown, ink, o.maxLineWidth);
  return { ok: true, region: fillHoles(withLine) };
}

/** Trace and simplify a region into an outline in pixel coordinates. */
export function regionToOutline(region: Mask, tolerance: number): Pt[] {
  return simplifyPolygon(traceOuterContour(region), tolerance);
}

/** Full detection: region + simplified outline (pixel coordinates). */
export function detectOutline(
  ink: Mask,
  sx: number,
  sy: number,
  options: Partial<DetectOptions> = {},
): DetectResult {
  const o = { ...DEFAULT_DETECT_OPTIONS, ...options };
  const r = detectRegion(ink, sx, sy, o);
  if (!r.ok) return r;
  return {
    ok: true,
    region: r.region,
    outline: regionToOutline(r.region, o.simplifyTolerance),
  };
}

/** True when all set pixels form one 4-connected component. */
export function isConnected(mask: Mask): boolean {
  let first = -1;
  let total = 0;
  for (let i = 0; i < mask.data.length; i++) {
    if (mask.data[i]) {
      total++;
      if (first < 0) first = i;
    }
  }
  if (total === 0) return true;
  const blocked = { ...mask, data: mask.data.map((v) => (v ? 0 : 1)) };
  const x = first % mask.width;
  const y = (first - x) / mask.width;
  return floodFill(blocked, x, y).area === total;
}
