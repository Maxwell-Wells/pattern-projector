/**
 * Pattern-piece data model.
 *
 * All piece geometry is stored in **pattern points (pt, 1/72 inch)** in the
 * "source frame": the stitched layout of the open file at pattern scale 1,
 * with the origin at the layout's top-left corner. See docs/piece-model.md.
 */

import type { SeamSpec } from "./seam";
import type { DerivedSpec, DesignMark } from "./derive";
import type {
  AlterationState,
  DerivedInfo,
  Mark,
  ReviewFlag,
} from "./alter/types";
import type { Marking } from "./markings";

/** A point in pattern points (pt). */
export interface Pt {
  readonly x: number;
  readonly y: number;
}

/** A 2-point line in piece-local pattern points. */
export type PtLine = [Pt, Pt];

/** Axis-aligned rectangle in pattern points. */
export interface PtRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export enum Material {
  Shell = "shell",
  Lining = "lining",
  Interfacing = "interfacing",
  Contrast = "contrast",
  Pocketing = "pocketing",
  Custom = "custom",
}

export const MATERIALS: Material[] = [
  Material.Shell,
  Material.Lining,
  Material.Interfacing,
  Material.Contrast,
  Material.Pocketing,
  Material.Custom,
];

/** How copies of a piece relate: a mirrored pair (left/right) or identical copies. */
export enum MirrorRule {
  Pair = "pair",
  Identical = "identical",
}

/** Nap / direction requirement of a piece. */
export enum Nap {
  /** Piece may be rotated 180° on the grain (two-way). */
  Any = "any",
  /** Piece must point one way (napped fabric, one-way print). */
  OneWay = "oneWay",
}

/**
 * One cutting requirement: "cut N in material M".
 * A piece can have several, e.g. "cut 2 shell (pair), cut 1 interfacing".
 */
export interface CutRequirement {
  id: string;
  material: Material;
  /** Display name when material is Custom (e.g. "Mesh"). */
  customMaterial?: string;
  quantity: number;
  mirrorRule: MirrorRule;
  /**
   * Cut status per copy: a timestamp (ms since epoch) when that copy was
   * marked as cut, or null. Always has length === quantity.
   */
  cutAt: (number | null)[];
}

/** Where a piece's shape came from. */
export type PieceSource =
  | {
      kind: "raster";
      /** File the piece was separated from. */
      fileName: string;
      /** How the piece was created. */
      method: "lasso" | "polygon" | "autodetect";
      /**
       * Signature of the page layout (stitch settings, page count) when the
       * piece was created. If it differs from the current one, the clip may
       * no longer show the right part of the page, and the UI warns.
       */
      layoutSignature: string;
      /** Optional explicit clip region in source pt (defaults to outline). */
      clip?: Pt[];
    }
  | {
      kind: "shape";
      shape: ShapeSpec;
    }
  | {
      /**
       * Vector outline in true pt (not scaled with the pattern), e.g. a
       * derived lining or facing (EDIT-07) or a pocket (EDIT-08).
       */
      kind: "vector";
      origin: string;
    };

/** Dimension-only pieces (IMP-08). All lengths in pt. */
export type ShapeSpec =
  | { type: "rectangle"; width: number; height: number }
  | { type: "strip"; width: number; length: number; bias: boolean }
  | { type: "circle"; radius: number }
  | {
      type: "ring";
      /** Waist (inner) radius. */
      innerRadius: number;
      /** Skirt length (outer radius − inner radius). */
      length: number;
      /** 360 = full circle, 180 = half circle, 90 = quarter circle. */
      sweep: 360 | 180 | 90;
    };

/**
 * Placement of a piece relative to the source frame ("the table" before the
 * whole-page transform is applied). Lengths in pt, rotation in degrees
 * clockwise (screen coordinates, y down).
 *
 * pieceToPattern = translate(x, y) · rotate(rotation) · mirror · translate(-anchor)
 */
export interface Placement {
  x: number;
  y: number;
  rotation: number;
  /** Mirrored across the piece's local vertical axis through the anchor. */
  mirrored: boolean;
}

/** Optional per-piece data added by the niche modes. */
export interface PieceNiche {
  /** Performer the piece is cut for (costume shop). */
  performer?: string;
  /** Period-pattern note, e.g. "Patterns of Fashion 1, p. 34". */
  periodNote?: string;
  /** Left/right tag of a mirrored armour pair. */
  side?: "L" | "R";
  /** Links the two pieces of a pair. */
  pairId?: string;
  /** Per-edge bevel angles (foam). */
  bevels?: { edge: number; deg: number; dir: "out" | "in" }[];
  /** Fussy-cut window: draw a centring crosshair. */
  crosshair?: boolean;
  /** Fussy-cut window: finished square side (pt), drawn dashed inside. */
  finishedSize?: number;
  /** Leather: piece is hidden in the finished item, so marked flaws are ok. */
  hidden?: boolean;
  /** Leather: show stitch line and holes on this piece (default: all pieces). */
  stitch?: boolean;
  /**
   * Costume shop: how many times the piece was reset to be cut again after
   * an alteration. (Stored as `recuts` before; read as a fallback.)
   */
  cutAgainCount?: number;
}

