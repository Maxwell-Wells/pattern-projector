import { Dispatch, useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import { Layers } from "@/_lib/layers";
import { LayerAction } from "@/_reducers/layersReducer";
import {
  dashKind,
  DashKind,
  LineStyle,
  PATTERN_COLOR,
} from "@/_lib/line-styles";
import {
  MySize,
  SizeIsolation,
  SizeIsolationAction,
  Visibility,
} from "@/_lib/size-isolation";
import { ButtonStyle, sideMenuStyles } from "@/_components/theme/styles";
import { Button } from "@/_components/buttons/button";

export type PickMode = "mySize" | "toggle" | "corners";

const selectClass =
  "h-7 py-0 px-1 bg-gray-50 border border-gray-300 text-gray-900 text-xs rounded focus:ring-2 focus:outline-none focus:ring-blue-300 dark:bg-black dark:border-gray-600 dark:text-white";

export function StyleSwatch({ style }: { style: LineStyle }) {
  const color = style.color === PATTERN_COLOR ? "#888888" : style.color;
  const width = Math.min(4, Math.max(1, style.width * 1.5));
  const dash = style.dash.map((d) => Math.max(1, Math.min(12, d * 1.5)));
  return (
    <svg width="40" height="14" className="shrink-0 bg-white rounded-sm">
      <line
        x1="2"
        y1="7"
        x2="38"
        y2="7"
        stroke={color}
        strokeWidth={width}
        strokeDasharray={dash.length ? dash.join(" ") : undefined}
      />
    </svg>
  );
}

export function styleLabel(
  style: LineStyle,
  unit: string,
  t: (key: DashKind | "patternColor") => string,
) {
  const color = style.color === PATTERN_COLOR ? t("patternColor") : style.color;
  return `${color} · ${t(dashKind(style.dash, style.width))} · ${Number(style.width.toFixed(2))} ${unit}`;
}

export default function SizeMenu({
  lineStyles,
  styleUnit,
  layers,
  dispatchLayersAction,
  sizeIsolation,
  dispatchSizeIsolation,
  pickMode,
  setPickMode,
  pickedStyle,
}: {
  lineStyles: LineStyle[];
  /** "pt" for PDF, "px" for SVG user units. */
  styleUnit: string;
  layers: Layers;
  dispatchLayersAction: Dispatch<LayerAction>;
  sizeIsolation: SizeIsolation;
  dispatchSizeIsolation: Dispatch<SizeIsolationAction>;
  pickMode: PickMode | null;
  setPickMode: (mode: PickMode | null) => void;
  pickedStyle: string | null;
}) {
  const t = useTranslations("SizeMenu");
  const pickedRow = useRef<HTMLLIElement>(null);
  const { mySize, ghostLevel } = sizeIsolation;
  const layerEntries = Object.entries(layers);

  useEffect(() => {
    pickedRow.current?.scrollIntoView({ block: "nearest" });
  }, [pickedStyle]);

  function chooseMySize(next: MySize | null) {
    if (next?.kind === "layer" && !layers[next.key]?.visible) {
      dispatchLayersAction({ type: "toggle-layer", key: next.key });
    }
    dispatchSizeIsolation({
      type: "set-my-size",
      mySize: next,
      styleKeys: lineStyles.map((s) => s.key),
      layerKeys: layerEntries.filter(([, l]) => l.visible).map(([k]) => k),
    });
  }

  function layerVisibility(key: string): Visibility {
    if (!layers[key]?.visible) return "hide";
    return sizeIsolation.ghostLayers.includes(key) ? "ghost" : "show";
  }

  function setLayerVisibility(key: string, v: Visibility) {
    const visible = layers[key]?.visible;
    if ((v === "hide") === visible) {
      dispatchLayersAction({ type: "toggle-layer", key });
    }
    dispatchSizeIsolation({
      type: "set-layer-ghost",
      key,
      ghost: v === "ghost",
    });
  }

  function VisibilitySelect({
    id,
    value,
    onChange,
    disabled,
  }: {
    id: string;
    value: Visibility;
    onChange: (v: Visibility) => void;
    disabled?: boolean;
  }) {
    return (
      <select
        id={id}
        aria-label={t("visibility")}
        className={selectClass}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value as Visibility)}
      >
        <option value="show">{t("show")}</option>
        <option value="ghost">{t("ghost")}</option>
        <option value="hide">{t("hide")}</option>
      </select>
    );
  }

  function MySizeRadio({ value, label }: { value: MySize; label: string }) {
    const checked = mySize?.kind === value.kind && mySize.key === value.key;
    return (
      <input
        type="radio"
        name="my-size"
        title={t("mySizeChoose", { name: label })}
        aria-label={t("mySizeChoose", { name: label })}
        className="w-4 h-4 accent-purple-600 shrink-0"
        checked={checked}
        onChange={() => chooseMySize(value)}
      />
    );
  }

  const mySizeStyle =
    mySize?.kind === "style"
      ? lineStyles.find((s) => s.key === mySize.key)
      : undefined;
  const mySizeName =
    mySize?.kind === "layer"
      ? layers[mySize.key]?.name ?? mySize.key
      : mySizeStyle
        ? styleLabel(mySizeStyle, styleUnit, t)
        : null;

  return (
    <div
      className={`${sideMenuStyles} !w-80 max-h-[calc(100vh-8rem)] overflow-y-auto scrollbar text-sm`}
    >
      <h1 className="font-medium">{t("title")}</h1>

      <section className="w-full flex flex-col gap-1 border-b border-gray-200 dark:border-gray-700 pb-2">
        <div className="flex items-center justify-between w-full gap-2">
          <span className="font-medium">{t("mySize")}</span>
          {mySize && (
            <Button
              style={ButtonStyle.OUTLINE}
              className="!px-2 !py-1"
              onClick={() => chooseMySize(null)}
            >
              {t("clear")}
            </Button>
          )}
        </div>
        <p className="text-xs">
          {mySizeName ? (
            <span className="flex items-center gap-1">
              {mySizeStyle && <StyleSwatch style={mySizeStyle} />}
              {mySizeName}
            </span>
          ) : (
            t("mySizeNone")
          )}
        </p>
        <label htmlFor="ghost-level" className="text-xs mt-1">
          {t("ghostLevel", {
            level:
              ghostLevel <= 0
                ? t("hidden")
                : `${Math.round(ghostLevel * 100)}%`,
          })}
        </label>
        <input
          id="ghost-level"
          type="range"
          min={5}
          max={60}
          step={5}
          value={Math.round(ghostLevel * 100)}
          className="w-full accent-purple-600"
          onChange={(e) =>
            dispatchSizeIsolation({
              type: "set-ghost-level",
              ghostLevel: Number(e.target.value) / 100,
            })
          }
        />
        <label className="flex items-center gap-2 text-xs">
          <input
            type="color"
            value={sizeIsolation.highlightColor}
            className="w-8 h-6"
            onChange={(e) =>
              dispatchSizeIsolation({
                type: "set-highlight-color",
                color: e.target.value,
              })
            }
          />
          {t("highlightColor")}
        </label>
      </section>

      {layerEntries.length > 0 && (
        <section className="w-full flex flex-col gap-1 border-b border-gray-200 dark:border-gray-700 pb-2">
          <h2 className="font-medium">{t("layers")}</h2>
          <ul className="w-full flex flex-col gap-1">
            {layerEntries.map(([key, layer]) => (
              <li key={key} className="flex items-center gap-2">
                <MySizeRadio
                  value={{ kind: "layer", key }}
                  label={layer.name}
                />
                <span className="flex-1 truncate" title={layer.name}>
                  {layer.name}
                </span>
                <VisibilitySelect
                  id={`layer-vis-${key}`}
                  value={layerVisibility(key)}
                  disabled={mySize?.kind === "layer" && mySize.key === key}
                  onChange={(v) => setLayerVisibility(key, v)}
                />
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="w-full flex flex-col gap-1">
        <h2 className="font-medium">
          {t("lineStyles", { count: lineStyles.length })}
        </h2>
        {lineStyles.length === 0 ? (
          <p className="text-xs">{t("noLineStyles")}</p>
        ) : (
          <>
            <div className="flex flex-wrap gap-1">
              <Button
                style={
                  pickMode === "mySize"
                    ? ButtonStyle.FILLED
                    : ButtonStyle.OUTLINE
                }
                className="!px-2 !py-1"
                onClick={() =>
                  setPickMode(pickMode === "mySize" ? null : "mySize")
                }
              >
                {t("pickMySize")}
              </Button>
              <Button
                style={
                  pickMode === "toggle"
                    ? ButtonStyle.FILLED
                    : ButtonStyle.OUTLINE
                }
                className="!px-2 !py-1"
                onClick={() =>
                  setPickMode(pickMode === "toggle" ? null : "toggle")
                }
              >
                {t("pickToggle")}
              </Button>
            </div>
            {(pickMode === "mySize" || pickMode === "toggle") && (
              <p className="text-xs text-purple-700 dark:text-purple-300">
                {pickMode === "mySize"
                  ? t("pickMySizeHelp")
                  : t("pickToggleHelp")}
              </p>
            )}
            <ul className="w-full flex flex-col gap-1">
              {lineStyles.map((style) => (
                <li
                  key={style.key}
                  ref={pickedStyle === style.key ? pickedRow : undefined}
                  className={`flex items-center gap-2 rounded px-1 ${pickedStyle === style.key ? "bg-purple-100 dark:bg-purple-900" : ""}`}
                >
                  <MySizeRadio
                    value={{ kind: "style", key: style.key }}
                    label={styleLabel(style, styleUnit, t)}
                  />
                  <StyleSwatch style={style} />
                  <span
                    className="flex-1 text-xs truncate"
                    title={styleLabel(style, styleUnit, t)}
                  >
                    {styleLabel(style, styleUnit, t)}
                    <span className="text-gray-500"> ×{style.count}</span>
                  </span>
                  <VisibilitySelect
                    id={`style-vis-${style.key}`}
                    value={sizeIsolation.styles[style.key] ?? "show"}
                    disabled={
                      mySize?.kind === "style" && mySize.key === style.key
                    }
                    onChange={(v) =>
                      dispatchSizeIsolation({
                        type: "set-style",
                        key: style.key,
                        visibility: v,
                      })
                    }
                  />
                </li>
              ))}
            </ul>
            <p className="text-xs text-gray-600 dark:text-gray-400">
              {t("hiddenWarning")}
            </p>
            <Button
              style={ButtonStyle.OUTLINE}
              className="!px-2 !py-1"
              onClick={() => dispatchSizeIsolation({ type: "reset-styles" })}
            >
              {t("reset")}
            </Button>
          </>
        )}
      </section>
    </div>
  );
}
