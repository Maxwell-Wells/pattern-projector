"use client";

import { useMemo, useState } from "react";
import { useLocalState } from "@/_hooks/use-local-state";
import {
  CHARTS_KEY,
  ChartSize,
  FinishedItem,
  Piece,
  SizeChart,
  bustAdjustmentHint,
  easeTable,
  finishedFromPieces,
  latestRecord,
  newId,
  parseCharts,
  recommendSizes,
  serializeCharts,
} from "@/_lib/pieces";
import { PiecesT } from "../piece-text";
import {
  Field,
  NumberInput,
  buttonClass,
  cmFrom,
  cmTo,
  fmt,
  hintClass,
  inputClass,
} from "./ui";
import { usePickSession } from "./use-pick-session";
import { useProfiles } from "./profiles-form";

const ZONES = ["highBust", "bust", "waist", "hip"];
const FIN_ZONES = ["bust", "waist", "hip"];

function emptyChart(): SizeChart {
  return { id: newId(), name: "", sizes: [] };
}

/** Size recommendation with ease per zone (SIZE-04). Advises; never selects. */
export default function AdviceForm({
  t,
  unit,
  piece,
}: {
  t: PiecesT;
  unit: "cm" | "in";
  piece: Piece | null;
}) {
  const [profiles] = useProfiles();
  const [charts, setCharts] = useLocalState<SizeChart[]>(
    CHARTS_KEY,
    parseCharts,
    serializeCharts,
  );
  const [profileId, setProfileId] = useState("");
  const [chartId, setChartId] = useState("");
  const [sizeLabel, setSizeLabel] = useState("");
  const [source, setSource] = useState<"chart" | "pieces" | "manual">("chart");
  const [manual, setManual] = useState<Record<string, number>>({});
  const [targets, setTargets] = useState<
    Record<string, { min: number; max: number }>
  >({});
  const [measureZone, setMeasureZone] = useState("bust");
  const [count, setCount] = useState(2);
  const [sa, setSa] = useState(0);
  const [dart, setDart] = useState(0);
  const [items, setItems] = useState<{ zone: string; item: FinishedItem }[]>(
    [],
  );
  const session = usePickSession(piece, ["point", "point"]);

  const profile = profiles.find((p) => p.id === profileId) ?? profiles[0];
  const record = profile ? latestRecord(profile) : null;
  const body = useMemo(() => record?.values ?? {}, [record]);
  const chart = charts.find((c) => c.id === chartId) ?? charts[0];

  const rec = useMemo(
    () => (chart ? recommendSizes(body, chart) : null),
    [chart, body],
  );

  const finished: Record<string, number> = useMemo(() => {
    if (source === "manual") {
      const o: Record<string, number> = {};
      for (const [k, v] of Object.entries(manual))
        if (v > 0) o[k] = cmFrom(v, unit);
      return o;
    }
    if (source === "pieces") {
      const o: Record<string, number> = {};
      for (const z of FIN_ZONES) {
        const its = items.filter((x) => x.zone === z).map((x) => x.item);
        if (its.length) o[z] = finishedFromPieces(its) / (72 / 2.54);
      }
      return o;
    }
    return chart?.sizes.find((s) => s.label === sizeLabel)?.finished ?? {};
  }, [source, manual, items, chart, sizeLabel, unit]);

  const tgt: Record<string, { min?: number; max?: number }> = {};
  for (const [z, r] of Object.entries(targets)) {
    tgt[z] = {
      min: Number.isFinite(r.min) ? cmFrom(r.min, unit) : undefined,
      max: Number.isFinite(r.max) ? cmFrom(r.max, unit) : undefined,
    };
  }
  const ease = easeTable(body, finished, tgt, FIN_ZONES);
  const hint = bustAdjustmentHint(body, chart?.cupDiff);

  function updateChart(f: (c: SizeChart) => SizeChart) {
    if (!chart) return;
    setCharts(charts.map((c) => (c.id === chart.id ? f(c) : c)));
  }
  function setSize(i: number, f: (s: ChartSize) => ChartSize) {
    updateChart((c) => ({
      ...c,
      sizes: c.sizes.map((s, k) => (k === i ? f(s) : s)),
    }));
  }
  const num = (v: number) =>
    Number.isFinite(v) && v > 0 ? cmFrom(v, unit) : undefined;
  const setVal = (
    rec: Record<string, number> | undefined,
    k: string,
    v: number,
  ) => {
    const o = { ...(rec ?? {}) };
    const c = num(v);
    if (c === undefined) delete o[k];
    else o[k] = c;
    return o;
  };

  return (
    <div className="flex flex-col gap-1.5">
      <p className={hintClass}>{t("sizing.advice.help")}</p>
      {profiles.length === 0 ? (
        <p className="text-xs font-bold">{t("sizing.advice.needProfile")}</p>
      ) : (
        <Field label={t("sizing.profiles.person")}>
          <select
            className={inputClass}
            value={profile?.id}
            onChange={(e) => setProfileId(e.target.value)}
          >
            {profiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
      )}
      {record && (
        <p className={hintClass}>
          {t("sizing.advice.using", { date: record.date })}
        </p>
      )}

      <div className="flex gap-1">
        <select
          className={inputClass}
          value={chart?.id ?? ""}
          onChange={(e) => setChartId(e.target.value)}
        >
          {charts.length === 0 && (
            <option value="">{t("sizing.advice.noChart")}</option>
          )}
          {charts.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name || t("sizing.advice.unnamed")}
            </option>
          ))}
        </select>
        <button
          type="button"
          className={buttonClass}
          onClick={() => {
            const c = emptyChart();
            setCharts([...charts, c]);
            setChartId(c.id);
          }}
        >
          {t("sizing.advice.newChart")}
        </button>
      </div>
      {chart && (
        <details open={chart.sizes.length === 0}>
          <summary className="text-xs cursor-pointer">
            {t("sizing.advice.editChart")}
          </summary>
          <Field label={t("sizing.advice.chartName")}>
            <input
              className={inputClass}
              value={chart.name}
              onChange={(e) =>
                updateChart((c) => ({ ...c, name: e.target.value }))
              }
            />
          </Field>
          <NumberInput
            label={t("sizing.advice.cupDiff", { unit })}
            value={
              chart.cupDiff !== undefined ? cmTo(chart.cupDiff, unit) : NaN
            }
            onChange={(v) =>
              updateChart((c) => ({
                ...c,
                cupDiff: Number.isFinite(v) ? cmFrom(v, unit) : undefined,
              }))
            }
          />
          <p className={hintClass}>{t("sizing.advice.chartHelp", { unit })}</p>
          {chart.sizes.map((s, i) => (
            <div
              key={i}
              className="border border-gray-300 dark:border-gray-600 rounded-md p-1 mt-1"
            >
              <div className="flex gap-1">
                <input
                  className={inputClass}
                  placeholder={t("sizing.advice.sizeLabel")}
                  value={s.label}
                  onChange={(e) =>
                    setSize(i, (x) => ({ ...x, label: e.target.value }))
                  }
                />
                <button
                  type="button"
                  className="underline text-xs"
                  onClick={() =>
                    updateChart((c) => ({
                      ...c,
                      sizes: c.sizes.filter((_, k) => k !== i),
                    }))
                  }
                >
                  {t("alter.remove")}
                </button>
              </div>
              <div className="grid grid-cols-4 gap-1">
                {ZONES.map((z) => (
                  <NumberInput
                    key={z}
                    label={t(`sizing.m.${z}`)}
                    value={s.values[z] ? cmTo(s.values[z], unit) : NaN}
                    onChange={(v) =>
                      setSize(i, (x) => ({
                        ...x,
                        values: setVal(x.values, z, v),
                      }))
                    }
                  />
                ))}
              </div>
              <p className={hintClass}>{t("sizing.advice.finishedRow")}</p>
              <div className="grid grid-cols-3 gap-1">
                {FIN_ZONES.map((z) => (
                  <NumberInput
                    key={z}
                    label={t(`sizing.m.${z}`)}
                    value={s.finished?.[z] ? cmTo(s.finished[z], unit) : NaN}
                    onChange={(v) =>
                      setSize(i, (x) => ({
                        ...x,
                        finished: setVal(x.finished, z, v),
                      }))
                    }
                  />
                ))}
              </div>
            </div>
          ))}
          <div className="flex gap-1 mt-1">
            <button
              type="button"
              className={buttonClass}
              onClick={() =>
                updateChart((c) => ({
                  ...c,
                  sizes: [...c.sizes, { label: "", values: {} }],
                }))
              }
            >
              {t("sizing.advice.addSize")}
            </button>
            <button
              type="button"
              className={buttonClass}
              onClick={() => {
                if (window.confirm(t("sizing.advice.deleteChart")))
                  setCharts(charts.filter((c) => c.id !== chart.id));
              }}
            >
              {t("sizing.advice.removeChart")}
            </button>
          </div>
        </details>
      )}

      {rec && chart && chart.sizes.length > 0 && (
        <div className="flex flex-col gap-1">
          <h4 className="text-xs font-bold">{t("sizing.advice.closest")}</h4>
          <table className="text-xs w-full text-left">
            <thead>
              <tr>
                <th>{t("sizing.advice.size")}</th>
                {rec.rows[0]?.zones.map((z) => (
                  <th key={z.zone}>{t(`sizing.m.${z.zone}`)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rec.rows.map((r) => (
                <tr key={r.label}>
                  <td className="font-bold">{r.label}</td>
                  {r.zones.map((z) => (
                    <td key={z.zone}>
                      {z.diff > 0 ? "+" : ""}
                      {fmt(cmTo(z.diff, unit), 1)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <p className={hintClass}>{t("sizing.advice.diffHelp", { unit })}</p>
          {rec.blendHint && (
            <p className="text-xs font-bold">{t("sizing.advice.blendHint")}</p>
          )}
          {rec.missing.length > 0 && (
            <p className={hintClass}>
              {t("sizing.advice.missing", {
                zones: rec.missing.map((z) => t(`sizing.m.${z}`)).join(", "),
              })}
            </p>
          )}
          <p className={hintClass}>{t("sizing.advice.never")}</p>
        </div>
      )}
      {hint && Math.abs(hint.extra) >= 0.5 && (
        <p className="text-xs">
          {t(hint.extra > 0 ? "sizing.advice.fba" : "sizing.advice.sba", {
            extra: fmt(cmTo(Math.abs(hint.extra), unit), 1),
            side: fmt(cmTo(Math.abs(hint.perSide), unit), 1),
            unit,
          })}
        </p>
      )}

      <h4 className="text-xs font-bold">{t("sizing.ease.title")}</h4>
      <Field label={t("sizing.ease.source")}>
        <select
          className={inputClass}
          value={source}
          onChange={(e) =>
            setSource(e.target.value as "chart" | "pieces" | "manual")
          }
        >
          <option value="chart">{t("sizing.ease.fromChart")}</option>
          <option value="pieces">{t("sizing.ease.fromPieces")}</option>
          <option value="manual">{t("sizing.ease.manual")}</option>
        </select>
      </Field>
      {source === "chart" && chart && (
        <Field label={t("sizing.advice.size")}>
          <select
            className={inputClass}
            value={sizeLabel}
            onChange={(e) => setSizeLabel(e.target.value)}
          >
            <option value="">-</option>
            {chart.sizes.map((s) => (
              <option key={s.label} value={s.label}>
                {s.label}
              </option>
            ))}
          </select>
        </Field>
      )}
      {source === "manual" && (
        <div className="grid grid-cols-3 gap-1">
          {FIN_ZONES.map((z) => (
            <NumberInput
              key={z}
              label={`${t(`sizing.m.${z}`)} (${unit})`}
              value={manual[z] ?? NaN}
              onChange={(v) => setManual({ ...manual, [z]: v })}
            />
          ))}
        </div>
      )}
      {source === "pieces" && (
        <div className="flex flex-col gap-1">
          <p className={hintClass}>{t("sizing.ease.piecesHelp")}</p>
          <div className="grid grid-cols-2 gap-1">
            <Field label={t("sizing.ease.zone")}>
              <select
                className={inputClass}
                value={measureZone}
                onChange={(e) => setMeasureZone(e.target.value)}
              >
                {FIN_ZONES.map((z) => (
                  <option key={z} value={z}>
                    {t(`sizing.m.${z}`)}
                  </option>
                ))}
              </select>
            </Field>
            <NumberInput
              label={t("sizing.ease.count")}
              value={count}
              onChange={(v) => setCount(Math.max(1, Math.round(v)))}
            />
            <NumberInput
              label={t("sizing.ease.sa", { unit })}
              value={sa}
              onChange={(v) => setSa(Number.isFinite(v) ? v : 0)}
            />
            <NumberInput
              label={t("sizing.ease.dart", { unit })}
              value={dart}
              onChange={(v) => setDart(Number.isFinite(v) ? v : 0)}
            />
          </div>
          <div className="flex gap-1 flex-wrap">
            <button
              type="button"
              className={buttonClass}
              disabled={!piece}
              onClick={session.restart}
            >
              {t("sizing.ease.pickLine")}
            </button>
            <button
              type="button"
              className={buttonClass}
              disabled={!piece || !session.complete}
              onClick={() => {
                if (!piece) return;
                const toPt = (v: number) =>
                  unit === "cm" ? (v * 72) / 2.54 : v * 72;
                setItems([
                  ...items,
                  {
                    zone: measureZone,
                    item: {
                      piece,
                      a: session.picks[0],
                      b: session.picks[1],
                      count,
                      seamAllowance: toPt(sa),
                      dartIntake: toPt(dart),
                    },
                  },
                ]);
                session.cancel();
              }}
            >
              {t("sizing.ease.addMeasure")}
            </button>
          </div>
          {items.map((it, i) => (
            <p key={i} className="text-xs flex justify-between">
              <span>
                {t(`sizing.m.${it.zone}`)}:{" "}
                {it.item.piece.name || t("untitled")} ×{it.item.count}
              </span>
              <button
                type="button"
                className="underline"
                onClick={() => setItems(items.filter((_, k) => k !== i))}
              >
                {t("alter.remove")}
              </button>
            </p>
          ))}
        </div>
      )}
      <p className={hintClass}>{t("sizing.ease.targets", { unit })}</p>
      {FIN_ZONES.map((z) => (
        <div key={z} className="grid grid-cols-3 gap-1 items-end">
          <span className="text-xs pb-2">{t(`sizing.m.${z}`)}</span>
          <NumberInput
            label={t("sizing.ease.min")}
            value={targets[z]?.min ?? NaN}
            onChange={(v) =>
              setTargets({
                ...targets,
                [z]: { min: v, max: targets[z]?.max ?? NaN },
              })
            }
          />
          <NumberInput
            label={t("sizing.ease.max")}
            value={targets[z]?.max ?? NaN}
            onChange={(v) =>
              setTargets({
                ...targets,
                [z]: { min: targets[z]?.min ?? NaN, max: v },
              })
            }
          />
        </div>
      ))}
      {ease.length === 0 ? (
        <p className={hintClass}>{t("sizing.ease.none")}</p>
      ) : (
        <table className="text-xs w-full text-left">
          <thead>
            <tr>
              <th>{t("sizing.ease.zone")}</th>
              <th>{t("sizing.ease.body")}</th>
              <th>{t("sizing.ease.finished")}</th>
              <th>{t("sizing.ease.easeCol")}</th>
            </tr>
          </thead>
          <tbody>
            {ease.map((r) => (
              <tr key={r.zone}>
                <td>{t(`sizing.m.${r.zone}`)}</td>
                <td>{fmt(cmTo(r.body, unit), 1)}</td>
                <td>{fmt(cmTo(r.finished, unit), 1)}</td>
                <td className="font-bold">
                  {r.ease > 0 ? "+" : ""}
                  {fmt(cmTo(r.ease, unit), 1)} {unit}
                  {r.ease < 0 ? ` (${t("sizing.ease.negative")})` : ""}
                  {r.status !== "none"
                    ? ` ${t(`sizing.ease.status.${r.status}`)}`
                    : ""}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
