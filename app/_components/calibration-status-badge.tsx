import { useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import useOnClickOutside from "@/_hooks/use-on-click-outside";
import {
  ContextIssue,
  ContextIssueSeverity,
  ScreenDetailsStatus,
} from "@/_lib/calibration-context";
import {
  formatVerifiedTime,
  ResetReason,
  VerificationState,
  VerificationStatus,
} from "@/_lib/calibration-verification";
import {
  defaultSquareSize,
  edgeCheckCenters,
  getSquareSize,
  KitCorner,
  cornerSquareCenter,
  clampSquareCenter,
  TestKitSettings,
} from "@/_lib/test-kit";
import { CM } from "@/_lib/unit";
import { Button } from "@/_components/buttons/button";
import { ButtonStyle } from "@/_components/theme/styles";
import { visible } from "@/_components/theme/css-functions";

export function useIssueText() {
  const t = useTranslations("CalibrationStatus");
  return (issue: ContextIssue) =>
    t(`issues.${issue.code}`, issue.values as Record<string, string>);
}

/** Short status text for the badge and the projection. */
export function useStatusText() {
  const t = useTranslations("CalibrationStatus");
  const locale = useLocale();
  return (status: VerificationStatus) => {
    switch (status.state) {
      case VerificationState.Verified:
        return t("verifiedAt", {
          time: formatVerifiedTime(status.verifiedAt ?? 0, locale),
        });
      case VerificationState.Invalid:
        return t("invalid");
      case VerificationState.Overridden:
        return t("overridden");
      case VerificationState.Unverified:
        return t("notVerified");
    }
  };
}

function badgeClasses(state: VerificationState): string {
  switch (state) {
    case VerificationState.Verified:
      return "border-green-700 text-green-800 dark:border-green-500 dark:text-green-400";
    case VerificationState.Unverified:
      return "border-amber-600 text-amber-800 dark:border-amber-400 dark:text-amber-300";
    case VerificationState.Invalid:
    case VerificationState.Overridden:
      return "border-red-700 bg-red-600 text-white font-bold dark:bg-red-700";
  }
}

const severityClasses: Record<ContextIssueSeverity, string> = {
  [ContextIssueSeverity.Invalid]: "text-red-700 dark:text-red-400",
  [ContextIssueSeverity.Warning]: "text-amber-700 dark:text-amber-300",
  [ContextIssueSeverity.Info]: "text-gray-600 dark:text-gray-300",
};

export default function CalibrationStatusBadge({
  width,
  height,
  unitOfMeasure,
  status,
  issues,
  patternScale,
  trueScale,
  isCalibrating,
  canMarkVerified,
  onMarkVerified,
  lastVerified,
  testKitVisible,
  setTestKitVisible,
  testKit,
  setTestKit,
  screenDetailsStatus,
  onEnableScreenDetails,
}: {
  width: number;
  height: number;
  unitOfMeasure: string;
  status: VerificationStatus;
  issues: ContextIssue[];
  patternScale: number;
  trueScale: boolean;
  isCalibrating: boolean;
  canMarkVerified: boolean;
  onMarkVerified: () => void;
  lastVerified: number | null;
  testKitVisible: boolean;
  setTestKitVisible: (visible: boolean) => void;
  testKit: TestKitSettings;
  setTestKit: (settings: TestKitSettings) => void;
  screenDetailsStatus: ScreenDetailsStatus;
  onEnableScreenDetails: () => void;
}) {
  const t = useTranslations("CalibrationStatus");
  const locale = useLocale();
  const issueText = useIssueText();
  const statusText = useStatusText();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  useOnClickOutside(containerRef, () => setOpen(false));

  const unit = unitOfMeasure === CM ? "cm" : "in";
  const size = t("size", { width, height, unit });
  const scaled = Math.abs(patternScale - 1) > 1e-9;
  const scaleText = scaled
    ? t("scale", { scale: patternScale.toFixed(2) })
    : t("scaleNone");
  const squareSize = getSquareSize(testKit);
  const alert =
    status.state === VerificationState.Invalid ||
    status.state === VerificationState.Overridden;

  function placeSquare(corner: KitCorner) {
    setTestKit({
      ...testKit,
      squares: [cornerSquareCenter(corner, squareSize, width, height)],
    });
    setTestKitVisible(true);
  }

  function setSquareSize(customSquareSize: number | null) {
    const next = { ...testKit, customSquareSize };
    const s = getSquareSize(next);
    next.squares = testKit.squares.map((p) =>
      clampSquareCenter(p, s, width, height),
    );
    setTestKit(next);
  }

  let markHelp = t("markVerifiedHelp");
  if (isCalibrating) {
    markHelp = t("markVerifiedCalibrating");
  } else if (status.invalidIssues.length > 0) {
    markHelp = t("markVerifiedBlocked");
  } else if (!trueScale) {
    markHelp = t("markVerifiedNotTrueScale");
  }

  const inputClass =
    "w-20 rounded border border-gray-400 bg-white dark:bg-gray-900 px-1 py-0.5 text-sm";
  const checkboxClass = "accent-purple-600 h-4 w-4";

  return (
    <div className="relative" ref={containerRef} data-no-kit-drag>
      <button
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={t("badgeLabel", { status: statusText(status) })}
        title={statusText(status)}
        onClick={() => setOpen(!open)}
        className={`rounded-full border-2 px-2 py-0.5 text-xs whitespace-nowrap max-w-[10rem] xl:max-w-[16rem] truncate ${badgeClasses(status.state)}`}
      >
        {size} · {statusText(status)}
        {scaled ? ` · ×${patternScale.toFixed(2)}` : ""}
        {!trueScale && !isCalibrating ? " · ≠1:1" : ""}
      </button>
      <div
        role="dialog"
        aria-label={t("title")}
        className={`${visible(open)} absolute right-0 mt-2 w-[22rem] max-h-[80vh] overflow-y-auto bg-white dark:bg-gray-800 dark:text-white rounded-md shadow-lg z-20 p-4 text-sm flex flex-col gap-3`}
      >
        <h2 className="font-bold text-base">{t("title")}</h2>
        <section>
          <p>
            {t("calibration")}: <strong>{size}</strong>
          </p>
          <p
            className={
              alert
                ? "font-bold text-red-700 dark:text-red-400"
                : status.state === VerificationState.Verified
                  ? "text-green-800 dark:text-green-400"
                  : "text-amber-800 dark:text-amber-300"
            }
          >
            {statusText(status)}
          </p>
          {status.state === VerificationState.Overridden && (
            <p className="text-red-700 dark:text-red-400">
              {t("overriddenDetail")}
            </p>
          )}
          {status.state === VerificationState.Unverified &&
            status.resetReason !== null && (
              <p className="text-gray-600 dark:text-gray-300">
                {status.resetReason === ResetReason.PointsChanged
                  ? t("resetPointsChanged")
                  : t("resetContextChanged")}
              </p>
            )}
          <p>{scaleText}</p>
          {!trueScale && !isCalibrating && (
            <p className="text-amber-800 dark:text-amber-300">
              {t("notTrueScale")}
            </p>
          )}
          {lastVerified !== null &&
            status.state !== VerificationState.Verified && (
              <p className="text-gray-600 dark:text-gray-300">
                {t("lastVerified", {
                  date: new Date(lastVerified).toLocaleString(locale),
                })}
              </p>
            )}
        </section>

        <section>
          <h3 className="font-semibold">{t("issuesTitle")}</h3>
          {issues.length === 0 ? (
            <p className="text-gray-600 dark:text-gray-300">{t("noIssues")}</p>
          ) : (
            <ul className="list-disc pl-5 flex flex-col gap-1">
              {issues.map((issue) => (
                <li key={issue.code}>
                  <span
                    className={`font-semibold ${severityClasses[issue.severity]}`}
                  >
                    {t(`severity.${issue.severity}`)}:
                  </span>{" "}
                  {issueText(issue)}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="flex flex-col gap-2">
          <label className="flex items-center gap-2 font-semibold">
            <input
              type="checkbox"
              className={checkboxClass}
              checked={testKitVisible}
              onChange={() => setTestKitVisible(!testKitVisible)}
            />
            {t("testKit")}
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <span>{t("squareSize")}:</span>
            <label className="flex items-center gap-1">
              <input
                type="radio"
                name="test-square-size"
                className={checkboxClass}
                checked={testKit.customSquareSize === null}
                onChange={() => setSquareSize(null)}
              />
              {t("squareSizeDefault", {
                size: defaultSquareSize(unitOfMeasure),
                unit,
              })}
            </label>
            <label className="flex items-center gap-1">
              <input
                type="radio"
                name="test-square-size"
                className={checkboxClass}
                checked={testKit.customSquareSize !== null}
                onChange={() => setSquareSize(squareSize)}
              />
              {t("squareSizeCustom")}
            </label>
            {testKit.customSquareSize !== null && (
              <span className="flex items-center gap-1">
                <input
                  type="number"
                  min="0.5"
                  step={unitOfMeasure === CM ? 0.5 : 0.125}
                  className={inputClass}
                  value={testKit.customSquareSize}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (v > 0) setSquareSize(v);
                  }}
                />
                {unit}
              </span>
            )}
          </div>
          <div>
            <span>{t("placement")}:</span>
            <div className="grid grid-cols-3 gap-1 mt-1">
              {(
                [
                  [KitCorner.TopLeft, "topLeft"],
                  [KitCorner.Center, "center"],
                  [KitCorner.TopRight, "topRight"],
                  [KitCorner.BottomLeft, "bottomLeft"],
                  null,
                  [KitCorner.BottomRight, "bottomRight"],
                ] as const
              ).map((entry, i) =>
                entry === null ? (
                  <span key={i} />
                ) : (
                  <Button
                    key={entry[0]}
                    className="!px-2 !py-1 text-xs justify-center"
                    onClick={() => placeSquare(entry[0])}
                  >
                    {t(entry[1])}
                  </Button>
                ),
              )}
            </div>
            <Button
              className="!px-2 !py-1 text-xs mt-1 w-full justify-center"
              onClick={() => {
                setTestKit({
                  ...testKit,
                  squares: edgeCheckCenters(squareSize, width, height),
                });
                setTestKitVisible(true);
              }}
            >
              {t("edgeCheck")}
            </Button>
          </div>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              className={checkboxClass}
              checked={testKit.rulers}
              onChange={() =>
                setTestKit({ ...testKit, rulers: !testKit.rulers })
              }
            />
            {t("rulers")}
          </label>
          <div className="flex items-center gap-2 flex-wrap">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                className={checkboxClass}
                checked={testKit.grid}
                onChange={() => setTestKit({ ...testKit, grid: !testKit.grid })}
              />
              {t("grid")}
            </label>
            <label className="flex items-center gap-1">
              <span className="sr-only">{t("gridSpacing")}</span>
              <input
                type="number"
                min={unitOfMeasure === CM ? 1 : 0.5}
                step={unitOfMeasure === CM ? 1 : 0.5}
                className={inputClass}
                aria-label={t("gridSpacing")}
                value={testKit.gridSpacing}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (v > 0) setTestKit({ ...testKit, gridSpacing: v });
                }}
              />
              {unit}
            </label>
          </div>
          <p className="text-gray-600 dark:text-gray-300">{t("dragHint")}</p>
        </section>

        <section className="flex flex-col gap-2">
          <p>{markHelp}</p>
          <Button
            style={ButtonStyle.FILLED}
            className={`justify-center ${canMarkVerified ? "" : "opacity-50 cursor-not-allowed"}`}
            onClick={() => {
              if (canMarkVerified) onMarkVerified();
            }}
          >
            {t("markVerified")}
          </Button>
        </section>

        <section>
          <h3 className="font-semibold">{t("screenDetails")}</h3>
          {screenDetailsStatus === ScreenDetailsStatus.Enabled && (
            <p>{t("screenDetailsEnabled")}</p>
          )}
          {screenDetailsStatus === ScreenDetailsStatus.Unsupported && (
            <p className="text-gray-600 dark:text-gray-300">
              {t("screenDetailsUnsupported")}
            </p>
          )}
          {screenDetailsStatus === ScreenDetailsStatus.Denied && (
            <p className="text-gray-600 dark:text-gray-300">
              {t("screenDetailsDenied")}
            </p>
          )}
          {screenDetailsStatus === ScreenDetailsStatus.NotGranted && (
            <>
              <p className="text-gray-600 dark:text-gray-300">
                {t("screenDetailsHelp")}
              </p>
              <Button
                className="!px-2 !py-1 text-xs mt-1"
                onClick={onEnableScreenDetails}
              >
                {t("screenDetailsEnable")}
              </Button>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
