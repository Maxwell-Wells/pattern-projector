/** Factories for new pieces. */
import { bounds, dedupe, rectCenter, area } from "./geometry";
import {
  Material,
  MirrorRule,
  Nap,
  Piece,
  Pt,
  ShapeSpec,
  newCutRequirement,
  newId,
} from "./model";
import { shapeGeometry } from "./shapes";

/** Next free piece number (as a string), e.g. "4". */
export function nextPieceNumber(pieces: Piece[]): string {
  let max = 0;
  for (const p of pieces) {
    const n = parseInt(p.number, 10);
    if (Number.isFinite(n) && n > max) max = n;
  }
  return String(max + 1);
}

/** Stable signature of the page layout pieces were cut from. */
export function layoutSignature(parts: {
  pageCount: number;
  pageRange: string;
  lineCount: number;
  lineDirection: string;
  edgeInsets: { horizontal: number; vertical: number };
}): string {
  return JSON.stringify([
    parts.pageCount,
    parts.pageRange,
    parts.lineCount,
    parts.lineDirection,
    parts.edgeInsets.horizontal,
    parts.edgeInsets.vertical,
  ]);
}

function basePiece(
  pieces: Piece[],
  now: number,
): Omit<Piece, "source" | "outline" | "anchor" | "placement"> {
  return {
    id: newId(),
    holes: [],
    name: "",
    number: nextPieceNumber(pieces),
    size: "",
    cuts: [
      newCutRequirement({
        material: Material.Shell,
        quantity: 1,
        mirrorRule: MirrorRule.Identical,
      }),
    ],
    onFold: false,
    foldLine: null,
    grainline: null,
    nap: Nap.Any,
    notes: "",
    createdAt: now,
  };
}

/** Minimum piece area in pt² (about 1 cm²) to reject accidental clicks. */
export const MIN_PIECE_AREA = 100;

/**
 * A piece separated from the page. It is placed exactly where it sits on the
 * page (identity placement) so nothing moves on creation.
 */
export function createRasterPiece(args: {
  outline: Pt[];
  fileName: string;
  method: "lasso" | "polygon" | "autodetect";
  layoutSignature: string;
  pieces: Piece[];
  now?: number;
}): Piece | null {
  const outline = dedupe(args.outline);
  if (outline.length < 3 || area(outline) < MIN_PIECE_AREA) return null;
  const anchor = rectCenter(bounds(outline));
  return {
    ...basePiece(args.pieces, args.now ?? Date.now()),
    source: {
      kind: "raster",
      fileName: args.fileName,
      method: args.method,
      layoutSignature: args.layoutSignature,
    },
    outline,
    anchor,
    placement: { x: anchor.x, y: anchor.y, rotation: 0, mirrored: false },
  };
}

/** A dimension-only piece centred at `at` (pattern pt). */
export function createShapePiece(args: {
  shape: ShapeSpec;
  at: Pt;
  pieces: Piece[];
  name?: string;
  now?: number;
}): Piece {
  const g = shapeGeometry(args.shape);
  return {
    ...basePiece(args.pieces, args.now ?? Date.now()),
    name: args.name ?? "",
    source: { kind: "shape", shape: args.shape },
    outline: g.outline,
    holes: g.holes,
    anchor: { x: 0, y: 0 },
    placement: { x: args.at.x, y: args.at.y, rotation: 0, mirrored: false },
    grainline: g.grainline,
    foldLine: g.foldLine,
  };
}

/** Replace a shape piece's geometry after its dimensions change. */
export function reshapePiece(piece: Piece, shape: ShapeSpec): Piece {
  const g = shapeGeometry(shape);
  return {
    ...piece,
    source: { kind: "shape", shape },
    outline: g.outline,
    holes: g.holes,
    grainline: g.grainline,
    foldLine: piece.onFold || piece.foldLine ? g.foldLine : null,
  };
}

/** Make a copy of a piece (new id and number, uncut, offset slightly). */
export function duplicatePiece(
  piece: Piece,
  pieces: Piece[],
  offset: Pt,
  now = Date.now(),
): Piece {
  return {
    ...piece,
    id: newId(),
    number: nextPieceNumber(pieces),
    cuts: piece.cuts.map((c) =>
      newCutRequirement({ ...c, id: undefined, cutAt: [] }),
    ),
    placement: {
      ...piece.placement,
      x: piece.placement.x + offset.x,
      y: piece.placement.y + offset.y,
    },
    createdAt: now,
  };
}
