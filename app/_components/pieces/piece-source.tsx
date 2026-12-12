"use client";

import { ReactNode } from "react";
import { useOptionalPieces } from "@/_hooks/use-pieces";
import { useOptionalLayout } from "@/_hooks/use-layout";

/**
 * Wraps the PDF/SVG viewer: gives the piece layer access to the rendered
 * pages (for clipping and auto-detect) and fades the full page out when
 * pieces exist, so moved pieces don't leave a duplicate behind.
 */
export default function PieceSource({ children }: { children: ReactNode }) {
  const pieces = useOptionalPieces();
  const layout = useOptionalLayout();
  let opacity = 1;
  if (pieces && pieces.pieces.length > 0) {
    const creating = pieces.tool === "polygon" || pieces.tool === "autodetect";
    const mode = creating ? "show" : pieces.settings.sourcePage;
    opacity = mode === "show" ? 1 : mode === "faint" ? 0.25 : 0;
    // Single-piece re-cut: only the copy is projected, never the full page.
    if (pieces.pieces.some((p) => p.recutOf)) opacity = 0;
  }
  // The fabric layout projection shows only the laid-out pieces.
  if (layout?.projecting) opacity = 0;
  return (
    <div ref={pieces?.sourceRef} className="relative" style={{ opacity }}>
      {children}
    </div>
  );
}
