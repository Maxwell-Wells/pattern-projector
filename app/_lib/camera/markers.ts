import { Point } from "@/_lib/point";
import {
  Blob,
  Gray,
  connectedComponents,
  otsu,
  sampleBilinear,
} from "./gray";
import { applyH, fitHomography } from "./homography";

/**
 * Fiducial markers: a 5x5 cell square. The outer ring of cells is black, the
 * inner 3x3 cells carry a 9-bit code (black = 1). The code table is chosen so
 * that all four rotations of all markers are distinguishable, which gives both
 * the ID and the orientation of the marker.
 */
export const MARKER_CELLS = 5;
export const MARKER_COUNT = 4;

function rotWordCW(word: number): number {
  // bits index = r * 3 + c, rotate 90 degrees clockwise: new[r][c] = old[2-c][r]
  let out = 0;
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      const src = (2 - c) * 3 + r;
      if ((word >> src) & 1) out |= 1 << (r * 3 + c);
    }
  }
  return out;
}

function popcount(w: number): number {
  let n = 0;
  while (w) {
    n += w & 1;
    w >>= 1;
  }
  return n;
}

function hamming(a: number, b: number): number {
  return popcount(a ^ b);
}

function buildCodes(): number[] {
  for (const minDist of [3, 2]) {
    const chosen: number[] = [];
    const forms = (w: number) => {
      const r1 = rotWordCW(w);
      const r2 = rotWordCW(r1);
      return [w, r1, r2, rotWordCW(r2)];
    };
    for (let w = 0; w < 512 && chosen.length < MARKER_COUNT; w++) {
      const pc = popcount(w);
      if (pc < 3 || pc > 6) continue;
      const f = forms(w);
      let ok = true;
      for (let i = 0; i < 4 && ok; i++) {
        for (let j = i + 1; j < 4; j++) {
          if (hamming(f[i], f[j]) < minDist) {
            ok = false;
            break;
          }
        }
      }
      for (const c of chosen) {
        if (!ok) break;
        for (const a of forms(c)) {
          for (const b of f) {
            if (hamming(a, b) < minDist) ok = false;
          }
        }
      }
      if (ok) chosen.push(w);
    }
    if (chosen.length === MARKER_COUNT) return chosen;
  }
  throw new Error("Could not build marker code table");
}

export const MARKER_CODES: number[] = buildCodes();

/** Cells of marker `id` in row-major order, true = black. 5x5. */
export function markerCells(id: number): boolean[][] {
  const word = MARKER_CODES[id];
  const cells: boolean[][] = [];
  for (let r = 0; r < MARKER_CELLS; r++) {
    const row: boolean[] = [];
    for (let c = 0; c < MARKER_CELLS; c++) {
      const border = r === 0 || c === 0 || r === 4 || c === 4;
      row.push(border ? true : ((word >> ((r - 1) * 3 + (c - 1))) & 1) === 1);
    }
    cells.push(row);
  }
  return cells;
}

/**
 * Marker placement in table millimetres (x right, y down, origin at the TL
 * corner of the calibration area). `insetMm` is the gap between the mat edge
 * and the marker's outer edge. IDs: 0 TL, 1 TR, 2 BR, 3 BL. Each marker must be
 * placed with its printed "top" arrow pointing to the far (top) edge.
 */
export interface MarkerLayoutOptions {
  matWidthMm: number;
  matHeightMm: number;
  markerSizeMm: number;
  insetMm: number;
}

/** Corners [TL, TR, BR, BL] of each marker in table mm, indexed by id. */
export function markerLayout(o: MarkerLayoutOptions): Point[][] {
  const { matWidthMm: w, matHeightMm: h, markerSizeMm: s, insetMm: g } = o;
  const tl = [
    { x: g, y: g },
    { x: w - g - s, y: g },
    { x: w - g - s, y: h - g - s },
    { x: g, y: h - g - s },
  ];
  return tl.map((p) => [
    { x: p.x, y: p.y },
    { x: p.x + s, y: p.y },
    { x: p.x + s, y: p.y + s },
    { x: p.x, y: p.y + s },
  ]);
}

export interface DetectedMarker {
  id: number;
  /** Image corners in marker order: TL, TR, BR, BL of the marker itself. */
  corners: Point[];
  center: Point;
  /** Mean side length in pixels. */
  sidePx: number;
}

interface Line {
  px: number;
  py: number;
  dx: number;
  dy: number;
}

