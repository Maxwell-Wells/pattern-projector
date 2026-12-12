/**
 * Shared geometry for stitched (tiled) pages. The PDF viewer and the PDF
 * export both place pages with these functions, so what you see is what you
 * export.
 *
 * Units are PDF points (1/72 in). "Page coordinates" have their origin at the
 * top-left corner of the displayed page with y pointing down. "Layout
 * coordinates" have their origin at the top-left corner of the stitched
 * layout with y pointing down.
 */
import {
  LineDirection,
  StitchSettings,
  TileOffset,
  TrimMargins,
} from "./interfaces/stitch-settings";
import { getRowsColumns } from "./get-page-numbers";

/** Affine matrix in PDF order: x' = a*x + c*y + e, y' = b*x + d*y + f */
export type Affine = [number, number, number, number, number, number];

export interface PageSize {
  width: number;
  height: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface TilePlacement {
  /** Index in the page range */
  index: number;
  /** Page number, 0 for a blank tile */
  page: number;
  row: number;
  col: number;
  /** Top-left corner of the cell in layout coordinates, before fine adjustment */
  x: number;
  y: number;
  width: number;
  height: number;
  offset: TileOffset;
  /** Visible part of the page in page coordinates */
  visible: Rect;
}

export interface TileLayout {
  tiles: TilePlacement[];
  rows: number;
  cols: number;
  /** Size of the largest page */
  tileWidth: number;
  tileHeight: number;
  /** Distance from one cell to the next */
  stepX: number;
  stepY: number;
  width: number;
  height: number;
}

export const ZERO_OFFSET: TileOffset = { x: 0, y: 0, rotation: 0 };

export function getPageOffset(
  settings: Pick<StitchSettings, "pageOffsets">,
  page: number,
): TileOffset {
  const o = settings.pageOffsets?.[String(page)];
  if (!o) return ZERO_OFFSET;
  return {
    x: Number(o.x) || 0,
    y: Number(o.y) || 0,
    rotation: Number(o.rotation) || 0,
  };
}

export function isZeroOffset(o: TileOffset): boolean {
  return o.x === 0 && o.y === 0 && o.rotation === 0;
}

export function hasPageOffsets(
  settings: Pick<StitchSettings, "pageOffsets">,
): boolean {
  return Object.values(settings.pageOffsets ?? {}).some(
    (o) => !isZeroOffset(o),
  );
}

export function visibleRect(size: PageSize, trim?: TrimMargins | null): Rect {
  if (!trim) return { x: 0, y: 0, width: size.width, height: size.height };
  const left = Math.max(0, trim.left);
  const top = Math.max(0, trim.top);
  return {
    x: left,
    y: top,
    width: Math.max(0, size.width - left - Math.max(0, trim.right)),
    height: Math.max(0, size.height - top - Math.max(0, trim.bottom)),
  };
}

/** Row and column of the tile at index i, matching the viewer's grid flow. */
export function cellOf(
  index: number,
  rows: number,
  cols: number,
  lineDirection: LineDirection,
): { row: number; col: number } {
  if (lineDirection === LineDirection.Row) {
    return { row: index % rows, col: Math.floor(index / rows) };
  }
  return { row: Math.floor(index / cols), col: index % cols };
}

export function computeTileLayout(
  pages: number[],
  getSize: (page: number) => PageSize | undefined,
  settings: Pick<
    StitchSettings,
    "lineCount" | "lineDirection" | "edgeInsets" | "pageOffsets" | "trim"
  >,
): TileLayout {
  const [rows, cols] = getRowsColumns(
    pages,
    settings.lineCount,
    settings.lineDirection,
  );
  let tileWidth = 0;
  let tileHeight = 0;
  for (const p of pages) {
    if (p <= 0) continue;
    const s = getSize(p);
    if (!s) continue;
    tileWidth = Math.max(tileWidth, s.width);
    tileHeight = Math.max(tileHeight, s.height);
  }
  const stepX = tileWidth - (settings.edgeInsets?.horizontal ?? 0);
  const stepY = tileHeight - (settings.edgeInsets?.vertical ?? 0);
  const tiles = pages.map((page, index) => {
    const { row, col } = cellOf(index, rows, cols, settings.lineDirection);
    const size = (page > 0 && getSize(page)) || { width: 0, height: 0 };
    return {
      index,
      page,
      row,
      col,
      x: col * stepX,
      y: row * stepY,
      width: size.width,
      height: size.height,
      offset: page > 0 ? getPageOffset(settings, page) : ZERO_OFFSET,
      visible: visibleRect(size, settings.trim),
    };
  });
  return {
    tiles,
    rows,
    cols,
    tileWidth,
    tileHeight,
    stepX,
    stepY,
    width: Math.max(0, tileWidth + (cols - 1) * stepX),
    height: Math.max(0, tileHeight + (rows - 1) * stepY),
  };
}

export function multiply(m: Affine, n: Affine): Affine {
  // Returns m ∘ n: apply n first, then m.
  const [a, b, c, d, e, f] = m;
  const [a2, b2, c2, d2, e2, f2] = n;
  return [
    a * a2 + c * b2,
    b * a2 + d * b2,
    a * c2 + c * d2,
    b * c2 + d * d2,
    a * e2 + c * f2 + e,
    b * e2 + d * f2 + f,
  ];
}

export function applyAffine(
  m: Affine,
  p: { x: number; y: number },
): { x: number; y: number } {
  return {
    x: m[0] * p.x + m[2] * p.y + m[4],
    y: m[1] * p.x + m[3] * p.y + m[5],
  };
}

export function invertAffine(m: Affine): Affine {
  const [a, b, c, d, e, f] = m;
  const det = a * d - b * c;
  return [
    d / det,
    -b / det,
    -c / det,
    a / det,
    (c * f - d * e) / det,
    (b * e - a * f) / det,
  ];
}

/**
 * Maps page coordinates of a tile to layout coordinates: rotate about the
 * page centre, then move to the cell and apply the fine offset.
 * Equivalent to CSS `transform: translate(ox, oy) rotate(r)` with the
 * transform origin at the page centre, at `left: x; top: y`.
 */
export function tileMatrix(
  tile: Pick<TilePlacement, "x" | "y" | "width" | "height" | "offset">,
): Affine {
  const theta = (tile.offset.rotation * Math.PI) / 180;
  const cos = Math.cos(theta);
  const sin = Math.sin(theta);
  const cx = tile.width / 2;
  const cy = tile.height / 2;
  // p' = R (p - c) + c + t
  return [
    cos,
    sin,
    -sin,
    cos,
    cx - cos * cx + sin * cy + tile.x + tile.offset.x,
    cy - sin * cx - cos * cy + tile.y + tile.offset.y,
  ];
}

/**
 * Maps PDF user space of a page (y up) to its displayed page coordinates
 * (y down), taking the visible box and the page's /Rotate into account.
 * box is [x0, y0, x1, y1].
 */
export function pageToDisplayMatrix(
  box: [number, number, number, number],
  rotate: number = 0,
): Affine {
  const [x0, y0, x1, y1] = box;
  const r = (((Math.round(rotate / 90) * 90) % 360) + 360) % 360;
  switch (r) {
    case 90:
      return [0, 1, 1, 0, -y0, -x0];
    case 180:
      return [-1, 0, 0, 1, x1, -y0];
    case 270:
      return [0, -1, -1, 0, y1, x1];
    default:
      return [1, 0, 0, -1, -x0, y1];
  }
}

/** Maps layout coordinates (y down) to PDF coordinates of an output page of the given height (y up). */
export function layoutToPdfMatrix(layoutHeight: number): Affine {
  return [1, 0, 0, -1, 0, layoutHeight];
}

/** The four corners of the tile's visible area, in layout coordinates. */
export function visibleCorners(
  tile: TilePlacement,
): { x: number; y: number }[] {
  const m = tileMatrix(tile);
  const v = tile.visible;
  return [
    { x: v.x, y: v.y },
    { x: v.x + v.width, y: v.y },
    { x: v.x + v.width, y: v.y + v.height },
    { x: v.x, y: v.y + v.height },
  ].map((p) => applyAffine(m, p));
}

/** Tiles that share an edge in the grid: the right neighbour and the one below. */
export function neighbourPairs(
  layout: TileLayout,
): { a: TilePlacement; b: TilePlacement; side: "right" | "bottom" }[] {
  const byCell = new Map<string, TilePlacement>();
  for (const t of layout.tiles) {
    if (t.page > 0) byCell.set(`${t.row},${t.col}`, t);
  }
  const pairs: {
    a: TilePlacement;
    b: TilePlacement;
    side: "right" | "bottom";
  }[] = [];
  for (const t of layout.tiles) {
    if (t.page <= 0) continue;
    const right = byCell.get(`${t.row},${t.col + 1}`);
    if (right) pairs.push({ a: t, b: right, side: "right" });
    const below = byCell.get(`${t.row + 1},${t.col}`);
    if (below) pairs.push({ a: t, b: below, side: "bottom" });
  }
  return pairs;
}

export function round(n: number, digits: number = 2): number {
  const f = Math.pow(10, digits);
  return Math.round(n * f) / f;
}

/**
 * Builds a page range string such as "2-5,0,7" that keeps blank tiles (0).
 */
export function buildPageRange(pages: number[]): string {
  const parts: string[] = [];
  let i = 0;
  while (i < pages.length) {
    const start = pages[i];
    let j = i;
    if (start > 0) {
      while (j + 1 < pages.length && pages[j + 1] === pages[j] + 1) j++;
    }
    parts.push(j > i ? `${start}-${pages[j]}` : `${start}`);
    i = j + 1;
  }
  return parts.join(",");
}

/**
 * Finds the page under a layout point and returns the point in that page's
 * coordinates. Both are in layout units (points, or CSS pixels when `scale`
 * converts points to pixels). Fine adjustments (offset and rotation about the
 * tile centre) are undone; the topmost (last) tile wins where tiles overlap,
 * and points outside a trimmed page's visible area are ignored.
 */
export function locateTileInLayout(
  p: { x: number; y: number },
  layout: Pick<TileLayout, "tiles">,
  scale = 1,
): { page: number; x: number; y: number } | null {
  for (let i = layout.tiles.length - 1; i >= 0; i--) {
    const tile = layout.tiles[i];
    if (tile.page <= 0 || tile.width <= 0 || tile.height <= 0) continue;
    const w = tile.width * scale;
    const h = tile.height * scale;
    const cx = (tile.x + tile.offset.x) * scale + w / 2;
    const cy = (tile.y + tile.offset.y) * scale + h / 2;
    const a = (-tile.offset.rotation * Math.PI) / 180;
    const dx = p.x - cx;
    const dy = p.y - cy;
    const x = dx * Math.cos(a) - dy * Math.sin(a) + w / 2;
    const y = dx * Math.sin(a) + dy * Math.cos(a) + h / 2;
    const v = tile.visible;
    if (
      x >= v.x * scale &&
      y >= v.y * scale &&
      x <= (v.x + v.width) * scale &&
      y <= (v.y + v.height) * scale
    ) {
      return { page: tile.page, x, y };
    }
  }
  return null;
}
