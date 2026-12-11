/**
 * Guesses the rows and columns of a tiled pattern from the text on its pages:
 * tile labels such as "A1", "1-2" or "Row 1 Col 2", or a page map (a page that
 * shows the page numbers laid out in a grid).
 */
import { LineDirection } from "./interfaces/stitch-settings";
import { buildPageRange } from "./tile-layout";

export interface TextItemLike {
  str: string;
  /** [a, b, c, d, e, f] text matrix in PDF user space */
  transform: number[];
  height?: number;
}

export type LabelFormat =
  | "letterNumber"
  | "numberLetter"
  | "numberPair"
  | "rowCol";

export interface TileLabel {
  format: LabelFormat;
  /** First and second part of the label, both counted from 1 */
  first: number;
  second: number;
  text: string;
  fontSize: number;
}

function letterIndex(s: string): number {
  let n = 0;
  for (const ch of s.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n;
}

/** Reads one tile label, or returns null if the text is not one. */
export function parseTileLabel(
  text: string,
): Omit<TileLabel, "fontSize"> | null {
  const s = text.trim().replace(/\s+/g, " ");
  if (s.length === 0 || s.length > 24) return null;
  let m = s.match(
    /^(?:r|row)\s*\.?\s*(\d{1,2})\s*[,;/\-–]?\s*(?:c|col|column)\s*\.?\s*(\d{1,2})$/i,
  );
  if (m) {
    return { format: "rowCol", first: +m[1], second: +m[2], text: s };
  }
  m = s.match(
    /^(?:c|col|column)\s*\.?\s*(\d{1,2})\s*[,;/\-–]?\s*(?:r|row)\s*\.?\s*(\d{1,2})$/i,
  );
  if (m) {
    return { format: "rowCol", first: +m[2], second: +m[1], text: s };
  }
  m = s.match(/^([A-Z]{1,2})\s?[-–.]?\s?(\d{1,2})$/);
  if (m) {
    return {
      format: "letterNumber",
      first: letterIndex(m[1]),
      second: +m[2],
      text: s,
    };
  }
  m = s.match(/^(\d{1,2})\s?[-–.]?\s?([A-Z]{1,2})$/);
  if (m) {
    return {
      format: "numberLetter",
      first: +m[1],
      second: letterIndex(m[2]),
      text: s,
    };
  }
  m = s.match(/^(\d{1,2})\s?[-–_,:]\s?(\d{1,2})$/);
  if (m) {
    return { format: "numberPair", first: +m[1], second: +m[2], text: s };
  }
  return null;
}

function fontSize(item: TextItemLike): number {
  const [a, b, c, d] = item.transform;
  return Math.max(item.height ?? 0, Math.hypot(c, d), Math.hypot(a, b));
}

/** All labels on a page, also trying neighbouring text pieces joined together. */
export function findTileLabels(items: TextItemLike[]): TileLabel[] {
  const labels: TileLabel[] = [];
  const add = (text: string, item: TextItemLike) => {
    const l = parseTileLabel(text);
    if (l) labels.push({ ...l, fontSize: fontSize(item) });
  };
  items.forEach((item, i) => {
    add(item.str, item);
    const next = items[i + 1];
    if (
      next &&
      Math.abs(next.transform[5] - item.transform[5]) < fontSize(item) * 0.3
    ) {
      add(item.str + next.str, item);
      add(item.str + " " + next.str, item);
    }
  });
  return labels;
}

export type GridMethod = "labels" | "map";

export interface GridGuess {
  method: GridMethod;
  format?: LabelFormat;
  rows: number;
  cols: number;
  /** grid[row][col] is a page number, or 0 for a blank tile */
  grid: number[][];
  pageRange: string;
  lineCount: number;
  lineDirection: LineDirection;
  /** Pages placed in the grid */
  placedPages: number;
  /** Pages that were left out, such as the page map or instructions */
  skippedPages: number[];
  /** Pages whose label was already used by another page */
  conflicts: number[];
  /** Label text of each placed page, for showing the result */
  labels: Map<number, string>;
}

export function gridToSettings(grid: number[][]): {
  pageRange: string;
  lineCount: number;
  lineDirection: LineDirection;
} {
  const cols = Math.max(0, ...grid.map((r) => r.length));
  const pages: number[] = [];
  for (const row of grid) {
    for (let c = 0; c < cols; c++) pages.push(row[c] ?? 0);
  }
  return {
    pageRange: buildPageRange(pages),
    lineCount: cols,
    lineDirection: LineDirection.Column,
  };
}

/** Swaps rows and columns, for labels whose letter means a column. */
export function transposeGuess(guess: GridGuess): GridGuess {
  const grid: number[][] = [];
  for (let c = 0; c < guess.cols; c++) {
    grid.push(guess.grid.map((row) => row[c] ?? 0));
  }
  return {
    ...guess,
    rows: guess.cols,
    cols: guess.rows,
    grid,
    ...gridToSettings(grid),
  };
}

/**
 * Guesses the grid from tile labels printed on the pages. pageTexts[i] holds
 * the text of page i + 1. By default the first part of a label is the row
 * (A1 is row A, column 1); use transposeGuess to swap.
 */
export function guessGridFromLabels(
  pageTexts: TextItemLike[][],
): GridGuess | null {
  const perPage = pageTexts.map(findTileLabels);
  const formats: LabelFormat[] = [
    "rowCol",
    "letterNumber",
    "numberLetter",
    "numberPair",
  ];
  let best: GridGuess | null = null;
  for (const format of formats) {
    const chosen = new Map<number, TileLabel>();
    const skipped: number[] = [];
    perPage.forEach((labels, i) => {
      const own = labels.filter((l) => l.format === format);
      const distinct = new Set(own.map((l) => `${l.first},${l.second}`));
      if (distinct.size >= 4) {
        // Many different labels: a page map or an assembly diagram.
        skipped.push(i + 1);
        return;
      }
      if (own.length === 0) return;
      // The biggest label is the tile's own; smaller ones name neighbours.
      const label = own.reduce((a, b) => (b.fontSize > a.fontSize ? b : a));
      chosen.set(i + 1, label);
    });
    if (chosen.size < 2) continue;
    const firsts = Array.from(chosen.values()).map((l) => l.first);
    const seconds = Array.from(chosen.values()).map((l) => l.second);
    const minFirst = Math.min(...firsts);
    const minSecond = Math.min(...seconds);
    const rows = Math.max(...firsts) - minFirst + 1;
    const cols = Math.max(...seconds) - minSecond + 1;
    if (rows * cols > 400 || rows * cols < chosen.size) continue;
    const grid = Array.from({ length: rows }, () =>
      new Array<number>(cols).fill(0),
    );
    const conflicts: number[] = [];
    const labels = new Map<number, string>();
    for (const [page, label] of chosen) {
      const r = label.first - minFirst;
      const c = label.second - minSecond;
      if (grid[r][c] !== 0) {
        conflicts.push(page);
        continue;
      }
      grid[r][c] = page;
      labels.set(page, label.text);
    }
    const placed = chosen.size - conflicts.length;
    // Most pages should be placed, and the grid should be mostly full.
    if (placed < 2 || placed < (rows * cols) / 2) continue;
    if (!best || placed > best.placedPages) {
      best = {
        method: "labels",
        format,
        rows,
        cols,
        grid,
        placedPages: placed,
        skippedPages: skipped,
        conflicts,
        labels,
        ...gridToSettings(grid),
      };
    }
  }
  return best;
}

function cluster(values: number[], tolerance: number): number[] {
  const sorted = Array.from(new Set(values)).sort((a, b) => a - b);
  const centres: number[][] = [];
  for (const v of sorted) {
    const last = centres[centres.length - 1];
    if (last && v - last[last.length - 1] <= tolerance) last.push(v);
    else centres.push([v]);
  }
  return centres.map((c) => c.reduce((a, b) => a + b, 0) / c.length);
}

function nearestIndex(values: number[], v: number) {
  let best = 0;
  values.forEach((x, i) => {
    if (Math.abs(x - v) < Math.abs(values[best] - v)) best = i;
  });
  return best;
}

/**
 * Guesses the grid from a page map: a page that shows the numbers of the
 * other pages laid out in rows and columns.
 */
export function guessGridFromPageMap(
  pageTexts: TextItemLike[][],
): GridGuess | null {
  const pageCount = pageTexts.length;
  let best: GridGuess | null = null;
  pageTexts.forEach((items, i) => {
    const mapPage = i + 1;
    const numbers = new Map<number, TextItemLike>();
    for (const item of items) {
      const s = item.str.trim();
      if (!/^\d{1,3}$/.test(s)) continue;
      const n = Number(s);
      if (n < 1 || n > pageCount || n === mapPage) continue;
      const old = numbers.get(n);
      // Keep the biggest copy of each number.
      if (!old || fontSize(item) > fontSize(old)) numbers.set(n, item);
    }
    if (numbers.size < 4) return;
    const entries = Array.from(numbers.entries());
    const size = Math.max(...entries.map(([, it]) => fontSize(it)));
    // Use the centre of each number. PDF y points up, so rows go by -y.
    const xs = entries.map(([, it]) => it.transform[4] + fontSize(it) / 2);
    const ys = entries.map(([, it]) => -it.transform[5]);
    const colCentres = cluster(xs, size * 1.2);
    const rowCentres = cluster(ys, size * 1.2);
    const rows = rowCentres.length;
    const cols = colCentres.length;
    if (rows < 2 || cols < 2 || rows * cols > 400) return;
    if (entries.length < rows * cols * 0.6) return;
    const grid = Array.from({ length: rows }, () =>
      new Array<number>(cols).fill(0),
    );
    const conflicts: number[] = [];
    const labels = new Map<number, string>();
    entries.forEach(([page], k) => {
      const r = nearestIndex(rowCentres, ys[k]);
      const c = nearestIndex(colCentres, xs[k]);
      if (grid[r][c] !== 0) {
        conflicts.push(page);
        return;
      }
      grid[r][c] = page;
      labels.set(page, String(page));
    });
    const placed = entries.length - conflicts.length;
    if (conflicts.length > placed / 4) return;
    if (!best || placed > best.placedPages) {
      best = {
        method: "map",
        rows,
        cols,
        grid,
        placedPages: placed,
        skippedPages: [mapPage],
        conflicts,
        labels,
        ...gridToSettings(grid),
      };
    }
  });
  return best;
}

/** Tile labels first, then a page map. */
export function guessGrid(pageTexts: TextItemLike[][]): GridGuess | null {
  return guessGridFromLabels(pageTexts) ?? guessGridFromPageMap(pageTexts);
}
