"use client";

/**
 * "Marks" tab of the pieces panel: add / edit / delete markings with a small
 * toolbar (notches snap to the outline), the per-piece checklist (MARK-03),
 * wrong-side and view toggles (MARK-02, MARK-06) and the marking settings
 * (MARK-04, MARK-05, DISP-10).
 */
import { ReactNode } from "react";
import { useMarking } from "@/_hooks/use-marking";
import { usePieces } from "@/_hooks/use-pieces";
import {
  FABRIC_KINDS,
  MARK_TOOLS,
  Marking,
  NotchCount,
  PT_PER_CM,
  checklistProgress,
  isDone,
  maxSnipDepth,
  pointsNeeded,
} from "@/_lib/pieces";
import { CM } from "@/_lib/unit";
import { markingLabel, methodTip, toolName, useMarkingT } from "./marking-text";
import { pieceTitle, usePiecesT } from "./piece-text";

const inputClass =
  "p-1.5 bg-gray-50 border border-gray-300 text-gray-900 text-sm rounded-md focus:ring-2 focus:outline-none focus:ring-blue-300 dark:bg-black dark:border-gray-600 dark:text-white w-full";
const buttonClass =
  "px-2 py-1 text-sm rounded-md border border-gray-400 dark:border-gray-500 hover:bg-gray-200 dark:hover:bg-gray-700 disabled:opacity-40";
const activeButtonClass = "!bg-purple-600 !text-white !border-purple-600";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-0.5 text-xs font-medium text-gray-600 dark:text-gray-300 w-full">
      {label}
      {children}
    </label>
  );
}

