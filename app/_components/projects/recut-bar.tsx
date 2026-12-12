"use client";

import { usePieces } from "@/_hooks/use-pieces";
import { useProject } from "@/_hooks/use-project";
import { fitInBlock } from "@/_lib/projects/recut";
import { buttonClass, primaryButtonClass, useProjectsT } from "./ui";

/** Bar shown while a single-piece re-cut (AFT-03/04) is active. */
export default function RecutBar() {
  const t = useProjectsT();
  const { recut, finishRecut } = useProject();
  const pieces = usePieces();
  const copy = pieces.pieces.find((p) => p.id === recut.copyId);
  if (!recut.copyId || !copy) return null;
  const fit = recut.block
    ? fitInBlock(copy, pieces.global, pieces.patternScale, recut.block)
    : null;
  const over = fit ? Math.max(...Object.values(fit.overflowMm)) : 0;
  return (
    <div className="absolute top-20 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-1 p-2 rounded-lg bg-white/90 dark:bg-black/80 border border-purple-600 text-sm pointer-events-auto max-w-[92vw]">
      <strong>{t("recut.active", { name: copy.name })}</strong>
      {recut.block && (
        <span className={fit?.fits ? "text-green-800" : "text-red-700"}>
          {fit?.fits
            ? t("recut.fits", {
                w: recut.block.widthMm,
                h: recut.block.heightMm,
              })
            : t("recut.tooBig", { mm: over })}
        </span>
      )}
      <span className="text-xs">{t("recut.hint")}</span>
      <span className="flex gap-2">
        <button
          className={primaryButtonClass}
          onClick={() => finishRecut(true)}
        >
          {t("recut.done")}
        </button>
        <button className={buttonClass} onClick={() => finishRecut(false)}>
          {t("recut.cancel")}
        </button>
      </span>
    </div>
  );
}
