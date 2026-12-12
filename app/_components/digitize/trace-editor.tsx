"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Point } from "@/_lib/point";
import {
  Grainline,
  Notch,
  followLine,
  grainlineAngle,
  grainlineLength,
  makeNotch,
  snapToPaths,
  straightenBetween,
  straightenWhole,
  SnapHit,
} from "@/_lib/digitize/editing";
import { TraceOptions } from "@/_lib/digitize/pipeline";
import { pickColour } from "@/_lib/digitize/image-ops";
import { RgbaImage } from "@/_lib/digitize/raster";
import { TracedPath, pathLength } from "@/_lib/digitize/vectorize";
import { pathData } from "@/_lib/digitize/svg-export";
import PhotoView from "./photo-view";

export interface TraceDoc {
  paths: TracedPath[];
  notches: Notch[];
  grainline: Grainline | null;
}

type Tool = "pick" | "toggle" | "straighten" | "notch" | "grain" | "colour";

const btn =
  "px-3 py-1.5 rounded-lg border-2 border-purple-700 text-sm disabled:opacity-40 hover:bg-purple-700 hover:text-white";
const btnOn =
  "px-3 py-1.5 rounded-lg border-2 border-purple-700 bg-purple-700 text-white text-sm";
const field =
  "p-1.5 bg-gray-50 border border-gray-300 rounded-lg text-sm dark:bg-black dark:border-gray-600 w-20";

