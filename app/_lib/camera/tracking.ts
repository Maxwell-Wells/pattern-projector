import { Point } from "@/_lib/point";
import { Gray } from "./gray";

export interface Template {
  half: number;
  size: number;
  /** Zero-mean template values. */
  data: Float32Array;
  norm: number;
}

export function extractTemplate(
  g: Gray,
  cx: number,
  cy: number,
  half = 12,
): Template | null {
  const x0 = Math.round(cx) - half;
  const y0 = Math.round(cy) - half;
  const size = 2 * half + 1;
  if (x0 < 0 || y0 < 0 || x0 + size > g.width || y0 + size > g.height) {
    return null;
  }
  const data = new Float32Array(size * size);
  let mean = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const v = g.data[(y0 + y) * g.width + x0 + x];
      data[y * size + x] = v;
      mean += v;
    }
  }
  mean /= data.length;
  let norm = 0;
  for (let i = 0; i < data.length; i++) {
    data[i] -= mean;
    norm += data[i] * data[i];
  }
  norm = Math.sqrt(norm);
  return norm < 1e-6 ? null : { half, size, data, norm };
}

export interface MatchResult {
  position: Point;
  /** Normalised cross-correlation of the best match, -1..1. */
  score: number;
}

/** Normalised cross-correlation search around (cx, cy) within +-radius pixels, with sub-pixel refinement. */
export function matchTemplate(
  g: Gray,
  tpl: Template,
  cx: number,
  cy: number,
  radius: number,
): MatchResult | null {
  const { half, size } = tpl;
  const ox = Math.round(cx);
  const oy = Math.round(cy);
  const side = 2 * radius + 1;
  const scores = new Float32Array(side * side).fill(-2);
  let best = -2;
  let bx = 0;
  let by = 0;
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const x0 = ox + dx - half;
      const y0 = oy + dy - half;
      if (x0 < 0 || y0 < 0 || x0 + size > g.width || y0 + size > g.height) {
        continue;
      }
      let mean = 0;
      for (let y = 0; y < size; y++) {
        const row = (y0 + y) * g.width + x0;
        for (let x = 0; x < size; x++) mean += g.data[row + x];
      }
      mean /= size * size;
      let dot = 0;
      let nn = 0;
      for (let y = 0; y < size; y++) {
        const row = (y0 + y) * g.width + x0;
        for (let x = 0; x < size; x++) {
          const v = g.data[row + x] - mean;
          dot += v * tpl.data[y * size + x];
          nn += v * v;
        }
      }
      const s = nn < 1e-6 ? -1 : dot / (Math.sqrt(nn) * tpl.norm);
      scores[(dy + radius) * side + dx + radius] = s;
      if (s > best) {
        best = s;
        bx = dx;
        by = dy;
      }
    }
  }
  if (best <= -2) return null;
  const at = (dx: number, dy: number) => {
    const ix = dx + radius;
    const iy = dy + radius;
    if (ix < 0 || iy < 0 || ix >= side || iy >= side) return null;
    const v = scores[iy * side + ix];
    return v <= -2 ? null : v;
  };
  const parab = (l: number | null, c: number, r: number | null) => {
    if (l === null || r === null) return 0;
    const d = l - 2 * c + r;
    return Math.abs(d) < 1e-9 ? 0 : (0.5 * (l - r)) / d;
  };
  const sx = parab(at(bx - 1, by), best, at(bx + 1, by));
  const sy = parab(at(bx, by - 1), best, at(bx, by + 1));
  return {
    position: { x: ox + bx + sx, y: oy + by + sy },
    score: best,
  };
}
