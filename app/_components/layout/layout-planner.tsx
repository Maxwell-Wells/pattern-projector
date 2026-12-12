"use client";

/**
 * Full-screen layout planner (laptop side). The canvas on the left, tools on
 * the right. Opened from the layout panel; closing it never changes the
 * projection.
 */
import { useEffect, useMemo, useState } from "react";
import { useLayout } from "@/_hooks/use-layout";
import { usePieces } from "@/_hooks/use-pieces";
import { isEditableTarget } from "@/_hooks/use-key-down";
import {
  canvasWidth,
  geometryOf,
  leftoverRegions,
  makeShape,
} from "@/_lib/layout";
import { usePiecesT } from "@/_components/pieces/piece-text";
import LayoutCanvas, { CanvasMode } from "./layout-canvas";
import FabricEditor from "./fabric-editor";
import {
  activeButtonClass,
  buttonClass,
  materialLabel,
  useLayoutT,
} from "./layout-text";
import {
  CheckTab,
  EstimateTab,
  LayoutTab,
  PiecesTab,
  QuiltTab,
  SavedTab,
} from "./planner-tabs";

type Tab =
  | "layout"
  | "fabric"
  | "pieces"
  | "check"
  | "estimate"
  | "quilt"
  | "saved";
const TABS: Tab[] = [
  "layout",
  "fabric",
  "pieces",
  "check",
  "estimate",
  "quilt",
  "saved",
];

