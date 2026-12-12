/**
 * Shared types for CAD pattern import (DXF, AAMA/ASTM D6673 DXF, HPGL/PLT).
 *
 * Parsers produce `CadShape`s in the file's own coordinate system (Y up, in
 * drawing units). `buildCadDrawing` scales them to millimetres, and
 * `cadToSvg` draws them as an SVG at true physical size.
 */

export interface Vec {
  x: number;
  y: number;
}

/** A straight segment, or a circular arc, ending at `to`. */
export type PathSegment =
  | { type: "line"; to: Vec }
  | {
      type: "arc";
      to: Vec;
      /** Radius, in the same units as the points. */
      r: number;
      /** True when the arc spans more than 180°. */
      largeArc: boolean;
      /** True when the arc runs counter-clockwise (in Y-up coordinates). */
      ccw: boolean;
    };

interface ShapeBase {
  /** Layer name as written in the file: "1", "14", "Pen 2", "0", ... */
  layer: string;
  /** Index into the piece list when the shape belongs to a piece. */
  pieceIndex?: number;
  /** Which INSERT of the piece's block this copy comes from (0 = first). */
  instance?: number;
}

export interface PathShape extends ShapeBase {
  kind: "path";
  start: Vec;
  segments: PathSegment[];
  closed: boolean;
}

export interface CircleShape extends ShapeBase {
  kind: "circle";
  center: Vec;
  r: number;
}

export interface TextShape extends ShapeBase {
  kind: "text";
  at: Vec;
  /** Cap height, in the same units as the points. */
  height: number;
  /** Degrees, counter-clockwise from +X. */
  rotation: number;
  /** One entry per line. */
  lines: string[];
  hAlign: "start" | "middle" | "end";
  vAlign: "baseline" | "bottom" | "middle" | "top";
}

export interface PointShape extends ShapeBase {
  kind: "point";
  at: Vec;
  /** Direction in degrees when the file gives one (e.g. a notch angle). */
  angle?: number;
}

export type CadShape = PathShape | CircleShape | TextShape | PointShape;

/** What a shape means for cutting, from the AAMA/ASTM D6673 layer number. */
export enum CadCategory {
  Cut = "cut",
  Sew = "sew",
  Internal = "internal",
  Mirror = "mirror",
  Grainline = "grainline",
  Reference = "reference",
  Notch = "notch",
  DrillHole = "drill",
  Text = "text",
  /** Turn and curve points: construction data, not drawn. */
  ConstructionPoint = "construction",
  /** Quality validation curves: hidden by default. */
  Validation = "validation",
  /** Any other layer; drawn as-is on a layer named after the file's layer. */
  Other = "other",
}

export type CadFormat = "dxf" | "aama" | "hpgl";

/** A pattern piece found in the file, e.g. an AAMA piece BLOCK. */
export interface ParsedPiece {
  /** "Piece Name" annotation, else the block name. */
  name: string;
  /** "Size" annotation, if any. */
  size: string | null;
  /** "Quantity" annotation as a number, if it parses as one. */
  quantity: number | null;
  /** "Category" annotation, if any. */
  category: string | null;
  /** "Material" annotation, if any. */
  material: string | null;
  /** Every "Key: value" annotation found in the piece, as written. */
  annotations: Record<string, string>;
  /** Name of the DXF BLOCK the piece came from. */
  blockName: string;
  /**
   * Geometry below is in millimetres, in the rendered SVG's coordinates
   * (origin at the top left of the SVG, Y down). Null or empty until units are
   * known, or when the piece has none.
   */
  bounds: { x: number; y: number; width: number; height: number } | null;
  /** Cut line (layer 1) as a closed polygon, arcs flattened. */
  boundary: Vec[] | null;
  /** Grainline (layer 7) end points. */
  grainline: [Vec, Vec] | null;
  /** Notch (layer 4) positions on the cut line. */
  notches: Vec[];
  /** Drill hole (layer 13) positions. */
  drillHoles: Vec[];
}

/** Units of a DXF drawing, as millimetres per drawing unit. */
export interface CadUnits {
  mmPerUnit: number;
  /** Where the value came from. */
  source:
    | "insunits" // $INSUNITS header variable
    | "aama" // AAMA "Units: ENGLISH/METRIC" annotation
    | "user" // chosen by the user
    | "hpgl-default" // 40 plotter units per mm
    | "hpgl-user"; // plotter units per mm set by the user
}

export interface CadParseResult {
  format: CadFormat;
  shapes: CadShape[];
  /** Pieces without geometry yet: that needs units. */
  pieces: Omit<
    ParsedPiece,
    "bounds" | "boundary" | "grainline" | "notches" | "drillHoles"
  >[];
  /** Units stated by the file, or null when it doesn't say. */
  units: CadUnits | null;
  /** A likely unit (mm per drawing unit) when `units` is null, e.g. from $MEASUREMENT. */
  suggestedMmPerUnit: number | null;
  /** File-level annotations, e.g. AAMA "Style Name", "Units". */
  annotations: Record<string, string>;
  /** Layer names the file marks as off or frozen. */
  hiddenLayers: string[];
  /** Things the parser skipped or approximated, for the info panel. */
  warnings: CadWarning[];
}

export interface CadWarning {
  /** Message key in the "CadMenu" translations. */
  key: string;
  values?: Record<string, string | number>;
}
