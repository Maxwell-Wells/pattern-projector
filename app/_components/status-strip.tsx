import { useTranslations } from "next-intl";
import { CSSProperties } from "react";

import { fillColor, strokeColor, Theme } from "@/_lib/display-settings";
import { StatusStripSettings, statusFontPx } from "@/_lib/table-controls";
import { LineStatus } from "@/_components/canvases/measure-canvas";
import { CM } from "@/_lib/unit";
import LockIcon from "@/_icons/lock-icon";
import LockOpenIcon from "@/_icons/lock-open-icon";

/**
 * A large, distance-readable status strip along one edge of the projection
 * (CTRL-06). Drawn in screen space, outside the pattern transform, and never
 * intercepts pointer input.
 */
export default function StatusStrip({
  settings,
  theme,
  screenPxPerMm,
  locked,
  lineStatus,
  patternScale,
  calibrationWidth,
  calibrationHeight,
  unitOfMeasure,
  lastAction,
}: {
  settings: StatusStripSettings;
  theme: Theme;
  screenPxPerMm: number;
  locked: boolean;
  lineStatus: LineStatus;
  patternScale: number;
  calibrationWidth: number;
  calibrationHeight: number;
  unitOfMeasure: string;
  lastAction: string | null;
}) {
  const t = useTranslations("TableControls");
  const fontPx = statusFontPx(settings.capHeightMm, screenPxPerMm);
  const color = strokeColor(theme);
  const vertical = settings.edge === "left" || settings.edge === "right";

  const position: CSSProperties = {
    top: { top: 0, left: 0, right: 0 },
    bottom: { bottom: 0, left: 0, right: 0 },
    left: { top: 0, bottom: 0, left: 0 },
    right: { top: 0, bottom: 0, right: 0 },
  }[settings.edge];

  const style: CSSProperties = {
    ...position,
    position: "fixed",
    color,
    background: fillColor(theme),
    borderColor: color,
    fontSize: `${fontPx}px`,
    lineHeight: 1.15,
    padding: `${fontPx * 0.15}px ${fontPx * 0.4}px`,
    gap: `${fontPx * 0.8}px`,
    // Read bottom-to-top on the left edge and top-to-bottom on the right.
    writingMode: vertical ? "vertical-rl" : undefined,
    transform: settings.edge === "left" ? "rotate(180deg)" : undefined,
  };
  const border = {
    top: "border-b-4",
    bottom: "border-t-4",
    left: "border-l-4",
    right: "border-l-4",
  }[settings.edge];

  const unit = unitOfMeasure === CM ? "cm" : "in";
  const iconSize = `${fontPx * 0.9}px`;
  const lineText =
    lineStatus.total === 0
      ? t("status.noLines")
      : t("status.line", {
          current: lineStatus.selected >= 0 ? lineStatus.selected + 1 : "–",
          total: lineStatus.total,
        });

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="status-strip"
      className={`flex items-center whitespace-nowrap overflow-hidden font-bold pointer-events-none select-none ${border}`}
      style={style}
    >
      <span className="flex items-center" style={{ gap: `${fontPx * 0.2}px` }}>
        <span
          className="inline-flex [&>svg]:w-full [&>svg]:h-full"
          style={{
            width: iconSize,
            height: iconSize,
            // Vertical writing rotates glyphs but not inline SVGs.
            transform: vertical ? "rotate(90deg)" : undefined,
          }}
        >
          {locked ? <LockIcon ariaLabel="" /> : <LockOpenIcon ariaLabel="" />}
        </span>
        {locked ? t("status.locked") : t("status.unlocked")}
      </span>
      <span>
        {lineText}
        {lineStatus.cut > 0 &&
          ` (${t("status.cut", { count: lineStatus.cut })})`}
      </span>
      {Math.abs(patternScale - 1) > 1e-9 && (
        <span>{t("status.scale", { scale: patternScale })}</span>
      )}
      <span>
        {t("status.calibration", {
          width: calibrationWidth,
          height: calibrationHeight,
          unit,
        })}
      </span>
      {lastAction && <span className="font-normal">{lastAction}</span>}
    </div>
  );
}
