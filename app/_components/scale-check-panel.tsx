import { useTranslations } from "next-intl";
import {
  correctionFactor,
  formatLength,
  formatPercent,
  isTrueScale,
  LengthUnit,
  ScaleCheckResult,
} from "@/_lib/scale-check";
import { Button } from "@/_components/buttons/button";
import { ButtonStyle } from "@/_components/theme/styles";

export type ScaleCheckStatus = "idle" | "checking" | "done";

/**
 * IMP-05: result of the scale check on import, the manual fallback, and an
 * explicit correction the user may apply (never applied automatically).
 */
export default function ScaleCheckPanel({
  result,
  status,
  patternScale,
  onApplyCorrection,
  manualValue,
  setManualValue,
  manualUnit,
  setManualUnit,
  manualActive,
  cornersClicked,
  onStartManual,
  onCancelManual,
}: {
  result: ScaleCheckResult | null;
  status: ScaleCheckStatus;
  patternScale: string;
  onApplyCorrection: (factor: number) => void;
  manualValue: string;
  setManualValue: (v: string) => void;
  manualUnit: LengthUnit;
  setManualUnit: (u: LengthUnit) => void;
  manualActive: boolean;
  cornersClicked: number;
  onStartManual: () => void;
  onCancelManual: () => void;
}) {
  const t = useTranslations("ScaleCheck");

  const trueScale = result ? isTrueScale(result.error) : false;
  const factor = result ? correctionFactor(result) : 1;
  const applied = Math.abs(Number(patternScale) - factor) < 0.0005;
  const measuredMm = result
    ? (result.measuredWidthMm + result.measuredHeightMm) / 2
    : 0;

  return (
    <section
      className="w-full flex flex-col gap-1 border-t border-gray-200 dark:border-gray-700 pt-2 text-sm"
      aria-live="polite"
    >
      <h2 className="font-medium">{t("title")}</h2>
      {status === "checking" && <p className="text-xs">{t("checking")}</p>}
      {status === "done" && !result && (
        <p className="text-xs">{t("notFound")}</p>
      )}
      {result && (
        <div
          className={`rounded p-2 text-xs flex flex-col gap-1 border-2 ${trueScale ? "border-green-600" : "border-red-600 bg-red-50 dark:bg-red-950"}`}
        >
          <p className="font-medium text-sm">
            {t("result", {
              measured: formatLength(measuredMm, result.nominal.unit),
            })}{" "}
            {trueScale
              ? t("trueScale")
              : t("mismatch", {
                  nominal: formatLength(result.nominal.mm, result.nominal.unit),
                  error: formatPercent(result.error),
                })}
          </p>
          <p>
            {t("details", {
              width: formatLength(result.measuredWidthMm, result.nominal.unit),
              height: formatLength(
                result.measuredHeightMm,
                result.nominal.unit,
              ),
              error: formatPercent(result.error),
            })}
          </p>
          <p className="text-gray-600 dark:text-gray-400">
            {result.source === "manual"
              ? t("sourceManual")
              : result.nominalSource === "standard"
                ? t("sourceStandard", { page: result.page ?? 1 })
                : t("sourceText", { page: result.page ?? 1 })}
          </p>
          {!trueScale &&
            (applied ? (
              <p>{t("applied", { factor: factor.toFixed(4) })}</p>
            ) : (
              <>
                <p>{t("correctionHelp")}</p>
                <Button
                  style={ButtonStyle.FILLED}
                  className="!px-2 !py-1"
                  onClick={() => onApplyCorrection(factor)}
                >
                  {t("applyCorrection", { factor: factor.toFixed(4) })}
                </Button>
              </>
            ))}
        </div>
      )}

      <div className="flex flex-col gap-1 mt-1">
        <span className="text-xs">{t("manualTitle")}</span>
        <div className="flex items-center gap-1">
          <input
            aria-label={t("manualSize")}
            className="w-16 h-8 p-1 bg-gray-50 border border-gray-300 text-gray-900 text-sm rounded dark:bg-black dark:border-gray-600 dark:text-white"
            inputMode="decimal"
            value={manualValue}
            onChange={(e) =>
              setManualValue(e.target.value.replace(/[^\d.,]/g, ""))
            }
          />
          <select
            aria-label={t("manualUnit")}
            className="h-8 px-1 bg-gray-50 border border-gray-300 text-gray-900 text-sm rounded dark:bg-black dark:border-gray-600 dark:text-white"
            value={manualUnit}
            onChange={(e) => setManualUnit(e.target.value as LengthUnit)}
          >
            <option value="in">in</option>
            <option value="cm">cm</option>
            <option value="mm">mm</option>
          </select>
          <Button
            style={manualActive ? ButtonStyle.FILLED : ButtonStyle.OUTLINE}
            className="!px-2 !py-1"
            onClick={manualActive ? onCancelManual : onStartManual}
          >
            {manualActive ? t("cancel") : t("clickCorners")}
          </Button>
        </div>
        {manualActive && (
          <p className="text-xs text-purple-700 dark:text-purple-300">
            {t("manualHelp", { clicked: cornersClicked })}
          </p>
        )}
      </div>
    </section>
  );
}
