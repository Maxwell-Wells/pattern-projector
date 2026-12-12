/** Tiling math for the printable PDF (AFT-05). Lengths in pt, y down. */
import { PtRect } from "../pieces";
import { mmToPt } from "./scene";

export type PaperName = "letter" | "a4";
export const PAPER_PT: Record<PaperName, { width: number; height: number }> = {
  letter: { width: 612, height: 792 },
  a4: { width: 595.28, height: 841.89 },
};

export interface TileOptions {
  paper: PaperName;
  orientation: "portrait" | "landscape" | "auto";
  marginMm: number;
  overlapMm: number;
}

export interface Tile {
  row: number;
  col: number;
  /** "A1": row letter(s), 1-based column. */
  label: string;
  /** Top-left of the covered content region. */
  x: number;
  y: number;
  /** Covered content region (printable area). */
  region: PtRect;
}

export interface TilePlan {
  pageWidth: number;
  pageHeight: number;
  margin: number;
  overlap: number;
  printableW: number;
  printableH: number;
  stepX: number;
  stepY: number;
  cols: number;
  rows: number;
  tiles: Tile[];
}

/** 0 → A, 25 → Z, 26 → AA. */
export function rowLabel(row: number): string {
  let s = "";
  let r = row;
  do {
    s = String.fromCharCode(65 + (r % 26)) + s;
    r = Math.floor(r / 26) - 1;
  } while (r >= 0);
  return s;
}

export function tileCount(content: number, printable: number, overlap: number) {
  if (content <= printable) return 1;
  return Math.ceil((content - overlap) / (printable - overlap));
}

export function planTiles(
  contentW: number,
  contentH: number,
  o: TileOptions,
): TilePlan {
  const margin = mmToPt(o.marginMm);
  const overlap = mmToPt(o.overlapMm);
  const paper = PAPER_PT[o.paper];
  const make = (landscape: boolean): TilePlan => {
    const pageWidth = landscape ? paper.height : paper.width;
    const pageHeight = landscape ? paper.width : paper.height;
    const printableW = pageWidth - 2 * margin;
    const printableH = pageHeight - 2 * margin;
    if (printableW <= overlap + 1 || printableH <= overlap + 1) {
      throw new Error("Margins and overlap leave no printable area");
    }
    const cols = tileCount(contentW, printableW, overlap);
    const rows = tileCount(contentH, printableH, overlap);
    const stepX = printableW - overlap;
    const stepY = printableH - overlap;
    const tiles: Tile[] = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = c * stepX;
        const y = r * stepY;
        tiles.push({
          row: r,
          col: c,
          label: `${rowLabel(r)}${c + 1}`,
          x,
          y,
          region: { x, y, width: printableW, height: printableH },
        });
      }
    }
    return {
      pageWidth,
      pageHeight,
      margin,
      overlap,
      printableW,
      printableH,
      stepX,
      stepY,
      cols,
      rows,
      tiles,
    };
  };
  if (o.orientation === "portrait") return make(false);
  if (o.orientation === "landscape") return make(true);
  const p = make(false);
  const l = make(true);
  return l.tiles.length < p.tiles.length ? l : p;
}

/** Whether `rect` overlaps `region` (touching edges don't count). */
export function intersects(a: PtRect, b: PtRect): boolean {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

/** Tiles that hold any of `rects`; used to skip blank pages. */
export function tilesWithContent(plan: TilePlan, rects: PtRect[]): Tile[] {
  return plan.tiles.filter((t) => rects.some((r) => intersects(r, t.region)));
}

/**
 * Registration crosses of a tile, in content coordinates: every
 * intersection of the tile and overlap-zone edges that lies in the tile.
 */
export function registrationPoints(plan: TilePlan, tile: Tile) {
  const xs = new Set<number>();
  const ys = new Set<number>();
  for (let c = 0; c < plan.cols; c++) {
    xs.add(c * plan.stepX);
    xs.add(c * plan.stepX + plan.printableW);
  }
  for (let r = 0; r < plan.rows; r++) {
    ys.add(r * plan.stepY);
    ys.add(r * plan.stepY + plan.printableH);
  }
  const eps = 1e-6;
  const inX = [...xs].filter(
    (x) => x >= tile.x - eps && x <= tile.x + plan.printableW + eps,
  );
  const inY = [...ys].filter(
    (y) => y >= tile.y - eps && y <= tile.y + plan.printableH + eps,
  );
  return inX.flatMap((x) => inY.map((y) => ({ x, y })));
}

/** Content point → tile page point (y down, page top-left origin). */
export function toTilePage(
  plan: TilePlan,
  tile: Tile,
  p: { x: number; y: number },
) {
  return { x: plan.margin + p.x - tile.x, y: plan.margin + p.y - tile.y };
}
