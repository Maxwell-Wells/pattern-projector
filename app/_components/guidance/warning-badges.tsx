"use client";

import { ReactNode, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import {
  useTransformContext,
  useTransformerContext,
} from "@/_hooks/use-transform-context";
import {
  Warning,
  WarningId,
  evaluateWarnings,
  isMirrored,
  visibleWarnings,
} from "@/_lib/guidance";
import { Line } from "@/_lib/interfaces/line";
import { Point } from "@/_lib/point";
import WarningIcon from "@/_icons/warning-icon";
import CloseIcon from "@/_icons/close-icon";

/**
 * Small, dismissible badges for classic mistakes (LRN-02). They sit at the
 * bottom left, never over the middle of the projection.
 */
export default function WarningBadges({
  isCalibrating,
  hasFile,
  calibrationVerified,
  patternScale,
  lineThickness,
  selectedMatLine,
  svgDpiAssumed,
  svgDpi,
  silenced,
  silence,
  gridCenter,
  resetScale,
  markCalibrationVerified,
  openScaleMenu,
  children,
}: {
  isCalibrating: boolean;
  hasFile: boolean;
  calibrationVerified: boolean;
  patternScale: number;
  lineThickness: number;
  /** Selected line tool line in mat space. */
  selectedMatLine: Line | null;
  svgDpiAssumed: boolean;
  svgDpi: number | null;
  silenced: readonly WarningId[];
  silence: (id: WarningId) => void;
  gridCenter: Point;
  resetScale: () => void;
  markCalibrationVerified: () => void;
  openScaleMenu: () => void;
  /** Other bottom-left notices (the restore notice), stacked above. */
  children?: ReactNode;
}) {
  const t = useTranslations("Warnings");
  const transform = useTransformContext();
  const transformer = useTransformerContext();
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [expanded, setExpanded] = useState<string | null>(null);

  const mirrored = isMirrored(transform);
  const warnings = useMemo(
    () =>
      visibleWarnings(
        evaluateWarnings({
          isCalibrating,
          hasFile,
          calibrationVerified,
          patternScale,
          mirrored,
          lineThickness,
          selectedLine: selectedMatLine,
          svgDpiAssumed,
          svgDpi,
        }),
        silenced,
        dismissed,
      ),
    [
      isCalibrating,
      hasFile,
      calibrationVerified,
      patternScale,
      mirrored,
      lineThickness,
      selectedMatLine,
      svgDpiAssumed,
      svgDpi,
      silenced,
      dismissed,
    ],
  );

  function action(w: Warning): (() => void) | null {
    switch (w.id) {
      case "calibrationUnverified":
        return markCalibrationVerified;
      case "scaleNotOne":
        return resetScale;
      case "mirrored":
        return () => transformer.flipHorizontal(gridCenter);
      case "grainlineOff":
        return selectedMatLine
          ? () =>
              transformer.align(selectedMatLine, [
                gridCenter,
                { x: gridCenter.x + 1, y: gridCenter.y },
              ])
          : null;
      case "svgAssumedDpi":
        return openScaleMenu;
      default:
        return null;
    }
  }

  if (warnings.length === 0 && !children) return null;

  return (
    <section
      role="region"
      aria-label={t("region")}
      className="pointer-events-none absolute left-2 bottom-2 z-[60] flex flex-col gap-2 w-72 max-w-[80vw]"
    >
      {children}
      {warnings.map((w) => {
        const act = action(w);
        const open = expanded === w.instanceKey;
        return (
          <div
            key={w.instanceKey}
            role="status"
            data-testid={`warning-${w.id}`}
            className="pointer-events-auto rounded border-2 border-amber-500 bg-white dark:bg-black text-black dark:text-white text-sm p-2 shadow"
          >
            <div className="flex items-start gap-2">
              <span className="w-5 h-5 shrink-0 text-amber-600">
                <WarningIcon ariaLabel="" />
              </span>
              <span className="flex-1 font-semibold">
                {t(`${w.id}.title`, w.values as any)}
              </span>
              <button
                type="button"
                aria-label={t("dismiss")}
                title={t("dismiss")}
                className="w-5 h-5 shrink-0"
                onClick={() => setDismissed((d) => [...d, w.instanceKey])}
              >
                <CloseIcon ariaLabel={t("dismiss")} />
              </button>
            </div>
            {open && (
              <p className="mt-1 text-xs">
                {t(`${w.id}.why`, w.values as any)}
              </p>
            )}
            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs">
              <button
                type="button"
                className="underline"
                onClick={() => setExpanded(open ? null : w.instanceKey)}
              >
                {open ? t("hideWhy") : t("why")}
              </button>
              {act && (
                <button type="button" className="underline" onClick={act}>
                  {t(`${w.id}.action` as any)}
                </button>
              )}
              <button
                type="button"
                className="underline"
                onClick={() => silence(w.id)}
              >
                {t("silence")}
              </button>
            </div>
          </div>
        );
      })}
    </section>
  );
}
