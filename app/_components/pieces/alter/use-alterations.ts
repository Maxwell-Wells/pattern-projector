"use client";

/** Actions shared by the alteration panels: commit, undo/redo, seam pairs, flags. */
import { useCallback } from "react";
import { usePieces } from "@/_hooks/use-pieces";
import { useLocalState } from "@/_hooks/use-local-state";
import { CM } from "@/_lib/unit";
import {
  AlterOp,
  Piece,
  SeamImpact,
  SeamPair,
  acceptAsOriginal,
  addFlag,
  commitOp,
  dismissFlag,
  parsePairs,
  redo,
  revertToOriginal,
  reviewFlagsFor,
  seamImpacts,
  seamPairsKey,
  serializePairs,
  setLinks,
  statusOk,
  undo,
} from "@/_lib/pieces";

export interface CommitSummary {
  opLabel: string;
  notes: string[];
  impacts: SeamImpact[];
  flagged: { id: string; name: string }[];
}

export function useAlterations() {
  const pieces = usePieces();
  const unit: "cm" | "in" = pieces.unitOfMeasure === CM ? "cm" : "in";
  const [pairs, setPairs] = useLocalState<SeamPair[]>(
    seamPairsKey(pieces.fileName),
    parsePairs,
    serializePairs,
  );

  /** Tell related pieces what happened (D#11). */
  const propagate = useCallback(
    (before: Piece, after: Piece, label: string): CommitSummary["flagged"] => {
      const all = pieces.pieces;
      const impacts = seamImpacts(all, pairs, before, after);
      const flags = reviewFlagsFor(
        impacts,
        after.alteration?.links ?? before.alteration?.links ?? [],
        all,
        after,
        label,
        Date.now(),
      );
      const flagged: CommitSummary["flagged"] = [];
      for (const f of flags) {
        pieces.updatePiece(f.pieceId, (p) => addFlag(p, f.flag));
        const target = all.find((p) => p.id === f.pieceId);
        flagged.push({ id: f.pieceId, name: target?.name ?? "" });
      }
      // Seams that fit again no longer need a warning.
      for (const i of impacts) {
        if (statusOk(i.after.status)) {
          pieces.updatePiece(i.other.id, (p) => ({
            ...p,
            reviewFlags: (p.reviewFlags ?? []).filter(
              (x) =>
                !(
                  x.fromPieceId === after.id &&
                  x.kind === "seam" &&
                  x.data.pair === i.pair.name
                ),
            ),
          }));
        }
      }
      return flagged;
    },
    [pieces, pairs],
  );

  const commit = useCallback(
    (
      piece: Piece,
      op: AlterOp,
    ): { ok: true; summary: CommitSummary } | { ok: false; error: string } => {
      const r = commitOp(piece, op);
      if (!r.ok) return r;
      pieces.updatePiece(piece.id, () => r.piece);
      const impacts = seamImpacts(pieces.pieces, pairs, piece, r.piece);
      const flagged = propagate(piece, r.piece, op.label);
      return {
        ok: true,
        summary: { opLabel: op.label, notes: r.notes, impacts, flagged },
      };
    },
    [pieces, pairs, propagate],
  );

  const apply = useCallback(
    (piece: Piece, f: (p: Piece) => Piece) => {
      const next = f(piece);
      pieces.updatePiece(piece.id, () => next);
      propagate(piece, next, "undo");
    },
    [pieces, propagate],
  );

  return {
    pieces,
    unit,
    pairs,
    setPairs,
    commit,
    undo: (p: Piece) => apply(p, undo),
    redo: (p: Piece) => apply(p, redo),
    revert: (p: Piece) => apply(p, revertToOriginal),
    accept: (p: Piece) => pieces.updatePiece(p.id, acceptAsOriginal),
    setLinks: (p: Piece, links: string[]) =>
      pieces.updatePiece(p.id, (x) => setLinks(x, links)),
    dismiss: (p: Piece, flagId: string) =>
      pieces.updatePiece(p.id, (x) => dismissFlag(x, flagId)),
  };
}
