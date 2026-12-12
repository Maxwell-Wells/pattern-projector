import { EdgeInsets } from "./edge-insets";

export enum LineDirection {
  Row = "Row",
  Column = "Column",
}

/**
 * Fine adjustment of one tile, in PDF points (1/72 in).
 * x and y move the page right and down; rotation is in degrees clockwise
 * about the centre of the page.
 */
export interface TileOffset {
  x: number;
  y: number;
  rotation: number;
}

/**
 * Margins, in PDF points, that are hidden on every page so the pages join at
 * a printed border or crop marks.
 */
export interface TrimMargins {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface StitchSettings {
  key: string;
  lineCount: number;
  edgeInsets: EdgeInsets;
  pageRange: string;
  lineDirection: LineDirection;
  /** Per-page fine adjustments, keyed by page number. Optional for settings saved by older versions. */
  pageOffsets?: { [page: string]: TileOffset };
  /** Hide everything outside these margins on each page. Optional for settings saved by older versions. */
  trim?: TrimMargins | null;
}