function fitLine(pts: Point[]): Line | null {
  if (pts.length < 2) return null;
  const n = pts.length;
  const cx = pts.reduce((s, p) => s + p.x, 0) / n;
  const cy = pts.reduce((s, p) => s + p.y, 0) / n;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (const p of pts) {
    const dx = p.x - cx;
    const dy = p.y - cy;
    sxx += dx * dx;
    sxy += dx * dy;
    syy += dy * dy;
  }
  const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  return { px: cx, py: cy, dx: Math.cos(ang), dy: Math.sin(ang) };
}

function intersect(a: Line, b: Line): Point | null {
  const det = a.dx * -b.dy - a.dy * -b.dx;
  if (Math.abs(det) < 1e-9) return null;
  const rx = b.px - a.px;
  const ry = b.py - a.py;
  const t = (rx * -b.dy - ry * -b.dx) / det;
  return { x: a.px + t * a.dx, y: a.py + t * a.dy };
}

function cross(o: Point, a: Point, b: Point): number {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}

function polygonArea(q: Point[]): number {
  let a = 0;
  for (let i = 0; i < q.length; i++) {
    const p = q[i];
    const n = q[(i + 1) % q.length];
    a += p.x * n.y - n.x * p.y;
  }
  return Math.abs(a) / 2;
}

/** Rough quadrilateral of a convex blob via farthest points. Clockwise (image coords). */
function roughQuad(blob: Blob): Point[] | null {
  const b = blob.boundary;
  const cx = blob.sumX / blob.area;
  const cy = blob.sumY / blob.area;
  let a = b[0];
  let best = -1;
  for (const p of b) {
    const d = (p.x - cx) ** 2 + (p.y - cy) ** 2;
    if (d > best) {
      best = d;
      a = p;
    }
  }
  let c = a;
  best = -1;
  for (const p of b) {
    const d = (p.x - a.x) ** 2 + (p.y - a.y) ** 2;
    if (d > best) {
      best = d;
      c = p;
    }
  }
  let pos = a;
  let neg = a;
  let posBest = 0;
  let negBest = 0;
  for (const p of b) {
    const s = cross(a, c, p);
    if (s > posBest) {
      posBest = s;
      pos = p;
    }
    if (-s > negBest) {
      negBest = -s;
      neg = p;
    }
  }
  if (posBest === 0 || negBest === 0) return null;
  const pts = [a, pos, c, neg];
  pts.sort(
    (p, q) => Math.atan2(p.y - cy, p.x - cx) - Math.atan2(q.y - cy, q.x - cx),
  );
  return pts;
}

/** Sub-pixel refinement of a side by locating the threshold crossing across the edge. */
function refineSide(
  gray: Gray,
  p0: Point,
  p1: Point,
  inside: Point,
  threshold: number,
): Point[] {
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const len = Math.hypot(dx, dy);
  const ux = dx / len;
  const uy = dy / len;
  let nx = -uy;
  let ny = ux;
  // normal pointing outward (away from the interior point)
  if ((p0.x - inside.x) * nx + (p0.y - inside.y) * ny < 0) {
    nx = -nx;
    ny = -ny;
  }
  const out: Point[] = [];
  const samples = Math.max(8, Math.min(40, Math.floor(len / 4)));
  for (let i = 0; i < samples; i++) {
    const t = 0.15 + (0.7 * i) / (samples - 1);
    const bx = p0.x + dx * t;
    const by = p0.y + dy * t;
    // profile from inside (dark) to outside (bright)
    let prevV = sampleBilinear(gray, bx - 3 * nx, by - 3 * ny);
    let prevS = -3;
    for (let s = -2.75; s <= 3; s += 0.25) {
      const v = sampleBilinear(gray, bx + s * nx, by + s * ny);
      if (prevV <= threshold && v > threshold) {
        const f = (threshold - prevV) / (v - prevV);
        const loc = prevS + f * 0.25;
        out.push({ x: bx + loc * nx, y: by + loc * ny });
        break;
      }
      prevV = v;
      prevS = s;
    }
  }
  return out;
}

function refineQuad(gray: Gray, rough: Point[], threshold: number): Point[] {
  const cx = rough.reduce((s, p) => s + p.x, 0) / 4;
  const cy = rough.reduce((s, p) => s + p.y, 0) / 4;
  const lines: Line[] = [];
  for (let i = 0; i < 4; i++) {
    const pts = refineSide(gray, rough[i], rough[(i + 1) % 4], { x: cx, y: cy }, threshold);
    const l = pts.length >= 6 ? fitLine(pts) : null;
    if (!l) return rough;
    lines.push(l);
  }
  const out: Point[] = [];
  for (let i = 0; i < 4; i++) {
    const p = intersect(lines[(i + 3) % 4], lines[i]);
    if (!p) return rough;
    out.push(p);
  }
  // sanity: refined corners must stay close to the rough ones
  for (let i = 0; i < 4; i++) {
    if (Math.hypot(out[i].x - rough[i].x, out[i].y - rough[i].y) > 4) {
      return rough;
    }
  }
  return out;
}

