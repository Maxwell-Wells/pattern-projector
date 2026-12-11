import { ReactNode, useState } from "react";
import { useTranslations } from "next-intl";
import CloseIcon from "@/_icons/close-icon";
import { IconButton } from "@/_components/buttons/icon-button";
import {
  BiasDirection,
  continuousBiasLength,
  continuousBiasSquare,
  NetLength,
  TallyItem,
  tallyTotal,
} from "@/_lib/measure-geometry";
import {
  convertLength,
  displayUnit,
  formatInUnit,
  formatLength,
  parseInches,
  parseLengthList,
  UnitPreferences,
} from "@/_lib/measure-units";

export type MeasureMode = "line" | "curve" | "distance" | "trace";
export const MEASURE_MODES: MeasureMode[] = [
  "line",
  "curve",
  "distance",
  "trace",
];

export interface CurveOptions {
  /** Typed seam allowance, e.g. "5/8" or "1.5 cm". */
  seamAllowance: string;
  seamAllowanceEnds: number;
  /** Typed dart intakes separated by "+" or ";". */
  darts: string;
  onFold: boolean;
  smooth: boolean;
}

export function getDefaultCurveOptions(): CurveOptions {
  return {
    seamAllowance: "",
    seamAllowanceEnds: 2,
    darts: "",
    onFold: false,
    smooth: true,
  };
}

export interface BiasSettings {
  show: boolean;
  /** Typed spacing between guides; empty means the default. */
  spacing: string;
  direction: BiasDirection;
}

export function getDefaultBiasSettings(): BiasSettings {
  return { show: false, spacing: "", direction: "both" };
}

/** Default guide spacing: 2" or 5 cm. Returns inches. */
export function defaultBiasSpacing(unitOfMeasure: string): number {
  return unitOfMeasure === "CM" ? 5 / 2.54 : 2;
}

const inputClasses =
  "w-full p-1.5 bg-gray-50 border border-gray-300 text-gray-900 text-sm rounded-lg focus:ring-4 focus:outline-none focus:ring-blue-300 dark:bg-black dark:border-gray-600 dark:text-white dark:focus:ring-blue-800";
const invalidClasses = "!border-red-600 !border-2";
const smallButtonClasses =
  "px-2 py-1 text-sm rounded-lg border-2 border-black dark:border-white hover:bg-gray-300 dark:hover:bg-gray-700 disabled:opacity-40 disabled:cursor-default";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2 w-full border-t border-gray-300 dark:border-gray-600 pt-2">
      <h3 className="font-medium">{title}</h3>
      {children}
    </section>
  );
}