export default function MarkingPanel() {
  const m = useMarking();
  const pieces = usePieces();
  const t = useMarkingT();
  const pt = usePiecesT();
  const { selected } = pieces;
  const metric = pieces.unitOfMeasure === CM;
  const items = (selected?.markings ?? []).filter(
    (x) =>
      m.view === "marks" ||
      ["pocket", "placement", "buttonhole"].includes(x.type),
  );
  const prog = selected ? checklistProgress(selected, m.view) : null;
  const chosen = items.find((x) => x.id === m.current?.id) ?? null;

  function pickTool(tool: (typeof MARK_TOOLS)[number]) {
    pieces.setTool("select");
    m.setTool(m.tool === tool ? null : tool);
  }

  return (
    <div className="flex flex-col gap-3">
      <label className="flex items-center gap-2 font-bold">
        <input
          type="checkbox"
          checked={m.active}
          onChange={(e) => m.setActive(e.target.checked)}
        />
        {t("modeOn")}
      </label>
      <p className="text-xs text-gray-600 dark:text-gray-300">
        {t("modeHelp")}
      </p>
      {!selected && <p className="text-xs font-bold">{t("selectPiece")}</p>}

      <div className="flex gap-1 flex-wrap">
        <button
          type="button"
          className={`${buttonClass} ${m.view === "marks" ? activeButtonClass : ""}`}
          onClick={() => m.setView("marks")}
        >
          {t("view.marks")}
        </button>
        <button
          type="button"
          className={`${buttonClass} ${m.view === "placement" ? activeButtonClass : ""}`}
          onClick={() => m.setView("placement")}
        >
          {t("view.placement")}
        </button>
      </div>
      {m.view === "placement" && (
        <p className="text-xs">{t("placementHelp")}</p>
      )}
      {m.view === "marks" && selected && (
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={!!selected.wrongSide}
            onChange={m.toggleWrongSide}
          />
          {t("wrongSide")}
          <span className="text-xs text-gray-500">(W)</span>
        </label>
      )}
      {m.view === "marks" && selected?.wrongSide && (
        <p className="text-xs">{t("wrongSideOn")}</p>
      )}

      <section aria-label={t("toolbar")} className="flex flex-col gap-1">
        <h3 className="font-bold">{t("toolbar")}</h3>
        <div className="flex flex-wrap gap-1">
          {MARK_TOOLS.map((tool) => (
            <button
              key={tool}
              type="button"
              disabled={!selected}
              className={`${buttonClass} ${m.tool === tool ? activeButtonClass : ""}`}
              onClick={() => pickTool(tool)}
            >
              {toolName(t, tool)}
            </button>
          ))}
        </div>
        {m.tool === "text" && (
          <Field label={t("textLabel")}>
            <input
              className={inputClass}
              value={m.text}
              onChange={(e) => m.setText(e.target.value)}
              placeholder="*"
            />
          </Field>
        )}
        {m.tool && (
          <p className="text-xs text-gray-600 dark:text-gray-300">
            {t(`help.${m.tool}`)}{" "}
            {pointsNeeded(m.tool) > 1 &&
              t("pointsDone", {
                done: m.draft.length,
                total: pointsNeeded(m.tool),
              })}
          </p>
        )}
      </section>

      {selected && (
        <section className="flex flex-col gap-1">
          <h3 className="font-bold">
            {t("checklist")}
            {prog && (
              <span className="font-normal">
                {" "}
                — {pieceTitle(pt, selected)}:{" "}
                {t("progress", { done: prog.done, total: prog.total })}
              </span>
            )}
          </h3>
          {items.length === 0 && <p className="text-xs">{t("noMarks")}</p>}
          <ul className="flex flex-col gap-0.5">
            {(selected.markings ?? []).map((mk, i) =>
              items.includes(mk) ? (
                <li
                  key={mk.id}
                  className={`flex items-center gap-1 rounded px-1 ${m.current?.id === mk.id ? "bg-purple-100 dark:bg-purple-900" : ""}`}
                >
                  <input
                    type="checkbox"
                    aria-label={t("tick")}
                    checked={isDone(selected, mk.id)}
                    onChange={() => m.tick(mk.id)}
                  />
                  <button
                    type="button"
                    className={`flex-1 text-left py-0.5 ${isDone(selected, mk.id) ? "line-through opacity-60" : ""}`}
                    onClick={() => m.choose(mk.id)}
                  >
                    {markingLabel(t, mk, i, metric)}
                  </button>
                  <button
                    type="button"
                    className="px-1 text-red-700 dark:text-red-400"
                    aria-label={t("delete")}
                    onClick={() => m.remove(mk.id)}
                  >
                    ✕
                  </button>
                </li>
              ) : null,
            )}
          </ul>
          {chosen && <MarkingEditor t={t} marking={chosen} metric={metric} />}
        </section>
      )}

      <MarkingSettingsForm t={t} />
    </div>
  );
}

function MarkingEditor({
  t,
  marking,
  metric,
}: {
  t: ReturnType<typeof useMarkingT>;
  marking: Marking;
  metric: boolean;
}) {
  const m = useMarking();
  const tip = m.settings.showTips ? methodTip(t, marking, m.settings) : null;
  return (
    <div className="flex flex-col gap-1 border-t border-gray-300 dark:border-gray-700 pt-1">
      {tip && (
        <p className="text-xs">
          <b>{tip.method}.</b> {tip.tip}
          {tip.testFirst && ` ${t("testFirst")}`}
        </p>
      )}
      {marking.type === "notch" && (
        <Field label={t("notchCount")}>
          <select
            className={inputClass}
            value={marking.count}
            onChange={(e) =>
              m.update(marking.id, {
                count: Number(e.target.value) as NotchCount,
              })
            }
          >
            <option value={1}>1</option>
            <option value={2}>2</option>
            <option value={3}>3</option>
          </select>
        </Field>
      )}
      {marking.type === "dot" && (
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={marking.drill}
            onChange={(e) => m.update(marking.id, { drill: e.target.checked })}
          />
          {t("type.drill")}
        </label>
      )}
      {marking.type === "pleat" && (
        <Field label={t("pleatKind")}>
          <select
            className={inputClass}
            value={marking.kind}
            onChange={(e) =>
              m.update(marking.id, {
                kind: e.target.value as "pleat" | "tuck",
              })
            }
          >
            <option value="pleat">{t("type.pleat")}</option>
            <option value="tuck">{t("type.tuck")}</option>
          </select>
        </Field>
      )}
      {marking.type === "buttonhole" && (
        <Field label={`${t("length")} (${metric ? "mm" : "in"})`}>
          <input
            className={inputClass}
            type="number"
            min={1}
            step={metric ? 1 : 0.0625}
            value={Number(
              (metric
                ? (marking.length / PT_PER_CM) * 10
                : marking.length / PT_PER_CM / 2.54
              ).toFixed(3),
            )}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (v > 0)
                m.update(marking.id, {
                  length: metric ? (v / 10) * PT_PER_CM : v * 2.54 * PT_PER_CM,
                });
            }}
          />
        </Field>
      )}
      {marking.type === "text" && (
        <Field label={t("textLabel")}>
          <input
            className={inputClass}
            value={marking.text}
            onChange={(e) => m.update(marking.id, { text: e.target.value })}
          />
        </Field>
      )}
      <Field label={t("note")}>
        <input
          className={inputClass}
          value={marking.note ?? ""}
          onChange={(e) =>
            m.update(marking.id, { note: e.target.value || undefined })
          }
        />
      </Field>
    </div>
  );
}