export default function LayoutPlanner() {
  const L = useLayout();
  const pieces = usePieces();
  const t = useLayoutT();
  const pt = usePiecesT();
  const [tab, setTab] = useState<Tab>("layout");
  const [zoomFactor, setZoomFactor] = useState(1);
  const [mode, setMode] = useState<CanvasMode>("select");
  const [matchLabel, setMatchLabel] = useState("A");
  const [matchAxis, setMatchAxis] = useState<"length" | "width" | "both">(
    "length",
  );
  const [viewport, setViewport] = useState({ w: 1000, h: 600 });

  useEffect(() => {
    const onResize = () =>
      setViewport({ w: window.innerWidth, h: window.innerHeight });
    onResize();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Keyboard: arrows nudge the selected instance (1 mm, Shift 10 mm), Escape
  // leaves a tool, Delete sends it back to the tray. Captured here so the
  // projection behind the planner never moves.
  useEffect(() => {
    if (!L.plannerOpen) return;
    function onKey(e: KeyboardEvent) {
      if (isEditableTarget(e.target)) return;
      const inst = L.layout?.instances.find((i) => i.id === L.selectedInstance);
      const step = (e.shiftKey ? 10 : 1) * (72 / 25.4);
      const d: Record<string, [number, number]> = {
        ArrowLeft: [-step, 0],
        ArrowRight: [step, 0],
        ArrowUp: [0, -step],
        ArrowDown: [0, step],
      };
      if (e.key === "Escape") {
        e.stopPropagation();
        if (mode !== "select") setMode("select");
        else L.setPlannerOpen(false);
        return;
      }
      if (!inst) return;
      const v = d[e.key];
      if (v && !inst.locked) {
        e.preventDefault();
        e.stopPropagation();
        L.moveInstance(inst.id, inst.x + v[0], inst.y + v[1]);
      } else if (e.key === "Delete") {
        e.stopPropagation();
        L.updateInstance(inst.id, { placed: false });
      }
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [L, mode]);

  const leftovers = useMemo(() => {
    if (!L.showLeftovers || !L.layout || !L.ctx || !L.fabric || !L.stats)
      return null;
    const shapes = L.layout.instances
      .filter((i) => i.placed)
      .map((i) => L.ctx && geometryOf(L.ctx, i))
      .filter(Boolean)
      .map((g) => g!.shape);
    // Flaws to avoid are not usable leftovers.
    for (const f of L.fabric.flaws) {
      if (f.severity !== "avoid") continue;
      const poly = Array.from({ length: 12 }, (_, k) => ({
        x: f.x + f.radius * Math.cos((k * Math.PI) / 6),
        y: f.y + f.radius * Math.sin((k * Math.PI) / 6),
      }));
      shapes.push(makeShape([poly]));
    }
    const minSide = (5 * 72) / 2.54;
    return leftoverRegions(shapes, L.stats.usedLength, canvasWidth(L.fabric), {
      gap: L.doc.settings.gap,
      minArea: minSide * minSide,
    });
  }, [L.showLeftovers, L.layout, L.ctx, L.fabric, L.stats, L.doc.settings.gap]);

  if (!L.plannerOpen) return null;

  const canvasH = Math.max(200, viewport.h - 140);
  const fitZoom = L.fabric ? canvasH / (canvasWidth(L.fabric) * 1.25) : 1;
  const zoom = fitZoom * zoomFactor;

  return (
    <div
      className="fixed inset-0 z-[200] bg-white dark:bg-black dark:text-white flex flex-col text-sm"
      role="dialog"
      aria-label={t("plannerTitle")}
    >
      <header className="flex flex-wrap items-center gap-2 p-2 border-b border-gray-300 dark:border-gray-700">
        <h2 className="font-bold mr-2">{t("plannerTitle")}</h2>
        <span className="text-xs">{t("material")}</span>
        {L.materials.map((k) => (
          <button
            key={k}
            type="button"
            className={`${buttonClass} ${k === L.activeKey ? activeButtonClass : ""}`}
            onClick={() => L.setActiveMaterial(k)}
          >
            {materialLabel(pt, k)}
          </button>
        ))}
        <span className="flex-1" />
        {L.stats && (
          <span className="text-xs">
            {t("statsLine", {
              placed: L.stats.placed,
              total: L.stats.total,
              eff: Math.round(L.stats.efficiency * 100),
            })}
          </span>
        )}
        <button
          type="button"
          className={buttonClass}
          onClick={() => setZoomFactor((z) => z / 1.25)}
          aria-label={t("zoomOut")}
        >
          −
        </button>
        <button
          type="button"
          className={buttonClass}
          onClick={() => setZoomFactor(1)}
        >
          {t("zoomFit")}
        </button>
        <button
          type="button"
          className={buttonClass}
          onClick={() => setZoomFactor((z) => z * 1.25)}
          aria-label={t("zoomIn")}
        >
          +
        </button>
        <button
          type="button"
          className={buttonClass}
          onClick={() => L.setPlannerOpen(false)}
        >
          {t("close")}
        </button>
      </header>
      {pieces.pieces.length === 0 ? (
        <p className="p-4">{t("noPieces")}</p>
      ) : (
        <div className="flex flex-1 min-h-0">
          <div className="flex-1 overflow-auto p-2 text-gray-800 dark:text-gray-200">
            {!L.fabric ? (
              <div className="max-w-md">
                <p className="mb-2">{t("chooseFabric")}</p>
                <FabricEditor t={t} />
              </div>
            ) : (
              <>
                {mode !== "select" && (
                  <p className="text-xs font-bold mb-1">
                    {mode === "flaw"
                      ? t("flaws.toolHelp")
                      : t("match.toolHelp")}
                  </p>
                )}
                <LayoutCanvas
                  t={t}
                  zoom={zoom}
                  mode={mode}
                  leftovers={leftovers?.regions ?? null}
                  onMatchPoint={(pieceId, local) => {
                    const o = L.optionsOf(pieceId);
                    L.setPieceOptions(pieceId, {
                      matchPoints: [
                        ...o.matchPoints,
                        {
                          id: `${Date.now().toString(36)}${o.matchPoints.length}`,
                          x: local.x,
                          y: local.y,
                          label: matchLabel,
                          axis: matchAxis,
                        },
                      ],
                    });
                    setMode("select");
                  }}
                />
              </>
            )}
          </div>
          <aside className="w-96 border-l border-gray-300 dark:border-gray-700 flex flex-col min-h-0">
            <nav className="flex flex-wrap gap-1 p-1 border-b border-gray-300 dark:border-gray-700">
              {TABS.map((x) => (
                <button
                  key={x}
                  type="button"
                  className={`px-2 py-1 text-xs ${tab === x ? "border-b-2 border-purple-600 font-bold" : ""}`}
                  onClick={() => setTab(x)}
                >
                  {t(`tab.${x}`)}
                  {x === "check" && L.fabric && (
                    <span className="ml-1">
                      {L.status === "green"
                        ? "✓"
                        : L.status === "amber"
                          ? "!"
                          : "✗"}
                    </span>
                  )}
                </button>
              ))}
            </nav>
            <div className="flex-1 overflow-y-auto p-2 flex flex-col gap-2">
              {tab === "fabric" && <FabricEditor t={t} />}
              {tab !== "fabric" && !L.fabric && <p>{t("chooseFabric")}</p>}
              {L.fabric && tab === "layout" && (
                <LayoutTab
                  t={t}
                  mode={mode}
                  setMode={setMode}
                  leftovers={leftovers}
                />
              )}
              {L.fabric && tab === "pieces" && (
                <PiecesTab
                  t={t}
                  mode={mode}
                  setMode={setMode}
                  matchLabel={matchLabel}
                  setMatchLabel={setMatchLabel}
                  matchAxis={matchAxis}
                  setMatchAxis={setMatchAxis}
                />
              )}
              {L.fabric && tab === "check" && <CheckTab t={t} />}
              {L.fabric && tab === "estimate" && <EstimateTab t={t} />}
              {L.fabric && tab === "quilt" && <QuiltTab t={t} />}
              {L.fabric && tab === "saved" && <SavedTab t={t} />}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