function LengthField({
  label,
  value,
  onChange,
  placeholder,
  valid,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  valid: boolean;
}) {
  return (
    <label className="flex flex-col gap-1 text-sm w-full">
      {label}
      <input
        type="text"
        inputMode="text"
        className={`${inputClasses} ${valid ? "" : invalidClasses}`}
        value={value}
        placeholder={placeholder}
        aria-invalid={!valid}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

/**
 * Side panel for the measuring tools (SIZE-05, POS-04) and the bias and angle
 * helpers (LAY-12). Keystrokes inside are not passed to the global keyboard
 * shortcuts, so unit suffixes like "cm" can be typed.
 */
export default function MeasureToolsPanel({
  open,
  onClose,
  mode,
  setMode,
  measuring,
  setMeasuring,
  unitOfMeasure,
  unitPreferences,
  curveOptions,
  setCurveOptions,
  curveResult,
  pointCount,
  currentValue,
  onUndo,
  onClear,
  tally,
  setTally,
  bias,
  setBias,
  hasReference,
  onClearReference,
  canSetReference,
  onSetReference,
}: {
  open: boolean;
  onClose: () => void;
  mode: MeasureMode;
  setMode: (mode: MeasureMode) => void;
  measuring: boolean;
  setMeasuring: (measuring: boolean) => void;
  unitOfMeasure: string;
  unitPreferences: UnitPreferences;
  curveOptions: CurveOptions;
  setCurveOptions: (options: CurveOptions) => void;
  curveResult: NetLength | null;
  /** Number of points in the current curve, trace or distance. */
  pointCount: number;
  /** Current measurement of the active mode in inches, if any. */
  currentValue: number | null;
  onUndo: () => void;
  onClear: () => void;
  tally: TallyItem[];
  setTally: (tally: TallyItem[]) => void;
  bias: BiasSettings;
  setBias: (bias: BiasSettings) => void;
  hasReference: boolean;
  onClearReference: () => void;
  canSetReference: boolean;
  onSetReference: () => void;
}) {
  const t = useTranslations("MeasureTools");
  const [tallyLabel, setTallyLabel] = useState("");
  const [calcWidth, setCalcWidth] = useState("");
  const [calcLength, setCalcLength] = useState("");
  const [calcSquare, setCalcSquare] = useState("");

  const unit = displayUnit(unitOfMeasure, unitPreferences);
  const fmt = (inches: number) =>
    formatLength(inches, unitOfMeasure, unitPreferences);
  const parse = (s: string) => parseInches(s, unit);
  const isBlankOr = (s: string, ok: boolean) => s.trim() === "" || ok;

  const saValid = isBlankOr(
    curveOptions.seamAllowance,
    parse(curveOptions.seamAllowance) !== null,
  );
  const dartsValid = parseLengthList(curveOptions.darts, unit) !== null;
  const spacingValid = isBlankOr(bias.spacing, (parse(bias.spacing) ?? 0) > 0);

  const width = parse(calcWidth);
  const length = parse(calcLength);
  const square = parse(calcSquare);
  const squareNeeded =
    width !== null && length !== null
      ? continuousBiasSquare(width, length)
      : null;
  const lengthYield =
    width !== null && square !== null
      ? continuousBiasLength(square, width)
      : null;

  // Round a needed square up and a yield down, so the display never
  // promises more bias than the square makes.
  function rounded(inches: number, up: boolean): string {
    const round = (v: number) =>
      up ? Math.ceil(v - 1e-9) : Math.floor(v + 1e-9);
    if (unit === "in" && unitPreferences.imperialPrecision !== "decimal") {
      const d = Number(unitPreferences.imperialPrecision);
      return fmt(round(inches * d) / d);
    }
    const v = convertLength(inches, "in", unit);
    const step = unit === "mm" ? 1 : unit === "cm" ? 0.1 : 0.001;
    return formatInUnit(round(v / step) * step, unit, unitPreferences);
  }

  function addToTally() {
    if (currentValue === null) {
      return;
    }
    const nextId = tally.reduce((m, i) => Math.max(m, i.id), 0) + 1;
    setTally([
      ...tally,
      {
        id: nextId,
        label: tallyLabel.trim() || t("tallyDefaultLabel", { n: nextId }),
        value: currentValue,
      },
    ]);
    setTallyLabel("");
  }

  const modeLabel: Record<MeasureMode, string> = {
    line: t("modeLine"),
    curve: t("modeCurve"),
    distance: t("modeDistance"),
    trace: t("modeTrace"),
  };
  const modeHelp: Record<MeasureMode, string> = {
    line: t("helpLine"),
    curve: t("helpCurve"),
    distance: t("helpDistance"),
    trace: t("helpTrace"),
  };

  return (
    <menu
      aria-label={t("title")}
      className={`absolute right-0 top-16 z-20 w-80 max-h-[calc(100vh-4.5rem)] overflow-y-auto flex flex-col gap-2 p-3 items-start bg-white dark:bg-black dark:text-white border-b border-l border-gray-200 dark:border-gray-700 ${open ? "visible" : "hidden"}`}
      onKeyDown={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="flex w-full items-center justify-between">
        <h2 className="font-semibold">{t("title")}</h2>
        <IconButton className="!p-1" onClick={onClose}>
          <CloseIcon ariaLabel={t("close")} />
        </IconButton>
      </div>

      <div
        role="radiogroup"
        aria-label={t("mode")}
        className="grid grid-cols-2 gap-1 w-full"
      >
        {MEASURE_MODES.map((m) => (
          <button
            key={m}
            role="radio"
            aria-checked={mode === m}
            className={`${smallButtonClasses} ${mode === m ? "bg-purple-600 text-white border-purple-600 dark:border-purple-600 hover:bg-purple-700" : ""}`}
            onClick={() => {
              setMode(m);
              setMeasuring(true);
            }}
          >
            {modeLabel[m]}
          </button>
        ))}
      </div>
      <p className="text-xs text-gray-600 dark:text-gray-300">
        {modeHelp[mode]}
      </p>

      {mode !== "line" && (
        <div className="flex flex-wrap gap-1">
          <button
            className={smallButtonClasses}
            onClick={() => setMeasuring(!measuring)}
          >
            {measuring ? t("done") : t("resume")}
          </button>
          <button
            className={smallButtonClasses}
            onClick={onUndo}
            disabled={pointCount === 0}
          >
            {t("undoPoint")}
          </button>
          <button
            className={smallButtonClasses}
            onClick={onClear}
            disabled={pointCount === 0}
          >
            {t("clear")}
          </button>
        </div>
      )}

      <div className="w-full text-center py-1">
        <div className="text-2xl font-bold" aria-live="polite">
          {currentValue === null ? "—" : fmt(currentValue)}
        </div>
        {mode === "curve" && curveResult && (
          <div className="text-xs text-gray-600 dark:text-gray-300">
            {t("breakdown", {
              raw: fmt(curveResult.raw),
              sa: fmt(curveResult.seamAllowance),
              darts: fmt(curveResult.darts),
              multiplier: curveResult.multiplier,
            })}
          </div>
        )}
      </div>

      {mode === "curve" && (
        <Section title={t("curveOptions")}>
          <div className="flex gap-2 w-full items-end">
            <LengthField
              label={t("seamAllowance")}
              value={curveOptions.seamAllowance}
              placeholder={unit === "in" ? "5/8" : unit === "cm" ? "1.5" : "15"}
              valid={saValid}
              onChange={(v) =>
                setCurveOptions({ ...curveOptions, seamAllowance: v })
              }
            />
            <label className="flex flex-col gap-1 text-sm w-full">
              {t("seamAllowanceEnds")}
              <select
                className={inputClasses}
                value={curveOptions.seamAllowanceEnds}
                onChange={(e) =>
                  setCurveOptions({
                    ...curveOptions,
                    seamAllowanceEnds: Number(e.target.value),
                  })
                }
              >
                <option value={0}>{t("ends0")}</option>
                <option value={1}>{t("ends1")}</option>
                <option value={2}>{t("ends2")}</option>
              </select>
            </label>
          </div>
          <LengthField
            label={t("darts")}
            value={curveOptions.darts}
            placeholder={unit === "in" ? "1/2 + 5/8" : "1 + 1.5"}
            valid={dartsValid}
            onChange={(v) => setCurveOptions({ ...curveOptions, darts: v })}
          />
          <label className="flex gap-2 items-center text-sm">
            <input
              type="checkbox"
              checked={curveOptions.onFold}
              onChange={(e) =>
                setCurveOptions({ ...curveOptions, onFold: e.target.checked })
              }
            />
            {t("onFold")}
          </label>
          <label className="flex gap-2 items-center text-sm">
            <input
              type="checkbox"
              checked={curveOptions.smooth}
              onChange={(e) =>
                setCurveOptions({ ...curveOptions, smooth: e.target.checked })
              }
            />
            {t("smooth")}
          </label>
        </Section>
      )}

      <Section title={t("tally")}>
        <div className="flex gap-1 w-full">
          <input
            type="text"
            className={inputClasses}
            value={tallyLabel}
            placeholder={t("tallyLabelPlaceholder")}
            aria-label={t("tallyLabel")}
            onChange={(e) => setTallyLabel(e.target.value)}
          />
          <button
            className={`${smallButtonClasses} whitespace-nowrap`}
            onClick={addToTally}
            disabled={currentValue === null}
          >
            {t("addToTally")}
          </button>
        </div>
        {tally.length > 0 && (
          <>
            <ul className="w-full text-sm">
              {tally.map((item) => (
                <li key={item.id} className="flex justify-between gap-2">
                  <span className="truncate">{item.label}</span>
                  <span className="flex gap-1 items-center">
                    {fmt(item.value)}
                    <button
                      className="px-1 text-gray-500 hover:text-red-600"
                      aria-label={t("removeTallyItem", { label: item.label })}
                      onClick={() =>
                        setTally(tally.filter((i) => i.id !== item.id))
                      }
                    >
                      ×
                    </button>
                  </span>
                </li>
              ))}
            </ul>
            <div className="flex justify-between w-full font-semibold border-t border-gray-300 dark:border-gray-600 pt-1">
              <span>{t("finishedCircumference")}</span>
              <span>{fmt(tallyTotal(tally))}</span>
            </div>
            <button className={smallButtonClasses} onClick={() => setTally([])}>
              {t("clearTally")}
            </button>
          </>
        )}
      </Section>

      <Section title={t("biasGuides")}>
        <p className="text-xs text-gray-600 dark:text-gray-300">
          {hasReference ? t("referenceSet") : t("referenceHelp")}
        </p>
        <div className="flex flex-wrap gap-1">
          <button
            className={smallButtonClasses}
            onClick={onSetReference}
            disabled={!canSetReference}
          >
            {t("setReference")}
          </button>
          <button
            className={smallButtonClasses}
            onClick={onClearReference}
            disabled={!hasReference}
          >
            {t("clearReference")}
          </button>
        </div>
        <label className="flex gap-2 items-center text-sm">
          <input
            type="checkbox"
            checked={bias.show}
            disabled={!hasReference}
            onChange={(e) => setBias({ ...bias, show: e.target.checked })}
          />
          {t("showBiasGuides")}
        </label>
        <div className="flex gap-2 w-full items-end">
          <LengthField
            label={t("biasSpacing")}
            value={bias.spacing}
            placeholder={fmt(defaultBiasSpacing(unitOfMeasure))}
            valid={spacingValid}
            onChange={(v) => setBias({ ...bias, spacing: v })}
          />
          <label className="flex flex-col gap-1 text-sm w-full">
            {t("biasDirection")}
            <select
              className={inputClasses}
              value={bias.direction}
              onChange={(e) =>
                setBias({
                  ...bias,
                  direction: e.target.value as BiasDirection,
                })
              }
            >
              <option value="both">{t("biasBoth")}</option>
              <option value="plus">+45°</option>
              <option value="minus">−45°</option>
            </select>
          </label>
        </div>
      </Section>

      <Section title={t("continuousBias")}>
        <LengthField
          label={t("stripWidth")}
          value={calcWidth}
          valid={isBlankOr(calcWidth, (width ?? 0) > 0)}
          onChange={setCalcWidth}
        />
        <LengthField
          label={t("lengthNeeded")}
          value={calcLength}
          valid={isBlankOr(calcLength, (length ?? 0) > 0)}
          onChange={setCalcLength}
        />
        <div className="text-sm">
          {t("squareNeeded")}{" "}
          <strong>
            {squareNeeded === null ? "—" : rounded(squareNeeded, true)}
          </strong>
        </div>
        <LengthField
          label={t("squareSize")}
          value={calcSquare}
          valid={isBlankOr(calcSquare, (square ?? 0) > 0)}
          onChange={setCalcSquare}
        />
        <div className="text-sm">
          {t("lengthYield")}{" "}
          <strong>
            {lengthYield === null ? "—" : rounded(lengthYield, false)}
          </strong>
        </div>
        <p className="text-xs text-gray-600 dark:text-gray-300">
          {t("continuousBiasNote")}
        </p>
      </Section>
    </menu>
  );
}
