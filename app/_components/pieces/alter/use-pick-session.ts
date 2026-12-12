"use client";

import { useCallback, useEffect, useMemo } from "react";
import { alterUi, useAlterUi } from "@/_hooks/use-alter-ui";
import { usePieces } from "@/_hooks/use-pieces";
import { Piece, Pt, snapToOutline } from "@/_lib/pieces";

export type PickKind = "point" | "edgePoint";

/**
 * Collect points on the selected piece by clicking on the projection. Edge
 * points snap to the outline. The picks live in the shared alter-ui store so
 * the projection can draw them.
 */
export function usePickSession(piece: Piece | null, kinds: PickKind[]) {
  const { tool, setTool } = usePieces();
  const ui = useAlterUi();
  const mine = !!piece && ui.pieceId === piece.id && ui.wanted === kinds.length;
  const picks: Pt[] = mine ? ui.picks : [];
  const complete = mine && picks.length === kinds.length && kinds.length > 0;
  const active = mine && tool === "pick" && picks.length < kinds.length;
  const kindKey = kinds.join(",");

  const start = useCallback(() => {
    if (!piece) return;
    const outline = piece.outline;
    alterUi.startPicking(piece.id, kinds.length, (p, i) =>
      kinds[i] === "edgePoint" ? snapToOutline(outline, p) : p,
    );
    setTool("pick");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [piece, kindKey, setTool]);

  const cancel = useCallback(() => {
    alterUi.reset();
    setTool("select");
  }, [setTool]);

  useEffect(() => {
    if (tool === "pick" && ui.wanted > 0 && ui.picks.length >= ui.wanted) {
      setTool("select");
    }
  }, [tool, ui.wanted, ui.picks.length, setTool]);

  // Leave nothing behind when the form goes away or another piece is chosen.
  useEffect(() => {
    return () => {
      if (alterUi.get().pieceId) {
        alterUi.reset();
      }
    };
  }, []);
  useEffect(() => {
    if (piece && ui.pieceId && ui.pieceId !== piece.id) alterUi.reset();
  }, [piece, ui.pieceId]);

  return useMemo(
    () => ({
      picks,
      complete,
      active,
      start,
      cancel,
      undoPick: () => alterUi.undoPick(),
      /** Re-arm picking after a result, keeping nothing. */
      restart: () => {
        alterUi.clearPicks();
        start();
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [picks.length, complete, active, start, cancel, ui.pieceId],
  );
}
