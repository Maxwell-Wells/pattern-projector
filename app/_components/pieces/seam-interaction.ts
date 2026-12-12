"use client";

/**
 * Pointer handling for the seam tools (pick edges, toggle corners, place a
 * dart, draw a roll line, place a pocket) and for dragging truing handles.
 * Called from PiecesInteraction before the piece tools; returns true when
 * it took the event.
 */
import { useRef } from "react";
import { usePieces } from "@/_hooks/use-pieces";
import { useOptionalSeams } from "@/_hooks/use-seams";
import {
  Affine,
  apply,
  applyAll,
  distToSegment,
  invert,
} from "@/_lib/pieces/geometry";
import {
  Pt,
  newId,
  pieceMatrix,
  setVertexOffset,
  toggleCorner,
} from "@/_lib/pieces";
import { useTruingView } from "./seam-overlay";

const PICK_PX = 14; // client px

export function useSeamPointer() {
  const pieces = usePieces();
  const seams = useOptionalSeams();
  const view = useTruingView();
  const drag = useRef<{
    pieceId: string;
    vertex: number;
    matrix: Affine;
  } | null>(null);

  /** `perClient`: layout px per client px at the pointer. */
  function down(p: Pt, perClient: number, shift: boolean): boolean {
    if (!seams) return false;
    const tol = PICK_PX * perClient;
    const sel = pieces.selected;

    if (seams.tool === "none") {
      if (!view) return false;
      let best: (typeof view.handles)[number] | null = null;
      let bd = tol;
      for (const h of view.handles) {
        const d = Math.hypot(h.at.x - p.x, h.at.y - p.y);
        if (d < bd) {
          bd = d;
          best = h;
        }
      }
      if (!best) return false;
      drag.current = {
        pieceId: best.pieceId,
        vertex: best.vertex,
        matrix:
          best.pieceId === seams.truing?.aId ? view.aMatrix : view.bMatrix,
      };
      return true;
    }

    if (!sel) {
      pieces.setMessage("selectFirst");
      return true;
    }
    const m = pieceMatrix(sel, pieces.patternScale);
    const toLocal = (q: Pt) => apply(invert(m), q);
    const g = seams.geometry.get(sel.id);

    switch (seams.tool) {
      case "edges": {
        if (!g) return true;
        let best = -1;
        let bd = tol;
        g.seamEdges.forEach((e, i) => {
          const pts = applyAll(m, e);
          for (let k = 0; k + 1 < pts.length; k++) {
            const d = distToSegment(p, pts[k], pts[k + 1]);
            if (d < bd) {
              bd = d;
              best = i;
            }
          }
        });
        if (best < 0) return true;
        const cur = seams.selectedEdges;
        if (shift) {
          seams.setSelectedEdges(
            cur.includes(best) ? cur.filter((x) => x !== best) : [...cur, best],
          );
        } else {
          seams.setSelectedEdges(
            cur.length === 1 && cur[0] === best ? [] : [best],
          );
        }
        return true;
      }
      case "corners": {
        const working = g ? g.working : sel.outline;
        let best = -1;
        let bd = tol;
        applyAll(m, working).forEach((q, i) => {
          const d = Math.hypot(q.x - p.x, q.y - p.y);
          if (d < bd) {
            bd = d;
            best = i;
          }
        });
        if (best < 0) return true;
        seams.updateSeam(sel.id, (s, piece) =>
          toggleCorner(s, piece.outline, best),
        );
        seams.setSelectedEdges([]);
        return true;
      }
      case "dart": {
        const next = [...seams.draft, p];
        if (next.length < 3) {
          seams.setDraft(next);
          return true;
        }
        const [legA, apex, legB] = next.map(toLocal);
        seams.updateSeam(sel.id, (s) => ({
          ...s,
          darts: [
            ...s.darts,
            { id: newId(), legA, apex, legB, pressToward: "A" },
          ],
        }));
        seams.setTool("none");
        return true;
      }
      case "roll": {
        const next = [...seams.draft, p];
        if (next.length < 2) {
          seams.setDraft(next);
          return true;
        }
        const pts = next.map(toLocal);
        pieces.updatePiece(sel.id, (piece) => ({
          ...piece,
          designMarks: [
            ...(piece.designMarks ?? []).filter((x) => x.kind !== "roll"),
            {
              id: newId(),
              kind: "roll",
              pts,
              closed: false,
              label: "roll",
              padStitch: false,
              spacing: 72 / 2.54,
            },
          ],
        }));
        seams.setTool("none");
        return true;
      }
      case "place": {
        seams.setTool("none");
        seams.setDraft([p]);
        return true;
      }
    }
    return false;
  }

  function move(p: Pt): boolean {
    const d = drag.current;
    if (!d || !seams) return false;
    const piece = pieces.pieces.find((x) => x.id === d.pieceId);
    if (!piece) return true;
    const local = apply(invert(d.matrix), p);
    const o = piece.outline[d.vertex];
    if (!o) return true;
    seams.updateSeam(d.pieceId, (s, pc) =>
      setVertexOffset(s, pc.outline, d.vertex, {
        x: local.x - o.x,
        y: local.y - o.y,
      }),
    );
    return true;
  }

  function up(): boolean {
    if (!drag.current) return false;
    drag.current = null;
    return true;
  }

  return { down, move, up, active: !!seams && seams.tool !== "none" };
}