const ROTATIONS = MARKER_CODES.map((w) => {
  const forms = [w];
  for (let k = 1; k < 4; k++) forms.push(rotWordCW(forms[k - 1]));
  return forms;
});

function matchWord(word: number): { id: number; rot: number } | null {
  let best: { id: number; rot: number; d: number } | null = null;
  for (let id = 0; id < ROTATIONS.length; id++) {
    for (let k = 0; k < 4; k++) {
      const d = hamming(word, ROTATIONS[id][k]);
      if (!best || d < best.d) best = { id, rot: k, d };
    }
  }
  // minimum distance of the table is >= 2, so only exact matches are unambiguous
  return best && best.d === 0 ? { id: best.id, rot: best.rot } : null;
}

export interface DetectMarkersOptions {
  minAreaPx?: number;
  /** Override the binarisation threshold. */
  threshold?: number;
}

/** Detects all valid fiducial markers in a grayscale image. */
export function detectMarkers(
  gray: Gray,
  options: DetectMarkersOptions = {},
): DetectedMarker[] {
  const { width, height } = gray;
  const thr = options.threshold ?? otsu(gray);
  const mask = new Uint8Array(width * height);
  for (let i = 0; i < mask.length; i++) mask[i] = gray.data[i] < thr ? 1 : 0;
  const blobs = connectedComponents(
    mask,
    width,
    height,
    options.minAreaPx ?? 120,
    width * height * 0.3,
  );
  const found = new Map<number, DetectedMarker>();
  for (const blob of blobs) {
    const bw = blob.maxX - blob.minX + 1;
    const bh = blob.maxY - blob.minY + 1;
    const aspect = bw / bh;
    // a rotated square is still roughly as wide as it is tall
    if (aspect < 0.5 || aspect > 2) continue;
    const rough = roughQuad(blob);
    if (!rough) continue;
    const roughArea = polygonArea(rough);
    const fill = blob.area / roughArea;
    if (fill < 0.55 || fill > 1.08) continue;
    const quad = refineQuad(gray, rough, thr);
    // convexity / orientation (clockwise in image coordinates means positive cross)
    let convex = true;
    for (let i = 0; i < 4; i++) {
      if (cross(quad[i], quad[(i + 1) % 4], quad[(i + 2) % 4]) <= 0) {
        convex = false;
      }
    }
    if (!convex) continue;
    // sample the code
    let h;
    try {
      h = fitHomography(
        [
          { x: 0, y: 0 },
          { x: MARKER_CELLS, y: 0 },
          { x: MARKER_CELLS, y: MARKER_CELLS },
          { x: 0, y: MARKER_CELLS },
        ],
        quad,
      );
    } catch {
      continue;
    }
    // the border ring must be dark
    let ringOk = true;
    for (let i = 0; i < MARKER_CELLS && ringOk; i++) {
      const centres = [
        { x: i + 0.5, y: 0.5 },
        { x: i + 0.5, y: 4.5 },
        { x: 0.5, y: i + 0.5 },
        { x: 4.5, y: i + 0.5 },
      ];
      for (const c of centres) {
        const p = applyH(h, c);
        if (sampleBilinear(gray, p.x, p.y) >= thr) ringOk = false;
      }
    }
    if (!ringOk) continue;
    let word = 0;
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const p = applyH(h, { x: c + 1.5, y: r + 1.5 });
        if (sampleBilinear(gray, p.x, p.y) < thr) word |= 1 << (r * 3 + c);
      }
    }
    const m = matchWord(word);
    if (!m) continue;
    const corners = [0, 1, 2, 3].map((i) => quad[(i + m.rot) % 4]);
    const center = {
      x: corners.reduce((s, p) => s + p.x, 0) / 4,
      y: corners.reduce((s, p) => s + p.y, 0) / 4,
    };
    let side = 0;
    for (let i = 0; i < 4; i++) {
      side +=
        Math.hypot(
          corners[i].x - corners[(i + 1) % 4].x,
          corners[i].y - corners[(i + 1) % 4].y,
        ) / 4;
    }
    const det: DetectedMarker = { id: m.id, corners, center, sidePx: side };
    const prev = found.get(m.id);
    if (!prev || prev.sidePx < det.sidePx) found.set(m.id, det);
  }
  return Array.from(found.values()).sort((a, b) => a.id - b.id);
}
