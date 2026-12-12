"use client";

import { useEffect, useMemo, useState } from "react";
import { usePieces } from "@/_hooks/use-pieces";
import { useProject } from "@/_hooks/use-project";
import { pieceWarnings } from "@/_lib/projects/warnings";
import { visible } from "@/_components/theme/css-functions";
import WarningIcon from "@/_icons/warning-icon";
import { buttonClass, useProjectsT } from "./ui";

/**
 * LRN-02: specific, rare warnings about the selected piece (copy not
 * mirrored on a single layer, grain more than 2 degrees off, nap reversed).
 * They show only once the piece has been still for a moment, so nothing
 * flashes while it is being moved, and each can be dismissed per piece.
 */
export default function WarningBanner({
  menusHidden,
}: {
  menusHidden: boolean;
}) {
  const pieces = usePieces();
  const { warningSettings, dismissed, dismissWarning, recut } = useProject();
  const t = useProjectsT();
  const { selected, global, patternScale, settings, state } = pieces;

  const warnings = useMemo(
    () =>
      selected && warningSettings.enabled && !pieces.interactionDisabled
        ? pieceWarnings(
            selected,
            {
              global,
              patternScale,
              grainAxis: settings.grainAxis,
              layers: warningSettings.layers,
              activeMaterial: state.activeMaterial,
            },
            dismissed[selected.id] ?? [],
          )
        : [],
    [
      selected,
      global,
      patternScale,
      settings.grainAxis,
      warningSettings,
      state.activeMaterial,
      dismissed,
      pieces.interactionDisabled,
    ],
  );

  // Show only after the warnings have been stable for a moment.
  const key = JSON.stringify(warnings);
  const [shownKey, setShownKey] = useState("[]");
  useEffect(() => {
    const id = setTimeout(() => setShownKey(key), 1200);
    return () => clearTimeout(id);
  }, [key]);
  if (shownKey !== key || warnings.length === 0 || menusHidden) return null;
  void recut;

  return (
    <div
      role="alert"
      className={`absolute bottom-24 left-1/2 -translate-x-1/2 z-20 max-w-[92vw] w-96 flex flex-col gap-1 pointer-events-auto ${visible(true)}`}
    >
      {warnings.map((w) => (
        <div
          key={w.code}
          className="flex items-start gap-2 p-2 rounded-lg bg-yellow-50 text-yellow-950 border border-yellow-500 text-sm shadow"
        >
          <span className="pt-0.5">
            <WarningIcon ariaLabel="" />
          </span>
          <span className="grow">
            {t(`warning.${w.code}`, w.params)}
            <br />
            <button
              className={`${buttonClass} mt-1 !text-xs`}
              onClick={() => dismissWarning(w.pieceId, w.code)}
            >
              {t("warning.dismiss")}
            </button>
          </span>
        </div>
      ))}
    </div>
  );
}
