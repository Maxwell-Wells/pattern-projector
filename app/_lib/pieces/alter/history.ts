/**
 * Non-destructive alteration history of a piece (D#8). The original geometry
 * is kept in `alteration.base`; `ops[0..cursor)` are applied on top of it and
 * the piece's own outline/marks/grainline always hold the current result, so
 * every other feature keeps working on altered pieces.
 */
import { Piece } from "../model";
import { newId } from "../model";
import { Result, fail } from "./chord";
import { applyOp, replay, sameOutline } from "./ops";
import { AlterOp, AlterationState, Snapshot } from "./types";

export function snapshotOf(piece: Piece): Snapshot {
  return {
    outline: piece.outline,
    holes: piece.holes ?? [],
    grainline: piece.grainline,
    foldLine: piece.foldLine,
    marks: piece.marks ?? [],
  };
}

export function withSnapshot(piece: Piece, s: Snapshot): Piece {
  return {
    ...piece,
    outline: s.outline,
    holes: s.holes,
    grainline: s.grainline,
    foldLine: s.foldLine,
    marks: s.marks,
  };
}

export function newOpId(): string {
  return newId();
}

/** Apply an operation and record it. Redo history beyond the cursor is dropped. */
export function commitOp(
  piece: Piece,
  op: AlterOp,
): Result<{ piece: Piece; notes: string[] }> {
  const r = applyOp(snapshotOf(piece), op);
  if (!r.ok) return fail(r.error);
  const prev: AlterationState = piece.alteration ?? {
    base: snapshotOf(piece),
    ops: [],
    cursor: 0,
    links: [],
  };
  const ops = [...prev.ops.slice(0, prev.cursor), op];
  const next = withSnapshot(piece, r.snap);
  return {
    ok: true,
    piece: {
      ...next,
      alteration: { ...prev, ops, cursor: ops.length },
    },
    notes: r.notes,
  };
}

export function canUndo(piece: Piece): boolean {
  return !!piece.alteration && piece.alteration.cursor > 0;
}

export function canRedo(piece: Piece): boolean {
  const a = piece.alteration;
  return !!a && a.cursor < a.ops.length;
}

/** Move the cursor and rebuild the piece from the original. */
export function setCursor(piece: Piece, cursor: number): Piece {
  const a = piece.alteration;
  if (!a) return piece;
  const c = Math.max(0, Math.min(a.ops.length, cursor));
  const { snap, applied } = replay(a.base, a.ops, c);
  return {
    ...withSnapshot(piece, snap),
    alteration: { ...a, cursor: applied },
  };
}

export function undo(piece: Piece): Piece {
  return piece.alteration
    ? setCursor(piece, piece.alteration.cursor - 1)
    : piece;
}

export function redo(piece: Piece): Piece {
  return piece.alteration
    ? setCursor(piece, piece.alteration.cursor + 1)
    : piece;
}

/** Back to the original, keeping the history so it can be re-applied. */
export function revertToOriginal(piece: Piece): Piece {
  return setCursor(piece, 0);
}

/** Forget the history and keep the current result as the new starting point. */
export function acceptAsOriginal(piece: Piece): Piece {
  if (!piece.alteration) return piece;
  const { alteration: _a, ...rest } = piece;
  void _a;
  return rest as Piece;
}

/** Does the current outline differ from the original (so raster pixels no longer match)? */
export function isGeometryAltered(piece: Piece): boolean {
  const a = piece.alteration;
  if (!a || a.cursor === 0) return false;
  return !sameOutline(a.base.outline, piece.outline);
}

/** The original outline, for before/after overlays. */
export function originalOutline(piece: Piece) {
  return piece.alteration ? piece.alteration.base.outline : piece.outline;
}

/** Set which pieces get flagged whenever this piece is altered. */
export function setLinks(piece: Piece, links: string[]): Piece {
  const prev: AlterationState = piece.alteration ?? {
    base: snapshotOf(piece),
    ops: [],
    cursor: 0,
    links: [],
  };
  return { ...piece, alteration: { ...prev, links } };
}

/** Wizard-tagged operations that are currently applied (for recipes). */
export function appliedTaggedOps(piece: Piece): AlterOp[] {
  const a = piece.alteration;
  if (!a) return [];
  const out: AlterOp[] = [];
  for (const op of a.ops.slice(0, a.cursor)) {
    if (op.tag) out.push(op);
  }
  return out;
}