function MarkingSettingsForm({ t }: { t: ReturnType<typeof useMarkingT> }) {
  const { settings, setSettings } = useMarking();
  const safe = maxSnipDepth(settings.allowanceMm);
  return (
    <section className="flex flex-col gap-2 border-t border-gray-300 dark:border-gray-700 pt-2">
      <h3 className="font-bold">{t("settings.title")}</h3>
      <Field label={t("settings.notchStyle")}>
        <select
          className={inputClass}
          value={settings.notchStyle}
          onChange={(e) =>
            setSettings({
              notchStyle: e.target.value as typeof settings.notchStyle,
            })
          }
        >
          <option value="snip">{t("settings.snip")}</option>
          <option value="triangle">{t("settings.triangle")}</option>
          <option value="pattern">{t("settings.pattern")}</option>
        </select>
      </Field>
      <Field label={t("settings.snipDepth")}>
        <input
          className={inputClass}
          type="number"
          min={1}
          max={30}
          step={0.5}
          value={settings.snipDepthMm}
          onChange={(e) =>
            setSettings({ snipDepthMm: Number(e.target.value) || 1 })
          }
        />
      </Field>
      <Field label={t("settings.allowance")}>
        <input
          className={inputClass}
          type="number"
          min={1}
          max={100}
          step={1}
          value={settings.allowanceMm}
          onChange={(e) =>
            setSettings({ allowanceMm: Number(e.target.value) || 1 })
          }
        />
      </Field>
      {settings.notchStyle === "snip" && settings.snipDepthMm > safe && (
        <p
          className="text-xs font-bold text-red-700 dark:text-red-400"
          role="alert"
        >
          {t("settings.snipTooDeep", { max: safe })}
        </p>
      )}
      <Field
        label={`${t("settings.symbolScale")} (${settings.symbolScale.toFixed(1)}×)`}
      >
        <input
          type="range"
          min={1}
          max={4}
          step={0.25}
          value={settings.symbolScale}
          onChange={(e) => setSettings({ symbolScale: Number(e.target.value) })}
        />
      </Field>
      <p className="text-xs text-gray-600 dark:text-gray-300">
        {t("settings.symbolScaleHelp")}
      </p>
      <Field label={t("settings.fabric")}>
        <select
          className={inputClass}
          value={settings.fabric}
          onChange={(e) =>
            setSettings({ fabric: e.target.value as typeof settings.fabric })
          }
        >
          {FABRIC_KINDS.map((f) => (
            <option key={f} value={f}>
              {t(`fabric.${f}`)}
            </option>
          ))}
        </select>
      </Field>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={settings.showTips}
          onChange={(e) => setSettings({ showTips: e.target.checked })}
        />
        {t("settings.showTips")}
      </label>
    </section>
  );
}
