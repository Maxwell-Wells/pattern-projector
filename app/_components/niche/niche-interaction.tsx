"use client";

/**
 * Pointer and key handling for the niche tracing tools (hide outline,
 * quality zones, flaws, direction arrows). Used by PiecesInteraction, which
 * calls the returned handler first; it only takes the event while one of
 * these tools is active, so everything else keeps working unchanged. Taps
 * are converted to table px.
 */
import { useDrawingClaim } from "@/_hooks/use-drawing-claim";
import { useCallback, useEffect } from "react";
import Matrix, { inverse } from "ml-matrix";
import { transformPoint } from "@/_lib/geometry";
import { usePieces } from "@/_hooks/use-pieces";
import { useOptionalNiche } from "@/_hooks/use-niche";
import { isEditableTarget } from "@/_hooks/use-key-down";

const CLOSE_RADIUS = 16; // client px

/** Returns a pointer-down handler that returns true when it took the event. */
export function useNicheCapture(
  calibrationTransform: Matrix,
): (e: React.PointerEvent) => boolean {
  const { interactionDisabled } = usePieces();
  const niche = useOptionalNiche();
  const tool = niche?.tool ?? "none";
  const active = tool !== "none" && !interactionDisabled;
  useDrawingClaim(active);

  const onPointerDown = useCallback(
    (e: React.PointerEvent): boolean => {
      if (!niche || !active || e.button > 0) return false;
      e.stopPropagation();
      e.preventDefault();
      const client = { x: e.clientX, y: e.clientY };
      if (
        (niche.tool === "hide" || niche.tool === "zone") &&
        niche.draft.length >= 3
      ) {
        const first = transformPoint(niche.draft[0], calibrationTransform);
        if (Math.hypot(first.x - client.x, first.y - client.y) < CLOSE_RADIUS) {
          niche.closeDraft();
          return true;
        }
      }
      niche.tap(transformPoint(client, inverse(calibrationTransform)));
      return true;
    },
    [niche, active, calibrationTransform],
  );

  const closeDraft = niche?.closeDraft;
  const setDraft = niche?.setDraft;
  const setTool = niche?.setTool;
  useEffect(() => {
    if (!active || !closeDraft || !setDraft || !setTool) return;
    function onKey(e: KeyboardEvent) {
      if (isEditableTarget(e.target)) return;
      if (e.key === "Enter") {
        e.preventDefault();
        closeDraft!();
      } else if (e.key === "Backspace") {
        e.preventDefault();
        setDraft!((d) => d.slice(0, -1));
      } else if (e.key === "Escape") {
        setTool!("none");
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [active, closeDraft, setDraft, setTool]);

  return onPointerDown;
}
