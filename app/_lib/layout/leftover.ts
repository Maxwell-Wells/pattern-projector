/**
 * Zero-waste view (NICHE-06): leftover regions of a layout, highlighted and
 * convertible to rectangular pieces (pockets, facings, ties). Pure; pt.
 *
 * The used part of the canvas is rasterised into cells; a cell is used when
 * a piece (grown by half the blade gap) covers its centre. Free cells are
 * grouped into 4-connected regions; for each we give its outline and the
 * largest axis-aligned rectangle that fits in it.
 */
import { pointInPolygon } from "@/_lib/pieces/geometry";
import { Pt, PtRect } from "@/_lib/pieces/model";
import { createMask, traceOuterContour } from "@/_lib/pieces/contour";
import { Shape, pointPolygonDistance } from "./collision";

export interface LeftoverRegion {
  area: number;
  box: PtRect;
  outline: Pt[];
  /** Largest rectangle inside the region (pt). */
  rect: PtRect;
}

export interface LeftoverResult {
  regions: LeftoverRegion[];
  /** Free area in the used length, pt². */
  wasteArea: number;
  totalArea: number;
  cell: number;
}

/** Largest rectangle of 1s in a binary grid (histogram method). */
export function largestRectangle(
  grid: Uint8Array,
  w: number,
  h: number,
): { x: number; y: number; width: number; height: number } {
  const heights = new Array<number>(w).fill(0);
  let best = { x: 0, y: 0, width: 0, height: 0 };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      heights[x] = grid[y * w + x] ? heights[x] + 1 : 0;
    }
    const stack: number[] = [];
    for (let x = 0; x <= w; x++) {
      const cur = x === w ? 0 : heights[x];
      while (stack.length && heights[stack[stack.length - 1]] >= cur) {
        const top = stack.pop() as number;
        const hh = heights[top];
        const left = stack.length ? stack[stack.length - 1] + 1 : 0;
        const ww = x - left;
        if (hh * ww > best.width * best.height) {
          best = { x: left, y: y - hh + 1, width: ww, height: hh };
        }
      }
      stack.push(x);
    }
  }
  return best;
}

export function leftoverRegions(
  shapes: Shape[],
  length: number,
  width: number,
  options: { cell?: number; gap?: number; minArea?: number } = {},
): LeftoverResult {
  const totalArea = Math.max(0, length * width);
  // Aim for at most ~120k cells.
  const cell = options.cell ?? Math.max(9, Math.sqrt(totalArea / 120_000) || 9);
  const nx = Math.max(1, Math.ceil(length / cell));
  const ny = Math.max(1, Math.ceil(width / cell));
  const grow = (options.gap ?? 0) / 2;
  const free = new Uint8Array(nx * ny).fill(1);
  for (const s of shapes) {
    const x0 = Math.max(0, Math.floor((s.box.x - grow) / cell));
    const x1 = Math.min(
      nx - 1,
      Math.floor((s.box.x + s.box.width + grow) / cell),
    );
    const y0 = Math.max(0, Math.floor((s.box.y - grow) / cell));
    const y1 = Math.min(
      ny - 1,
      Math.floor((s.box.y + s.box.height + grow) / cell),
    );
    for (let j = y0; j <= y1; j++) {
      for (let i = x0; i <= x1; i++) {
        const k = j * nx + i;
        if (!free[k]) continue;
        const c = { x: (i + 0.5) * cell, y: (j + 0.5) * cell };
        for (const poly of s.polys) {
          if (
            pointInPolygon(c, poly) ||
            (grow > 0 && pointPolygonDistance(c, poly) < grow)
          ) {
            free[k] = 0;
            break;
          }
        }
      }
    }
  }
  const minArea = options.minArea ?? 0;
  const seen = new Uint8Array(nx * ny);
  const regions: LeftoverRegion[] = [];
  let wasteCells = 0;
  for (let start = 0; start < free.length; start++) {
    if (!free[start] || seen[start]) continue;
    const comp: number[] = [];
    const stack = [start];
    seen[start] = 1;
    while (stack.length) {
      const k = stack.pop() as number;
      comp.push(k);
      const x = k % nx;
      const y = (k - x) / nx;
      const nb = [
        x > 0 ? k - 1 : -1,
        x < nx - 1 ? k + 1 : -1,
        y > 0 ? k - nx : -1,
        y < ny - 1 ? k + nx : -1,
      ];
      for (const n of nb) {
        if (n >= 0 && free[n] && !seen[n]) {
          seen[n] = 1;
          stack.push(n);
        }
      }
    }
    wasteCells += comp.length;
    const area = comp.length * cell * cell;
    if (area < minArea) continue;
    let mx0 = nx;
    let my0 = ny;
    let mx1 = 0;
    let my1 = 0;
    for (const k of comp) {
      const x = k % nx;
      const y = (k - x) / nx;
      mx0 = Math.min(mx0, x);
      my0 = Math.min(my0, y);
      mx1 = Math.max(mx1, x);
      my1 = Math.max(my1, y);
    }
    const bw = mx1 - mx0 + 1;
    const bh = my1 - my0 + 1;
    const mask = createMask(bw, bh);
    for (const k of comp) {
      const x = k % nx;
      const y = (k - x) / nx;
      mask.data[(y - my0) * bw + (x - mx0)] = 1;
    }
    const outline = traceOuterContour(mask).map((p) => ({
      x: (p.x + mx0) * cell,
      y: (p.y + my0) * cell,
    }));
    const r = largestRectangle(mask.data, bw, bh);
    regions.push({
      area,
      box: {
        x: mx0 * cell,
        y: my0 * cell,
        width: bw * cell,
        height: bh * cell,
      },
      outline,
      rect: {
        x: (r.x + mx0) * cell,
        y: (r.y + my0) * cell,
        width: r.width * cell,
        height: r.height * cell,
      },
    });
  }
  regions.sort((a, b) => b.area - a.area);
  return {
    regions,
    wasteArea: Math.min(totalArea, wasteCells * cell * cell),
    totalArea,
    cell,
  };
}