export default function TraceEditor({
  url,
  image,
  widthMm,
  heightMm,
  dpi,
  doc,
  setDoc,
  undo,
  canUndo,
  options,
  setOptions,
  onTrace,
  busy,
}: {
  url: string;
  image: RgbaImage;
  widthMm: number;
  heightMm: number;
  dpi: number;
  doc: TraceDoc;
  /** Commits a new document (the page keeps undo history). */
  setDoc: (d: TraceDoc) => void;
  undo: () => void;
  canUndo: boolean;
  options: TraceOptions;
  setOptions: (o: TraceOptions) => void;
  onTrace: () => void;
  busy: boolean;
}) {
  const t = useTranslations("DigitizePage");
  const [tool, setTool] = useState<Tool>("pick");
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [follow, setFollow] = useState(true);
  const [notchMm, setNotchMm] = useState("5");
  const [first, setFirst] = useState<
    { hit: SnapHit } | { point: Point } | null
  >(null);
  const num = (s: string, d: number) =>
    Number.isFinite(Number(s)) && Number(s) > 0 ? Number(s) : d;

  function onPoint(p: Point, e: React.PointerEvent, px: number) {
    const tol = 12 * px;
    if (tool === "colour") {
      const k = dpi / 25.4;
      setOptions({
        ...options,
        source: "colour",
        colour: pickColour(image, p.x * k, p.y * k, 2),
      });
      setTool("pick");
      return;
    }
    const hit = snapToPaths(doc.paths, p, tol);
    if (tool === "pick" || tool === "toggle") {
      if (!hit) {
        if (!e.shiftKey) setSelected(new Set());
        return;
      }
      const add =
        tool === "pick" && follow
          ? followLine(doc.paths, hit.pathIndex, 3 / (dpi / 25.4) + 1.5)
          : new Set([hit.pathIndex]);
      const next = new Set(e.shiftKey || tool === "toggle" ? selected : []);
      const allIn = Array.from(add).every((i) => next.has(i));
      add.forEach((i) => (allIn ? next.delete(i) : next.add(i)));
      setSelected(next);
    } else if (tool === "straighten") {
      if (!hit) return;
      if (
        !first ||
        !("hit" in first) ||
        first.hit.pathIndex !== hit.pathIndex
      ) {
        setFirst({ hit });
        return;
      }
      const paths = doc.paths.slice();
      paths[hit.pathIndex] = straightenBetween(
        paths[hit.pathIndex],
        first.hit,
        hit,
      );
      setDoc({ ...doc, paths });
      setFirst(null);
    } else if (tool === "notch") {
      if (!hit) return;
      setDoc({
        ...doc,
        notches: [...doc.notches, makeNotch(hit, p, num(notchMm, 5))],
      });
    } else if (tool === "grain") {
      if (!first || !("point" in first)) {
        setFirst({ point: p });
        return;
      }
      setDoc({ ...doc, grainline: { a: first.point, b: p } });
      setFirst(null);
    }
  }

  function keepSelected() {
    setDoc({ ...doc, paths: doc.paths.filter((_, i) => selected.has(i)) });
    setSelected(new Set());
  }
  function deleteSelected() {
    setDoc({ ...doc, paths: doc.paths.filter((_, i) => !selected.has(i)) });
    setSelected(new Set());
  }
  function straightenSelected() {
    setDoc({
      ...doc,
      paths: doc.paths.map((p, i) =>
        selected.has(i) ? straightenWhole(p) : p,
      ),
    });
  }

  const tools = [
    ["pick", "toolPick"],
    ["toggle", "toolSegment"],
    ["straighten", "toolStraighten"],
    ["notch", "toolNotch"],
    ["grain", "toolGrain"],
  ] as const;
  const g = doc.grainline;

  return (
    <div className="grid gap-3 md:grid-cols-[20rem_1fr] h-[75vh]">
      <div className="overflow-y-auto flex flex-col gap-3 pr-1 text-sm">
        <fieldset className="flex flex-col gap-2 border rounded-lg p-2">
          <legend className="px-1 font-medium">{t("traceSettings")}</legend>
          <label className="flex gap-2 items-center justify-between">
            {t("source")}
            <select
              className={field + " w-40"}
              value={options.source}
              onChange={(e) =>
                setOptions({
                  ...options,
                  source: e.target.value as TraceOptions["source"],
                })
              }
            >
              <option value="adaptive">{t("sourceAdaptive")}</option>
              <option value="colour">{t("sourceColour")}</option>
            </select>
          </label>
          {options.source === "colour" && (
            <div className="flex items-center gap-2">
              <span
                className="inline-block w-6 h-6 border"
                style={{
                  background: options.colour
                    ? `rgb(${options.colour.map(Math.round).join(",")})`
                    : "transparent",
                }}
              />
              <button
                type="button"
                className={tool === "colour" ? btnOn : btn}
                onClick={() => setTool("colour")}
              >
                {t("pickColour")}
              </button>
              <label className="flex gap-1 items-center">
                {t("tolerance")}
                <input
                  className={field + " w-16"}
                  type="number"
                  value={options.tolerance}
                  onChange={(e) =>
                    setOptions({
                      ...options,
                      tolerance: num(e.target.value, 70),
                    })
                  }
                />
              </label>
            </div>
          )}
          {options.source === "adaptive" && (
            <>
              <label className="flex justify-between items-center">
                {t("windowMm")}
                <input
                  className={field}
                  type="number"
                  value={options.windowMm}
                  onChange={(e) =>
                    setOptions({
                      ...options,
                      windowMm: num(e.target.value, 12),
                    })
                  }
                />
              </label>
              <label className="flex justify-between items-center">
                {t("sensitivity")}
                <input
                  className={field}
                  type="number"
                  value={options.offset}
                  onChange={(e) =>
                    setOptions({ ...options, offset: num(e.target.value, 14) })
                  }
                />
              </label>
            </>
          )}
          <label className="flex justify-between items-center">
            {t("shape")}
            <select
              className={field + " w-40"}
              value={options.shape}
              onChange={(e) =>
                setOptions({
                  ...options,
                  shape: e.target.value as TraceOptions["shape"],
                })
              }
            >
              <option value="centreline">{t("shapeCentreline")}</option>
              <option value="outline">{t("shapeOutline")}</option>
            </select>
          </label>
          <label className="flex justify-between items-center">
            {t("simplifyMm")}
            <input
              className={field}
              type="number"
              step="0.1"
              value={options.simplifyMm}
              onChange={(e) =>
                setOptions({ ...options, simplifyMm: num(e.target.value, 0.5) })
              }
            />
          </label>
          <label className="flex justify-between items-center">
            {t("smoothing")}
            <input
              className={field}
              type="number"
              min="0"
              max="4"
              value={options.smoothing}
              onChange={(e) =>
                setOptions({
                  ...options,
                  smoothing: Math.max(
                    0,
                    Math.min(4, Number(e.target.value) || 0),
                  ),
                })
              }
            />
          </label>
          <label className="flex justify-between items-center">
            {t("minLengthMm")}
            <input
              className={field}
              type="number"
              value={options.minLengthMm}
              onChange={(e) =>
                setOptions({ ...options, minLengthMm: num(e.target.value, 15) })
              }
            />
          </label>
          <button
            type="button"
            className={btnOn}
            onClick={() => {
              setSelected(new Set());
              onTrace();
            }}
            disabled={busy}
          >
            {busy ? t("working") : t("trace")}
          </button>
          <p className="text-gray-500">
            {t("pathCount", { count: doc.paths.length })}
          </p>
        </fieldset>

        <fieldset className="flex flex-col gap-2 border rounded-lg p-2">
          <legend className="px-1 font-medium">{t("tools")}</legend>
          <div className="flex flex-wrap gap-1">
            {tools.map(([id, key]) => (
              <button
                key={id}
                type="button"
                className={tool === id ? btnOn : btn}
                onClick={() => {
                  setTool(id);
                  setFirst(null);
                }}
              >
                {t(key)}
              </button>
            ))}
          </div>
          <p className="text-gray-500">{t(`hint.${tool}`)}</p>
          {tool === "pick" && (
            <label className="flex gap-2 items-center">
              <input
                type="checkbox"
                checked={follow}
                onChange={(e) => setFollow(e.target.checked)}
              />
              {t("followThrough")}
            </label>
          )}
          {tool === "notch" && (
            <label className="flex gap-2 items-center justify-between">
              {t("notchLength")}
              <input
                className={field}
                value={notchMm}
                onChange={(e) => setNotchMm(e.target.value)}
              />
            </label>
          )}
          <div className="flex flex-wrap gap-1">
            <button
              type="button"
              className={btn}
              disabled={selected.size === 0}
              onClick={keepSelected}
            >
              {t("keepSelected")}
            </button>
            <button
              type="button"
              className={btn}
              disabled={selected.size === 0}
              onClick={deleteSelected}
            >
              {t("deleteSelected")}
            </button>
            <button
              type="button"
              className={btn}
              disabled={selected.size === 0}
              onClick={straightenSelected}
            >
              {t("straightenSelected")}
            </button>
            <button
              type="button"
              className={btn}
              onClick={() => setSelected(new Set(doc.paths.map((_, i) => i)))}
            >
              {t("selectAll")}
            </button>
            <button
              type="button"
              className={btn}
              disabled={!canUndo}
              onClick={undo}
            >
              {t("undo")}
            </button>
          </div>
          <div className="flex flex-wrap gap-1">
            <button
              type="button"
              className={btn}
              disabled={doc.notches.length === 0}
              onClick={() =>
                setDoc({ ...doc, notches: doc.notches.slice(0, -1) })
              }
            >
              {t("removeLastNotch")}
            </button>
            <button
              type="button"
              className={btn}
              disabled={!g}
              onClick={() => setDoc({ ...doc, grainline: null })}
            >
              {t("removeGrainline")}
            </button>
          </div>
          {g && (
            <p className="text-gray-500">
              {t("grainInfo", {
                length: grainlineLength(g).toFixed(1),
                angle: grainlineAngle(g).toFixed(1),
              })}
            </p>
          )}
        </fieldset>
      </div>

      <div className="min-h-[24rem] border rounded-lg overflow-hidden">
        <PhotoView
          href={url}
          width={widthMm}
          height={heightMm}
          alt={t("rectifiedAlt")}
          cursor={tool === "colour" ? "copy" : "crosshair"}
          onPoint={(p, e, px) => onPoint(p, e, px)}
        >
          {(px) => (
            <g>
              {doc.paths.map((p, i) => (
                <path
                  key={i}
                  d={pathData(p)}
                  fill="none"
                  stroke={selected.has(i) ? "#16a34a" : "#dc2626"}
                  strokeWidth={selected.has(i) ? 3 : 2}
                  vectorEffect="non-scaling-stroke"
                  strokeLinejoin="round"
                />
              ))}
              {doc.notches.map((n, i) => (
                <line
                  key={i}
                  x1={n.from.x}
                  y1={n.from.y}
                  x2={n.to.x}
                  y2={n.to.y}
                  stroke="#2563eb"
                  strokeWidth={3}
                  vectorEffect="non-scaling-stroke"
                />
              ))}
              {g && (
                <line
                  x1={g.a.x}
                  y1={g.a.y}
                  x2={g.b.x}
                  y2={g.b.y}
                  stroke="#9333ea"
                  strokeWidth={3}
                  vectorEffect="non-scaling-stroke"
                />
              )}
              {first && "point" in first && (
                <circle
                  cx={first.point.x}
                  cy={first.point.y}
                  r={5 * px}
                  fill="#9333ea"
                />
              )}
              {first && "hit" in first && (
                <circle
                  cx={first.hit.point.x}
                  cy={first.hit.point.y}
                  r={5 * px}
                  fill="#f59e0b"
                />
              )}
            </g>
          )}
        </PhotoView>
      </div>
      <p className="md:col-span-2 text-xs text-gray-500">
        {t("totalLength", {
          mm: doc.paths.reduce((s, p) => s + pathLength(p), 0).toFixed(0),
        })}
      </p>
    </div>
  );
}
