import { useTranslations } from "next-intl";
import { ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { IconButton } from "@/_components/buttons/icon-button";
import Tooltip from "@/_components/tooltip/tooltip";
import { visible } from "@/_components/theme/css-functions";
import PaletteIcon from "@/_icons/palette-icon";
import useOnClickOutside from "@/_hooks/use-on-click-outside";
import { DisplaySettings, Theme, themes } from "@/_lib/display-settings";
import {
  ACCENT_PRESETS,
  applyPreset,
  BACKGROUND_PRESETS,
  BUILT_IN_PRESETS,
  deletePreset,
  DisplayStyle,
  FABRIC_SWATCHES,
  HaloMode,
  LIMITS,
  LINE_COLOR_PRESETS,
  loadSavedPresets,
  SAVED_PRESETS_KEY,
  savePreset,
  StylePreset,
  UI_SCALES,
  washedBackground,
} from "@/_lib/display-style";
import {
  adaptForPreview,
  ContrastSuggestion,
  hexToRgb,
  perceivedOnFabric,
  rgbToHex,
  suggestLineColors,
  Vision,
  visionTypes,
} from "@/_lib/color";

const PX_TO_MM = 25.4 / 96;

function colorKeyFor(color: string): string | undefined {
  return [...LINE_COLOR_PRESETS, ...ACCENT_PRESETS].find(
    (p) => p.color === color,
  )?.key;
}
const FABRIC_KEY = "displayStyleFabric";

// Fields that only apply to the Custom theme: changing them switches to it.
const CUSTOM_ONLY: (keyof DisplayStyle)[] = [
  "lineColor",
  "backgroundColor",
  "lineWidth",
  "showTrueLine",
  "coreColor",
  "haloMode",
  "haloColor",
  "haloWidth",
  "extendLines",
  "extendLength",
  "backgroundLevel",
  "washOutside",
];

function Section({
  title,
  children,
  open,
}: {
  title: string;
  children: ReactNode;
  open?: boolean;
}) {
  return (
    <details
      open={open}
      className="border-t border-gray-200 dark:border-gray-700 py-2"
    >
      <summary className="cursor-pointer font-semibold select-none">
        {title}
      </summary>
      <div className="flex flex-col gap-2 pt-2">{children}</div>
    </details>
  );
}

function Swatch({
  color,
  label,
  selected,
  onClick,
}: {
  color: string;
  label: string;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={selected}
      onClick={onClick}
      className={`w-7 h-7 rounded-full border-2 focus:outline-none focus:ring-4 focus:ring-blue-300 ${selected ? "border-purple-600 ring-2 ring-purple-600" : "border-gray-400"}`}
      style={{ backgroundColor: color }}
    >
      {selected ? (
        <span
          className="block text-xs font-bold"
          style={{ color: color === "#ffffff" ? "#000" : "#fff" }}
        >
          ✓
        </span>
      ) : null}
    </button>
  );
}

function ColorRow({
  presets,
  value,
  onChange,
  labelFor,
  customLabel,
}: {
  presets: { key: string; color: string }[];
  value: string;
  onChange: (c: string) => void;
  labelFor: (key: string) => string;
  customLabel: string;
}) {
  return (
    <div className="flex flex-wrap gap-1 items-center">
      {presets.map((p) => (
        <Swatch
          key={p.key}
          color={p.color}
          label={labelFor(p.key)}
          selected={value.toLowerCase() === p.color}
          onClick={() => onChange(p.color)}
        />
      ))}
      <label className="flex items-center gap-1 ml-1" title={customLabel}>
        <input
          type="color"
          aria-label={customLabel}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-8 h-8 bg-transparent cursor-pointer"
        />
      </label>
    </div>
  );
}

function Slider({
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (v: number) => void;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="flex justify-between">
        <span>{label}</span>
        <span className="tabular-nums">{display}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="accent-purple-600"
      />
    </label>
  );
}

function Checkbox({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex items-center gap-2">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="accent-purple-600 w-4 h-4"
      />
      <span>{label}</span>
    </label>
  );
}

/** Small picture of a line as it would look projected on the fabric. */
export function FabricPreview({
  fabric,
  style,
  lineColor,
  backgroundColor,
  className,
}: {
  fabric: string;
  style: DisplayStyle;
  lineColor: string;
  backgroundColor: string;
  className?: string;
}) {
  const f = hexToRgb(fabric);
  const lights = [
    backgroundColor,
    lineColor,
    style.haloColor,
    style.coreColor,
  ].map((c) => perceivedOnFabric(f, hexToRgb(c)));
  const [bg, line, halo, core] = adaptForPreview(lights).map(rgbToHex);
  const w = 2 + style.lineWidth * 0.75;
  const path = "M6 34 L40 34 L40 8 M48 30 Q70 2 92 30";
  return (
    <svg viewBox="0 0 100 40" className={className} aria-hidden="true">
      <rect width="100" height="40" fill={bg} />
      {style.haloMode === HaloMode.Double && (
        <path
          d={path}
          fill="none"
          stroke={line}
          strokeWidth={w + style.haloWidth * 3}
        />
      )}
      {style.haloMode !== HaloMode.None && (
        <path
          d={path}
          fill="none"
          stroke={halo}
          strokeWidth={w + style.haloWidth * 1.5}
        />
      )}
      <path d={path} fill="none" stroke={line} strokeWidth={w} />
      {style.showTrueLine && style.lineWidth > 0 && (
        <path d={path} fill="none" stroke={core} strokeWidth={0.8} />
      )}
    </svg>
  );
}

export default function DisplayStyleMenu({
  displaySettings,
  setDisplaySettings,
}: {
  displaySettings: DisplaySettings;
  setDisplaySettings: (s: DisplaySettings) => void;
}) {
  const t = useTranslations("DisplayStyle");
  const [isOpen, setIsOpen] = useState(false);
  const [savedPresets, setSavedPresets] = useState<StylePreset[]>([]);
  const [presetName, setPresetName] = useState("");
  const [fabric, setFabric] = useState("#1f2a4d");
  const [vision, setVision] = useState<Vision>(Vision.Normal);
  const containerRef = useRef<HTMLDivElement>(null);
  useOnClickOutside(containerRef, () => setIsOpen(false));

  const { style, theme } = displaySettings;
  const isCustom = theme === Theme.Custom;

  useEffect(() => {
    setSavedPresets(loadSavedPresets(localStorage));
    const f = localStorage.getItem(FABRIC_KEY);
    if (f) {
      try {
        const parsed = JSON.parse(f);
        if (typeof parsed.fabric === "string") setFabric(parsed.fabric);
        if (visionTypes.includes(parsed.vision)) setVision(parsed.vision);
      } catch (e) {}
    }
  }, []);

  useEffect(() => {
    localStorage.setItem(FABRIC_KEY, JSON.stringify({ fabric, vision }));
  }, [fabric, vision]);

  function update(partial: Partial<DisplayStyle>) {
    const touchesCustom = Object.keys(partial).some((k) =>
      CUSTOM_ONLY.includes(k as keyof DisplayStyle),
    );
    setDisplaySettings({
      ...displaySettings,
      theme: touchesCustom ? Theme.Custom : theme,
      style: { ...style, ...partial },
    });
  }

  function applyStylePreset(preset: StylePreset) {
    setDisplaySettings({
      ...displaySettings,
      theme: Theme.Custom,
      style: applyPreset(style, preset),
    });
  }

  function persistPresets(presets: StylePreset[]) {
    setSavedPresets(presets);
    localStorage.setItem(SAVED_PRESETS_KEY, JSON.stringify(presets));
  }

  const suggestions: ContrastSuggestion[] = useMemo(() => {
    const candidates = [
      ...LINE_COLOR_PRESETS.filter((p) => p.key !== "black").map((p) => ({
        lineColor: p.color,
        backgroundColor: "#000000",
      })),
      ...ACCENT_PRESETS.map((p) => ({
        lineColor: p.color,
        backgroundColor: "#000000",
      })),
      { lineColor: "#000000", backgroundColor: "#ffffff" },
    ];
    return suggestLineColors(fabric, candidates, vision).slice(0, 4);
  }, [fabric, vision]);

  const colorName = (key: string) => t(`colors.${key}` as "colors.white");
  const px = (n: number) => t("pxMm", { px: n, mm: (n * PX_TO_MM).toFixed(1) });

  return (
    <div className="relative inline-block" ref={containerRef}>
      <Tooltip description={t("title")} disabled={isOpen}>
        <IconButton
          onClick={() => setIsOpen(!isOpen)}
          active={isOpen}
          aria-haspopup="dialog"
          aria-expanded={isOpen}
        >
          <PaletteIcon ariaLabel={t("title")} />
        </IconButton>
      </Tooltip>
      <div
        className={`${visible(isOpen)} absolute left-0 mt-2 w-96 max-w-[90vw] max-h-[80vh] overflow-y-auto z-20 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded-md shadow-lg p-3 text-sm`}
        role="dialog"
        aria-label={t("title")}
      >
        <h2 className="text-base font-bold mb-2">{t("title")}</h2>

        <div className="flex gap-1 mb-2" role="group" aria-label={t("theme")}>
          {themes().map((th) => (
            <button
              key={th}
              type="button"
              aria-pressed={theme === th}
              onClick={() =>
                setDisplaySettings({ ...displaySettings, theme: th })
              }
              className={`flex-1 px-2 py-1 rounded border-2 ${theme === th ? "border-purple-600 bg-purple-100 dark:bg-purple-900 font-semibold" : "border-gray-300 dark:border-gray-600"}`}
            >
              {t(`themes.${th}`)}
            </button>
          ))}
        </div>
        {!isCustom && (
          <p className="text-xs text-gray-600 dark:text-gray-300 mb-2">
            {t("customHint")}
          </p>
        )}

        <Section title={t("presets")} open>
          <div className="flex flex-wrap gap-1">
            {BUILT_IN_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => applyStylePreset(p)}
                className="px-2 py-1 rounded border border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-700"
                title={p.colorBlindSafe ? t("cvdSafe") : undefined}
              >
                {t(`presetNames.${p.id}` as "presetNames.lowVision")}
                {p.colorBlindSafe ? " ◐" : ""}
              </button>
            ))}
          </div>
          <p className="text-xs text-gray-600 dark:text-gray-300">
            ◐ {t("cvdSafe")}
          </p>
          {savedPresets.length > 0 && (
            <ul className="flex flex-col gap-1">
              {savedPresets.map((p) => (
                <li key={p.id} className="flex gap-1 items-center">
                  <button
                    type="button"
                    onClick={() => applyStylePreset(p)}
                    className="flex-1 text-left px-2 py-1 rounded border border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-700"
                  >
                    {p.id}
                  </button>
                  <button
                    type="button"
                    aria-label={t("deletePreset", { name: p.id })}
                    title={t("deletePreset", { name: p.id })}
                    onClick={() =>
                      persistPresets(deletePreset(savedPresets, p.id))
                    }
                    className="px-2 py-1 rounded border border-gray-300 dark:border-gray-600"
                  >
                    ✕
                  </button>
                </li>
              ))}
            </ul>
          )}
          <form
            className="flex gap-1"
            onSubmit={(e) => {
              e.preventDefault();
              persistPresets(savePreset(savedPresets, presetName, style));
              setPresetName("");
            }}
          >
            <input
              type="text"
              value={presetName}
              onChange={(e) => setPresetName(e.target.value)}
              placeholder={t("presetName")}
              aria-label={t("presetName")}
              className="flex-1 px-2 py-1 rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900"
            />
            <button
              type="submit"
              disabled={presetName.trim().length === 0}
              className="px-2 py-1 rounded bg-purple-600 text-white disabled:opacity-50"
            >
              {t("savePreset")}
            </button>
          </form>
        </Section>

        <Section title={t("colours")} open={isCustom}>
          <span>{t("lineColor")}</span>
          <ColorRow
            presets={LINE_COLOR_PRESETS}
            value={style.lineColor}
            onChange={(c) => update({ lineColor: c })}
            labelFor={colorName}
            customLabel={t("customColor")}
          />
          <span>{t("background")}</span>
          <ColorRow
            presets={BACKGROUND_PRESETS}
            value={style.backgroundColor}
            onChange={(c) => update({ backgroundColor: c })}
            labelFor={colorName}
            customLabel={t("customColor")}
          />
          <p className="text-xs text-gray-600 dark:text-gray-300">
            {t("recolourNote")}
          </p>
        </Section>

        <Section title={t("lineStyle")}>
          <Slider
            label={t("lineWidth")}
            value={style.lineWidth}
            min={LIMITS.lineWidth.min}
            max={LIMITS.lineWidth.max}
            step={1}
            display={px(style.lineWidth * 2)}
            onChange={(v) => update({ lineWidth: v })}
          />
          <Checkbox
            label={t("showTrueLine")}
            checked={style.showTrueLine}
            onChange={(v) => update({ showTrueLine: v })}
          />
          <div role="radiogroup" aria-label={t("halo")} className="flex gap-1">
            {Object.values(HaloMode).map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={style.haloMode === m}
                onClick={() => update({ haloMode: m })}
                className={`flex-1 px-2 py-1 rounded border-2 ${style.haloMode === m ? "border-purple-600 font-semibold" : "border-gray-300 dark:border-gray-600"}`}
              >
                {t(`haloModes.${m}`)}
              </button>
            ))}
          </div>
          {style.haloMode !== HaloMode.None && (
            <>
              <span>{t("haloColor")}</span>
              <ColorRow
                presets={[
                  { key: "black", color: "#000000" },
                  { key: "darkGrey", color: "#262626" },
                ]}
                value={style.haloColor}
                onChange={(c) => update({ haloColor: c })}
                labelFor={colorName}
                customLabel={t("customColor")}
              />
              <Slider
                label={t("haloWidth")}
                value={style.haloWidth}
                min={LIMITS.haloWidth.min}
                max={LIMITS.haloWidth.max}
                step={1}
                display={px(style.haloWidth)}
                onChange={(v) => update({ haloWidth: v })}
              />
              {style.backgroundLevel === 0 && (
                <p className="text-xs text-gray-600 dark:text-gray-300">
                  {t("haloHint")}
                </p>
              )}
            </>
          )}
        </Section>

        <Section title={t("shadows")}>
          <Checkbox
            label={t("extendLines")}
            checked={style.extendLines}
            onChange={(v) => update({ extendLines: v })}
          />
          {style.extendLines && (
            <Slider
              label={t("extendLength")}
              value={style.extendLength}
              min={LIMITS.extendLength.min}
              max={LIMITS.extendLength.max}
              step={1}
              display={px(style.extendLength)}
              onChange={(v) => update({ extendLength: v })}
            />
          )}
          <p className="text-xs text-gray-600 dark:text-gray-300">
            {t("extendNote")}
          </p>
          <button
            type="button"
            onClick={() =>
              applyStylePreset(
                BUILT_IN_PRESETS.find((p) => p.id === "highVisibility")!,
              )
            }
            className="px-2 py-1 rounded border border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-700"
          >
            {t("presetNames.highVisibility")}
          </button>
        </Section>

        <Section title={t("brightness")}>
          <Slider
            label={t("outputBrightness")}
            value={style.brightness}
            min={LIMITS.brightness.min}
            max={LIMITS.brightness.max}
            step={0.05}
            display={`${Math.round(style.brightness * 100)}%`}
            onChange={(v) => update({ brightness: v })}
          />
          <Slider
            label={t("backgroundLevel")}
            value={style.backgroundLevel}
            min={LIMITS.backgroundLevel.min}
            max={LIMITS.backgroundLevel.max}
            step={0.01}
            display={`${Math.round(style.backgroundLevel * 100)}%`}
            onChange={(v) => update({ backgroundLevel: v })}
          />
          <Checkbox
            label={t("washOutside")}
            checked={style.washOutside}
            onChange={(v) => update({ washOutside: v })}
          />
        </Section>

        <Section title={t("accessibility")}>
          <span>{t("accentColor")}</span>
          <div className="flex flex-wrap gap-1 items-center">
            <button
              type="button"
              aria-pressed={style.accentColor === null}
              onClick={() => update({ accentColor: null })}
              className={`px-2 h-7 rounded border-2 ${style.accentColor === null ? "border-purple-600" : "border-gray-300 dark:border-gray-600"}`}
            >
              {t("classic")}
            </button>
            {ACCENT_PRESETS.map((p) => (
              <Swatch
                key={p.key}
                color={p.color}
                label={colorName(p.key)}
                selected={style.accentColor === p.color}
                onClick={() => update({ accentColor: p.color })}
              />
            ))}
          </div>
          <Slider
            label={t("overlayTextScale")}
            value={style.overlayTextScale}
            min={LIMITS.overlayTextScale.min}
            max={LIMITS.overlayTextScale.max}
            step={0.25}
            display={`${style.overlayTextScale}×`}
            onChange={(v) => update({ overlayTextScale: v })}
          />
          <div
            role="radiogroup"
            aria-label={t("uiScale")}
            className="flex gap-1 items-center"
          >
            <span className="mr-1">{t("uiScale")}</span>
            {UI_SCALES.map((s) => (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={style.uiScale === s}
                onClick={() => update({ uiScale: s })}
                className={`px-2 py-1 rounded border-2 ${style.uiScale === s ? "border-purple-600 font-semibold" : "border-gray-300 dark:border-gray-600"}`}
              >
                {Math.round(s * 100)}%
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() =>
              applyStylePreset(
                BUILT_IN_PRESETS.find((p) => p.id === "lowVision")!,
              )
            }
            className="px-2 py-1 rounded border border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-700"
          >
            {t("presetNames.lowVision")}
          </button>
        </Section>

        <Section title={t("contrastHelper")}>
          <span>{t("fabricColor")}</span>
          <ColorRow
            presets={FABRIC_SWATCHES}
            value={fabric}
            onChange={setFabric}
            labelFor={(k) => t(`fabrics.${k}` as "fabrics.white")}
            customLabel={t("customColor")}
          />
          <label className="flex items-center gap-2">
            <span>{t("vision")}</span>
            <select
              value={vision}
              onChange={(e) => setVision(e.target.value as Vision)}
              className="px-1 py-0.5 rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900"
            >
              {visionTypes.map((v) => (
                <option key={v} value={v}>
                  {t(`visions.${v}`)}
                </option>
              ))}
            </select>
          </label>
          <span className="text-xs text-gray-600 dark:text-gray-300">
            {t("currentOnFabric")}
          </span>
          <FabricPreview
            fabric={fabric}
            style={style}
            lineColor={style.lineColor}
            backgroundColor={washedBackground(style)}
            className="w-full h-10 rounded border border-gray-300"
          />
          <span>{t("suggestions")}</span>
          <ul className="flex flex-col gap-1">
            {suggestions.map((s, i) => (
              <li
                key={s.lineColor + s.backgroundColor}
                className="flex items-center gap-2"
              >
                <FabricPreview
                  fabric={fabric}
                  style={{
                    ...style,
                    haloMode: HaloMode.None,
                    showTrueLine: false,
                  }}
                  lineColor={s.lineColor}
                  backgroundColor={s.backgroundColor}
                  className="w-24 h-8 rounded border border-gray-300 shrink-0"
                />
                <span
                  className="w-4 h-4 rounded-full border border-gray-400 shrink-0"
                  style={{ backgroundColor: s.lineColor }}
                  aria-hidden="true"
                />
                <span className="flex-1">
                  {i === 0 ? `★ ${t("best")}: ` : ""}
                  {colorKeyFor(s.lineColor)
                    ? `${colorName(colorKeyFor(s.lineColor)!)}${s.backgroundColor === "#ffffff" ? ` / ${colorName("white")}` : ""} · `
                    : ""}
                  {t("contrast", { ratio: s.contrast.toFixed(1) })}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    update({
                      lineColor: s.lineColor,
                      backgroundColor: s.backgroundColor,
                    })
                  }
                  className="px-2 py-1 rounded bg-purple-600 text-white"
                >
                  {t("apply")}
                </button>
              </li>
            ))}
          </ul>
          <p className="text-xs text-gray-600 dark:text-gray-300">
            {t("contrastNote")}
          </p>
        </Section>
      </div>
    </div>
  );
}
