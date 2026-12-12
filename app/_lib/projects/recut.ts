/**
 * Single-piece re-cut (AFT-03) and block-fuse re-cut (AFT-04): the fused
 * block is a true-scale rectangle on the table; check the piece fits.
 */
import {
  Affine,
  apply,
  applyAll,
  bounds,
  invert,
} from "@/_lib/pieces/geometry";
import { Piece, Pt, newId } from "@/_lib/pieces/model";
import { newCutRequirement } from "@/_lib/pieces/model";
import { pieceToTable } from "@/_lib/pieces/transform";

export const MM_PER_INCH = 25.4;

/** Table px (96/in) from millimetres. */
export function mmToPx(mm: number): number {
  return (mm / MM_PER_INCH) * 96;
}

/** A temporary copy of `piece` to cut again: one copy, flagged `recutOf`. */
export function makeRecutCopy(piece: Piece, name: string): Piece {
  const pairIndex = piece.cuts.find((c) => c.mirrorRule === "pair");
  const base = pairIndex ?? piece.cuts[0];
  return {
    ...piece,
    id: newId(),
    name,
    recutOf: piece.id,
    cuts: [
      newCutRequirement({
        material: base.material,
        customMaterial: base.customMaterial,
        quantity: 1,
        mirrorRule: base.mirrorRule,
      }),
    ],
    createdAt: Date.now(),
  };
}

export interface Block {
  /** Width x height in mm, table-aligned. */
  widthMm: number;
  heightMm: number;
  /** Centre on the table, table px. */
  center: Pt;
}

/** Corners of the block in layout px (what the pieces layer draws in). */
export function blockCornersLayout(block: Block, global: Affine): Pt[] {
  const w = mmToPx(block.widthMm) / 2;
  const h = mmToPx(block.heightMm) / 2;
  const { x, y } = block.center;
  const inv = invert(global);
  return [
    { x: x - w, y: y - h },
    { x: x + w, y: y - h },
    { x: x + w, y: y + h },
    { x: x - w, y: y + h },
  ].map((p) => apply(inv, p));
}

export interface FitResult {
  fits: boolean;
  /** How far the piece sticks out per side, mm (0 when inside). */
  overflowMm: { left: number; right: number; top: number; bottom: number };
}

export function fitInBlock(
  piece: Piece,
  global: Affine,
  patternScale: number,
  block: Block,
): FitResult {
  const m = pieceToTable(piece, global, patternScale);
  const b = bounds(applyAll(m, piece.outline));
  const w = mmToPx(block.widthMm) / 2;
  const h = mmToPx(block.heightMm) / 2;
  const px = (v: number) =>
    Math.max(0, Math.round((v / 96) * MM_PER_INCH * 10) / 10);
  const overflowMm = {
    left: px(block.center.x - w - b.x),
    right: px(b.x + b.width - (block.center.x + w)),
    top: px(block.center.y - h - b.y),
    bottom: px(b.y + b.height - (block.center.y + h)),
  };
  return {
    fits: Object.values(overflowMm).every((v) => v < 0.05),
    overflowMm,
  };
}