export interface Piece {
  id: string;
  source: PieceSource;
  /** Closed outline in source pt (piece-local coordinates). */
  outline: Pt[];
  /** Holes (e.g. the waist of a full circle skirt), in source pt. */
  holes?: Pt[][];
  /** Rotation/mirror pivot in source pt; usually the outline's bbox centre. */
  anchor: Pt;
  placement: Placement;

  // Metadata (IMP-09)
  name: string;
  number: string;
  size: string;
  cuts: CutRequirement[];
  onFold: boolean;
  /** Fold line in piece-local pt; meaningful when onFold. */
  foldLine: PtLine | null;
  /** Grainline in piece-local pt: from [0] to [1] is the nap direction. */
  grainline: PtLine | null;
  nap: Nap;
  notes: string;
  /** Set on a temporary replacement-piece copy (projects, AFT-03); id of the source piece. */
  recutOf?: string;

  /** Notches, darts and other markings that move with the geometry. */
  marks?: Mark[];
  /** Non-destructive alteration history; the original is in `base`. */
  alteration?: AlterationState;
  /** Warnings from alterations to related pieces, until dismissed. */
  reviewFlags?: ReviewFlag[];
  /**
   * Set for pieces produced by blending, grading or scaling (alterations).
   * Stored as `derived` by the alterations branch before the schema merge;
   * see storage.ts.
   */
  generated?: DerivedInfo;
  /** Markings in piece-local pt (MARK-01..06). See markings.ts. */
  markings?: Marking[];
  /** Ids of the markings ticked off in the checklist (MARK-03). */
  markingsDone?: string[];
  /** The piece was turned over for wrong-side marking (MARK-02). */
  wrongSide?: boolean;
  /** Optional data added by the niche modes (leather, quilting, foam, costume). */
  niche?: PieceNiche;

  /** Creation time, ms since epoch. */
  createdAt: number;

  /** Seam allowances (EDIT-01). Absent = the outline is the cut line. */
  seam?: SeamSpec;
  /** Link to the piece this one was derived from (EDIT-07/08, NICHE-05). */
  derived?: DerivedSpec;
  /** Internal lines: pocket placement, roll line, notches (piece-local). */
  designMarks?: DesignMark[];
}

export function newId(): string {
  const c = (globalThis as { crypto?: Crypto }).crypto;
  if (c && typeof c.randomUUID === "function") {
    return c.randomUUID();
  }
  return (
    Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10)
  );
}

export function newCutRequirement(
  partial: Partial<CutRequirement> = {},
): CutRequirement {
  const quantity = Math.max(1, Math.floor(partial.quantity ?? 1));
  return {
    id: partial.id ?? newId(),
    material: partial.material ?? Material.Shell,
    customMaterial: partial.customMaterial,
    quantity,
    mirrorRule: partial.mirrorRule ?? MirrorRule.Identical,
    cutAt: resizeCutAt(partial.cutAt ?? [], quantity),
  };
}

/**
 * Resize a per-copy cut array to a new quantity. Cut marks are kept (moved to
 * the front) so that reducing and restoring the quantity doesn't lose them,
 * as long as the new quantity is at least the number of cut copies.
 */
export function resizeCutAt(
  cutAt: (number | null)[],
  quantity: number,
): (number | null)[] {
  const cut = cutAt.filter((c): c is number => typeof c === "number");
  const result: (number | null)[] = cut.slice(0, quantity);
  while (result.length < quantity) result.push(null);
  return result;
}

/** Key used to group materials (custom materials are grouped by name). */
export function materialKey(
  cut: Pick<CutRequirement, "material" | "customMaterial">,
) {
  if (cut.material === Material.Custom) {
    return `custom:${(cut.customMaterial ?? "").trim().toLowerCase()}`;
  }
  return cut.material;
}

/** Whether copy `index` of a requirement is the mirrored copy of a pair. */
export function isMirroredCopy(cut: CutRequirement, index: number): boolean {
  return cut.mirrorRule === MirrorRule.Pair && index % 2 === 1;
}

export function cutCount(cut: CutRequirement): number {
  return cut.cutAt.filter((c) => c !== null).length;
}

export function pieceCutTotals(piece: Piece): { cut: number; total: number } {
  let cut = 0;
  let total = 0;
  for (const c of piece.cuts) {
    cut += cutCount(c);
    total += c.quantity;
  }
  return { cut, total };
}

export function isPieceFullyCut(piece: Piece): boolean {
  const { cut, total } = pieceCutTotals(piece);
  return total > 0 && cut >= total;
}
