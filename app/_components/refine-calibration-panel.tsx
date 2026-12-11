import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/_components/buttons/button";
import { IconButton } from "@/_components/buttons/icon-button";
import ExpandMoreIcon from "@/_icons/expand-more-icon";
import ExpandLessIcon from "@/_icons/expand-less-icon";
import WarningIcon from "@/_icons/warning-icon";
import {
  FLAG_THRESHOLD_MM,
  ResidualReport,
  ResidualStats,
  formatError,
} from "@/_lib/warp";

/**
 * Calibration-screen panel for the refined (multi-point) calibration: how to
 * place the points, and the residual-error report comparing the 4-corner
 * model with the refined one.
 */
export default function RefineCalibrationPanel({
  gridSize,
  report,
  unitOfMeasure,
  selected,
  valid,
  unsupported,
  onPrevious,
  onNext,
  onResetPoints,
}: {
  gridSize: number;
  report: ResidualReport | null;
  unitOfMeasure: string;
  selected: number;
  valid: boolean;
  unsupported: boolean;
  onPrevious: () => void;
  onNext: () => void;
  onResetPoints: () => void;
}) {
  const t = useTranslations("RefineCalibration");
  const [expanded, setExpanded] = useState(true);
  const fmt = (mm: number) => formatError(mm, unitOfMeasure);

  function where(stats: ResidualStats) {
    if (!report || stats.maxIndex < 0) return "";
    const p = report.points[stats.maxIndex];
    return t("at", { row: p.row + 1, column: p.column + 1 });
  }

  const selectedPoint = report?.points[selected];

  return (
    <div className="absolute bottom-4 left-4 z-50 w-96 max-w-[calc(100vw-2rem)] rounded border-2 border-purple-600 bg-white dark:bg-black dark:text-white p-3 text-sm shadow">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-bold">
          {t("title", { size: `${gridSize}×${gridSize}` })}
        </h2>
        <IconButton className="!p-1" onClick={() => setExpanded(!expanded)}>
          {expanded ? (
            <ExpandMoreIcon ariaLabel={t("collapse")} />
          ) : (
            <ExpandLessIcon ariaLabel={t("expand")} />
          )}
        </IconButton>
      </div>
      {!valid && (
        <p className="mt-2 flex items-start gap-2 text-red-600">
          <WarningIcon ariaLabel={t("invalid")} />
          {t("invalid")}
        </p>
      )}
      {unsupported && (
        <p className="mt-2 flex items-start gap-2 text-red-600">
          <WarningIcon ariaLabel={t("unsupported")} />
          {t("unsupported")}
        </p>
      )}
      {expanded && (
        <>
          <p className="mt-2">{t("instructions")}</p>
          <p className="mt-1 text-gray-600 dark:text-gray-300">{t("keys")}</p>
          {report && (
            <table className="mt-3 w-full text-left">
              <thead>
                <tr>
                  <th className="font-normal text-gray-600 dark:text-gray-300"></th>
                  <th>{t("max")}</th>
                  <th>{t("rms")}</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>{t("fourPoint")}</td>
                  <td title={where(report.fourPoint)}>
                    {fmt(report.fourPoint.maxMm)}
                  </td>
                  <td>{fmt(report.fourPoint.rmsMm)}</td>
                </tr>
                <tr className="font-bold">
                  <td title={t("refinedHelp")}>{t("refined")}</td>
                  <td title={where(report.refined)}>
                    {fmt(report.refined.maxMm)}
                  </td>
                  <td>{fmt(report.refined.rmsMm)}</td>
                </tr>
              </tbody>
            </table>
          )}
          {report && report.fourPoint.maxIndex >= 0 && (
            <p className="mt-1 text-gray-600 dark:text-gray-300">
              {t("fourPointWorst", {
                error: fmt(report.fourPoint.maxMm),
                where: where(report.fourPoint),
              })}
            </p>
          )}
          <p className="mt-1 text-gray-600 dark:text-gray-300">
            {t("refinedHelp")}
          </p>
          {report && (
            <p
              className={`mt-2 ${report.flaggedCount ? "text-red-600 font-bold" : "text-green-700 dark:text-green-400"}`}
            >
              {report.flaggedCount
                ? t("flagged", {
                    count: report.flaggedCount,
                    threshold: fmt(FLAG_THRESHOLD_MM),
                  })
                : t("allGood", { threshold: fmt(FLAG_THRESHOLD_MM) })}
            </p>
          )}
          {selectedPoint && (
            <p className="mt-2">
              {t("selected", {
                row: selectedPoint.row + 1,
                column: selectedPoint.column + 1,
                fourPoint: fmt(selectedPoint.fourPointMm),
                refined:
                  selectedPoint.refinedMm === null
                    ? "–"
                    : fmt(selectedPoint.refinedMm),
              })}
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <Button onClick={onPrevious}>{t("previous")}</Button>
            <Button onClick={onNext}>{t("next")}</Button>
            <Button onClick={onResetPoints}>{t("resetPoints")}</Button>
          </div>
        </>
      )}
    </div>
  );
}
