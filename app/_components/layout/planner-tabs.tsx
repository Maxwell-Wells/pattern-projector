"use client";

/** Side tabs of the layout planner. */
import { ChangeEvent, ReactNode, useMemo, useState } from "react";
import { useLayout } from "@/_hooks/use-layout";
import { usePieces } from "@/_hooks/use-pieces";
import {
  LayoutInstance,
  LeftoverResult,
  PT_PER_MM,
  QuiltCut,
  YardageEstimate,
  StashResult,
  canvasWidth,
  estimateForWidth,
  flyingGeese,
  halfSquareTriangles,
  hasRepeat,
  napLocked,
  quarterSquareTriangles,
  rankSavedLayouts,
  stashCheck,
  stripsAndSubcuts,
} from "@/_lib/layout";
import {
  Piece,
  createShapePiece,
  describeShape,
  materialKey,
  setQuantity,
} from "@/_lib/pieces";
import type { CanvasMode } from "./layout-canvas";
import { usePiecesT } from "@/_components/pieces/piece-text";
import {
  LayoutT,
  activeButtonClass,
  buttonClass,
  fmtBuy,
  fmtLen,
  fromUnit,
  inputClass,
  labelClass,
  lenUnit,
  materialFromKey,
  materialLabel,
  shortName,
  toUnit,
} from "./layout-text";

function F({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className={labelClass}>
      {label}
      {children}
    </label>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-1 border-b border-gray-200 dark:border-gray-700 pb-2">
      <h3 className="font-bold text-xs uppercase tracking-wide">{title}</h3>
      {children}
    </section>
  );
}

function NumberInput({
  value,
  onChange,
  step = 1,
  min = 0,
  className = "",
}: {
  value: number;
  onChange: (v: number) => void;
  step?: number;
  min?: number;
  className?: string;
}) {
  return (
    <input
      type="number"
      className={`${inputClass} ${className}`}
      value={Number(value.toFixed(3))}
      step={step}
      min={min}
      onChange={(e) => {
        const v = parseFloat(e.target.value);
        if (Number.isFinite(v) && v >= min) onChange(v);
      }}
    />
  );
}

function instanceLabel(
  t: LayoutT,
  piece: Piece | undefined,
  inst: LayoutInstance,
): string {
  const n = piece ? shortName(piece) : "?";
  const parts = [n, `#${inst.copy + 1}`];
  if (inst.size) parts.push(inst.size);
  if (inst.mirrored) parts.push(t("mirroredShort"));
  return parts.join(" · ");
}

// ---------------------------------------------------------------------------

export function LayoutTab({
  t,
  mode,
  setMode,
  leftovers,
}: {
  t: LayoutT;
  mode: CanvasMode;
  setMode: (m: CanvasMode) => void;
  leftovers: LeftoverResult | null;
}) {
  const L = useLayout();
  const pieces = usePieces();
  const [msg, setMsg] = useState<string | null>(null);
  const u = lenUnit(L.unitOfMeasure);
  const layout = L.layout;
  const fabric = L.fabric;
  if (!layout || !fabric) return null;
  const s = L.doc.settings;
  const inst = layout.instances.find((i) => i.id === L.selectedInstance);
  const piece = inst ? L.pieceById.get(inst.pieceId) : undefined;
  const unplaced = layout.instances.filter((i) => !i.placed);
  const sizes = Array.from(
    new Set(
      pieces.pieces
        .filter((p) => p.cuts.some((c) => materialKey(c) === L.activeKey))
        .map((p) => p.size),
    ),
  );

  function nest(m: "all" | "unplaced") {
    setMsg(t("nesting"));
    setTimeout(() => {
      const r = L.runNest(m);
      setMsg(
        r.unplaced > 0
          ? t("nestPartial", { count: r.unplaced })
          : t("nestDone"),
      );
    }, 20);
  }

  function makeLeftoverPiece(i: number) {
    if (!leftovers || !L.activeKey) return;
    const r = leftovers.regions[i];
    const g = L.doc.settings.gap / 2;
    const w = r.rect.width - 2 * g;
    const h = r.rect.height - 2 * g;
    if (w < 10 || h < 10) return;
    // Rectangles have their grain along the height: height runs along the length.
    let p = createShapePiece({
      shape: { type: "rectangle", width: h, height: w },
      at: { x: 0, y: 0 },
      pieces: pieces.pieces,
      name: t("leftover.pieceName"),
    });
    const cut = p.cuts[0];
    p = setQuantity(
      { ...p, cuts: [{ ...cut, ...materialFromKey(L.activeKey) }] },
      cut.id,
      1,
    );
    L.addLayoutPieces([
      {
        piece: p,
        at: { x: r.rect.x + r.rect.width / 2, y: r.rect.y + r.rect.height / 2 },
      },
    ]);
  }

  return (
    <>
      <Section title={t("autoNest")}>
        <p className="text-xs text-gray-500">{t("autoNestHelp")}</p>
        <div className="flex flex-wrap gap-1">
          <button
            type="button"
            className={buttonClass}
            onClick={() => nest("all")}
          >
            {t("nestAll")}
          </button>
          <button
            type="button"
            className={buttonClass}
            onClick={() => nest("unplaced")}
            disabled={unplaced.length === 0}
          >
            {t("nestRest")}
          </button>
          <button
            type="button"
            className={buttonClass}
            onClick={L.undo}
            disabled={!L.canUndo}
          >
            {t("undo")}
          </button>
        </div>
        {msg && (
          <p className="text-xs font-bold" role="status">
            {msg}
          </p>
        )}
        <div className="flex gap-2">
          <F label={t("gap")}>
            <NumberInput
              value={s.gap / PT_PER_MM}
              step={0.5}
              onChange={(v) => L.setSettings({ gap: v * PT_PER_MM })}
            />
          </F>
          <F label={t("tolerance")}>
            <NumberInput
              value={s.grainTolerance}
              step={0.5}
              onChange={(v) =>
                L.setSettings({ grainTolerance: Math.min(15, v) })
              }
            />
          </F>
        </div>
        {s.grainTolerance > 0 && (
          <p className="text-xs font-bold text-amber-700">
            {t("toleranceOn", { deg: s.grainTolerance })}
          </p>
        )}
        <label className="flex gap-1 text-xs items-center">
          <input
            type="checkbox"
            checked={s.showRepeat}
            onChange={(e) => L.setSettings({ showRepeat: e.target.checked })}
          />
          {t("showRepeat")}
        </label>
        <button
          type="button"
          className={`${buttonClass} ${mode === "flaw" ? activeButtonClass : ""}`}
          onClick={() => setMode(mode === "flaw" ? "select" : "flaw")}
        >
          {t("flaws.tool")}
        </button>
      </Section>

      <Section title={t("selected")}>
        {!inst || !piece ? (
          <p className="text-xs text-gray-500">{t("selectHelp")}</p>
        ) : (
          <>
            <p className="font-bold">{instanceLabel(t, piece, inst)}</p>
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                className={buttonClass}
                onClick={() => {
                  if (napLocked(piece, fabric, L.optionsOf(piece.id)))
                    setMsg(t("napBlocked"));
                  else L.updateInstance(inst.id, { flip180: !inst.flip180 });
                }}
              >
                {t("rotate180")}
              </button>
              {!piece.onFold && (
                <button
                  type="button"
                  className={buttonClass}
                  onClick={() =>
                    L.updateInstance(inst.id, { mirrored: !inst.mirrored })
                  }
                >
                  {t("swapMirror")}
                </button>
              )}
              {piece.onFold && fabric.fold === "single" && (
                <button
                  type="button"
                  className={buttonClass}
                  onClick={() =>
                    L.updateInstance(inst.id, { unfold: !inst.unfold })
                  }
                >
                  {inst.unfold ? t("refold") : t("unfold")}
                </button>
              )}
              <button
                type="button"
                className={buttonClass}
                onClick={() =>
                  L.updateInstance(inst.id, {
                    extraRotation: inst.extraRotation - 0.5,
                  })
                }
              >
                −0.5°
              </button>
              <button
                type="button"
                className={buttonClass}
                onClick={() =>
                  L.updateInstance(inst.id, {
                    extraRotation: inst.extraRotation + 0.5,
                  })
                }
              >
                +0.5°
              </button>
              {inst.extraRotation !== 0 && (
                <button
                  type="button"
                  className={buttonClass}
                  onClick={() =>
                    L.updateInstance(inst.id, { extraRotation: 0 })
                  }
                >
                  {t("onGrain")}
                </button>
              )}
              <button
                type="button"
                className={`${buttonClass} ${inst.locked ? activeButtonClass : ""}`}
                onClick={() =>
                  L.updateInstance(inst.id, { locked: !inst.locked })
                }
              >
                {inst.locked ? t("unlock") : t("lock")}
              </button>
              <button
                type="button"
                className={buttonClass}
                onClick={() => L.updateInstance(inst.id, { placed: false })}
              >
                {t("toTray")}
              </button>
            </div>
            {inst.extraRotation !== 0 && (
              <p className="text-xs text-amber-700 font-bold">
                {t("offGrain", { deg: inst.extraRotation })}
              </p>
            )}
            <p className="text-xs text-gray-500">{t("nudgeHelp")}</p>
          </>
        )}
      </Section>

      <Section title={t("tray", { count: unplaced.length })}>
        {unplaced.length === 0 ? (
          <p className="text-xs text-gray-500">{t("trayEmpty")}</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {unplaced.map((i) => (
              <li key={i.id} className="flex items-center gap-1 text-xs">
                <span className="flex-1">
                  {instanceLabel(t, L.pieceById.get(i.pieceId), i)}
                </span>
                <button
                  type="button"
                  className={buttonClass}
                  onClick={() => {
                    if (!L.placeInstance(i.id)) setMsg(t("noRoom"));
                  }}
                >
                  {t("place")}
                </button>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title={t("production.title")}>
        <label className="flex gap-1 text-xs items-center">
          <input
            type="checkbox"
            checked={layout.production.enabled}
            onChange={(e) => L.setProduction({ enabled: e.target.checked })}
          />
          {t("production.enable")}
        </label>
        {layout.production.enabled && (
          <>
            <F label={t("production.plies")}>
              <NumberInput
                value={layout.production.plies}
                min={1}
                onChange={(v) =>
                  L.setProduction({ plies: Math.max(1, Math.floor(v)) })
                }
              />
            </F>
            {sizes.map((sz) => (
              <F
                key={sz}
                label={t("production.size", {
                  size: sz || t("production.noSize"),
                })}
              >
                <NumberInput
                  value={layout.production.sizes[sz] ?? 0}
                  onChange={(v) =>
                    L.setProduction({
                      sizes: {
                        ...layout.production.sizes,
                        [sz]: Math.floor(v),
                      },
                    })
                  }
                />
              </F>
            ))}
            <p className="text-xs">{t("production.help")}</p>
          </>
        )}
      </Section>

      <Section title={t("leftover.title")}>
        <label className="flex gap-1 text-xs items-center">
          <input
            type="checkbox"
            checked={L.showLeftovers}
            onChange={(e) => L.setShowLeftovers(e.target.checked)}
          />
          {t("leftover.show")}
        </label>
        {leftovers && (
          <>
            <p className="text-xs">
              {t("leftover.summary", {
                pct:
                  leftovers.totalArea > 0
                    ? Math.round(
                        (leftovers.wasteArea / leftovers.totalArea) * 100,
                      )
                    : 0,
                count: leftovers.regions.length,
              })}
            </p>
            <ul className="flex flex-col gap-1">
              {leftovers.regions.slice(0, 12).map((r, i) => (
                <li key={i} className="flex items-center gap-1 text-xs">
                  <span className="flex-1">
                    {fmtLen(r.rect.width, u)} × {fmtLen(r.rect.height, u)}
                  </span>
                  <button
                    type="button"
                    className={buttonClass}
                    onClick={() => makeLeftoverPiece(i)}
                  >
                    {t("leftover.make")}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </Section>
    </>
  );
}

// ---------------------------------------------------------------------------

export function PiecesTab({
  t,
  mode,
  setMode,
  matchLabel,
  setMatchLabel,
  matchAxis,
  setMatchAxis,
}: {
  t: LayoutT;
  mode: CanvasMode;
  setMode: (m: CanvasMode) => void;
  matchLabel: string;
  setMatchLabel: (s: string) => void;
  matchAxis: "length" | "width" | "both";
  setMatchAxis: (a: "length" | "width" | "both") => void;
}) {
  const L = useLayout();
  const pieces = usePieces();
  const list = pieces.pieces.filter((p) =>
    p.cuts.some((c) => materialKey(c) === L.activeKey),
  );
  const repeat = L.fabric ? hasRepeat(L.fabric) : false;
  return (
    <>
      <Section title={t("match.title")}>
        {!repeat ? (
          <p className="text-xs text-gray-500">{t("match.noRepeat")}</p>
        ) : (
          <>
            <p className="text-xs text-gray-500">{t("match.help")}</p>
            <div className="flex gap-1">
              <F label={t("match.label")}>
                <input
                  className={inputClass}
                  value={matchLabel}
                  onChange={(e) => setMatchLabel(e.target.value)}
                />
              </F>
              <F label={t("match.axis")}>
                <select
                  className={inputClass}
                  value={matchAxis}
                  onChange={(e) =>
                    setMatchAxis(e.target.value as typeof matchAxis)
                  }
                >
                  <option value="length">{t("match.axisLength")}</option>
                  <option value="width">{t("match.axisWidth")}</option>
                  <option value="both">{t("match.axisBoth")}</option>
                </select>
              </F>
            </div>
            <button
              type="button"
              className={`${buttonClass} ${mode === "matchPoint" ? activeButtonClass : ""}`}
              onClick={() =>
                setMode(mode === "matchPoint" ? "select" : "matchPoint")
              }
            >
              {t("match.add")}
            </button>
          </>
        )}
      </Section>
      {list.map((p) => {
        const o = L.optionsOf(p.id);
        return (
          <Section key={p.id} title={shortName(p)}>
            {!p.grainline && (
              <p className="text-xs font-bold text-amber-700">
                {t("noGrainline")}
              </p>
            )}
            <F label={t("grain.label")}>
              <select
                className={inputClass}
                value={o.grain}
                onChange={(e) =>
                  L.setPieceOptions(p.id, {
                    grain: e.target.value as typeof o.grain,
                  })
                }
              >
                <option value="lengthwise">{t("grain.lengthwise")}</option>
                <option value="crosswise">{t("grain.crosswise")}</option>
                <option value="bias">{t("grain.bias")}</option>
              </select>
            </F>
            <label className="flex gap-1 text-xs items-start">
              <input
                type="checkbox"
                checked={o.allowNapFlip}
                onChange={(e) =>
                  L.setPieceOptions(p.id, { allowNapFlip: e.target.checked })
                }
              />
              {t("allowNapFlip")}
            </label>
            <label className="flex gap-1 text-xs items-start">
              <input
                type="checkbox"
                checked={o.hidden}
                onChange={(e) =>
                  L.setPieceOptions(p.id, { hidden: e.target.checked })
                }
              />
              {t("hiddenPiece")}
            </label>
            {L.fabric && L.fabric.border.edge !== "none" && (
              <label className="flex gap-1 text-xs items-start">
                <input
                  type="checkbox"
                  checked={o.alignToBorder}
                  onChange={(e) =>
                    L.setPieceOptions(p.id, { alignToBorder: e.target.checked })
                  }
                />
                {t("alignToBorder")}
              </label>
            )}
            {o.matchPoints.length > 0 && (
              <ul className="text-xs">
                {o.matchPoints.map((m) => (
                  <li key={m.id} className="flex items-center gap-1">
                    ◆ {m.label} ({t(`match.axisShort.${m.axis}`)})
                    <button
                      type="button"
                      className={buttonClass}
                      aria-label={t("remove")}
                      onClick={() =>
                        L.setPieceOptions(p.id, {
                          matchPoints: o.matchPoints.filter(
                            (x) => x.id !== m.id,
                          ),
                        })
                      }
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        );
      })}
    </>
  );
}

// ---------------------------------------------------------------------------

export function CheckTab({ t }: { t: LayoutT }) {
  const L = useLayout();
  const icons = { error: "✗", warning: "!", info: "i" };
  const colors = {
    error: "border-red-600",
    warning: "border-amber-500",
    info: "border-sky-500",
  };
  const missingMaterials = L.materials.filter(
    (k) => !L.doc.layouts[k]?.fabricId,
  );
  const pt = usePiecesT();
  return (
    <>
      <p className="font-bold">
        {L.status === "green"
          ? `✓ ${t("check.green")}`
          : L.status === "amber"
            ? `! ${t("check.amber")}`
            : `✗ ${t("check.red")}`}
      </p>
      {missingMaterials.length > 0 && (
        <p className="text-xs border-l-4 border-amber-500 pl-2">
          !{" "}
          {t("check.materials", {
            materials: missingMaterials
              .map((k) => materialLabel(pt, k))
              .join(", "),
          })}
        </p>
      )}
      {L.issues.length === 0 && <p className="text-xs">{t("check.none")}</p>}
      <ul className="flex flex-col gap-1">
        {L.issues.map((i) => (
          <li
            key={i.key}
            className={`border-l-4 pl-2 text-xs ${colors[i.severity]} ${i.accepted ? "opacity-50" : ""}`}
          >
            <button
              type="button"
              className="text-left w-full"
              onClick={() =>
                i.instanceIds[0] && L.selectInstance(i.instanceIds[0])
              }
            >
              <span className="font-bold">
                {icons[i.severity]} {t(`severity.${i.severity}`)}:
              </span>{" "}
              {t(`issue.${i.code}`, i.params)}
            </button>
            {i.severity !== "info" && (
              <label className="flex gap-1 items-center">
                <input
                  type="checkbox"
                  checked={!!i.accepted}
                  onChange={(e) => L.acceptIssue(i.key, e.target.checked)}
                />
                {t("check.accept")}
              </label>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

// ---------------------------------------------------------------------------

export function EstimateTab({ t }: { t: LayoutT }) {
  const L = useLayout();
  const pieces = usePieces();
  const u = lenUnit(L.unitOfMeasure);
  const fabric = L.fabric;
  const defaults = u === "cm" ? "112, 140, 150" : "44, 54, 60";
  const [widths, setWidths] = useState(defaults);
  const [matching, setMatching] = useState(fabric ? hasRepeat(fabric) : false);
  const [rows, setRows] = useState<YardageEstimate[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [stash, setStash] = useState({
    w: u === "cm" ? 140 : 54,
    l: u === "cm" ? 130 : 50,
    fold: "lengthwise" as "lengthwise" | "single",
  });
  const [stashResult, setStashResult] = useState<StashResult | null>(null);
  if (!fabric || !L.layout) return null;
  const base = {
    pieces: pieces.pieces,
    options: L.doc.pieceOptions,
    fabric,
    settings: L.doc.settings,
    layout: L.layout,
    patternScale: pieces.patternScale,
  };

  function run() {
    const list = widths
      .split(/[,;\s]+/)
      .map(parseFloat)
      .filter((v) => v > 0);
    setBusy(true);
    setRows([]);
    let k = 0;
    const out: YardageEstimate[] = [];
    const step = () => {
      if (k >= list.length) {
        setBusy(false);
        return;
      }
      out.push(
        estimateForWidth({
          ...base,
          width: fromUnit(list[k], u),
          unit: u,
          matching,
          trials: 6,
          timeBudgetMs: 1500,
        }),
      );
      k++;
      setRows([...out]);
      setTimeout(step, 10);
    };
    setTimeout(step, 10);
  }

  function runStash() {
    setBusy(true);
    setTimeout(() => {
      setStashResult(
        stashCheck({
          ...base,
          width: fromUnit(stash.w, u),
          length: fromUnit(stash.l, u),
          fold: stash.fold,
          trials: 8,
          timeBudgetMs: 2500,
        }),
      );
      setBusy(false);
    }, 10);
  }

  const name = (id: string) => {
    const p = L.pieceById.get(id);
    return p ? shortName(p) : "?";
  };

  return (
    <>
      <Section title={t("yardage.title")}>
        <p className="text-xs text-gray-500">{t("yardage.help")}</p>
        <F label={t("yardage.widths", { unit: u })}>
          <input
            className={inputClass}
            value={widths}
            onChange={(e) => setWidths(e.target.value)}
          />
        </F>
        <label className="flex gap-1 text-xs items-center">
          <input
            type="checkbox"
            checked={matching}
            onChange={(e) => setMatching(e.target.checked)}
          />
          {t("yardage.matching")}
        </label>
        {fabric.shrinkLength > 0 && !fabric.compensateShrinkage && (
          <p className="text-xs">
            {t("yardage.prewash", { pct: fabric.shrinkLength })}
          </p>
        )}
        <button
          type="button"
          className={buttonClass}
          disabled={busy}
          onClick={run}
        >
          {t("yardage.run")}
        </button>
        {rows && rows.length > 0 && (
          <table className="text-xs w-full">
            <thead>
              <tr className="text-left">
                <th>{t("yardage.width")}</th>
                <th>{t("yardage.minimum")}</th>
                <th>{t("yardage.buy")}</th>
                <th>%</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.width}>
                  <td>{fmtLen(r.width, u, 0)}</td>
                  <td>{fmtBuy(r.minimum, u)}</td>
                  <td className="font-bold">
                    {r.unplaced.length > 0
                      ? t("yardage.tooNarrow")
                      : fmtBuy(r.buy, u)}
                  </td>
                  <td>{Math.round(r.efficiency * 100)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>
      <Section title={t("stash.title")}>
        <p className="text-xs text-gray-500">{t("stash.help")}</p>
        <div className="flex gap-1">
          <F label={t("fabric.width", { unit: u })}>
            <NumberInput
              value={stash.w}
              onChange={(v) => setStash({ ...stash, w: v })}
            />
          </F>
          <F label={t("fabric.length", { unit: u })}>
            <NumberInput
              value={stash.l}
              onChange={(v) => setStash({ ...stash, l: v })}
            />
          </F>
          <F label={t("fabric.fold")}>
            <select
              className={inputClass}
              value={stash.fold}
              onChange={(e) =>
                setStash({
                  ...stash,
                  fold: e.target.value as "lengthwise" | "single",
                })
              }
            >
              <option value="lengthwise">{t("fabric.foldLengthwise")}</option>
              <option value="single">{t("fabric.foldSingle")}</option>
            </select>
          </F>
        </div>
        <button
          type="button"
          className={buttonClass}
          disabled={busy}
          onClick={runStash}
        >
          {t("stash.run")}
        </button>
        {stashResult && (
          <div className="text-xs" role="status">
            {stashResult.fits ? (
              <p className="font-bold">
                ✓{" "}
                {t("stash.fits", { length: fmtLen(stashResult.usedLength, u) })}
              </p>
            ) : (
              <>
                <p className="font-bold">
                  ✗{" "}
                  {t("stash.noFit", {
                    pieces: stashResult.culprits.map(name).join(", "),
                    count: stashResult.unplaced.length,
                  })}
                </p>
                <p>{t("stash.suggest")}</p>
                {stashResult.otherFoldFits && (
                  <p>
                    {stash.fold === "single"
                      ? t("stash.fitsFolded")
                      : t("stash.fitsSingle")}
                  </p>
                )}
              </>
            )}
          </div>
        )}
      </Section>
    </>
  );
}

// ---------------------------------------------------------------------------

type Unit = "length" | "hst" | "qst" | "geese" | "strips";

export function QuiltTab({ t }: { t: LayoutT }) {
  const L = useLayout();
  const pieces = usePieces();
  const u = lenUnit(L.unitOfMeasure);
  const [kind, setKind] = useState<Exclude<Unit, "length">>("hst");
  const [n, setN] = useState(8);
  const [a, setA] = useState(u === "cm" ? 8 : 3);
  const [b, setB] = useState(u === "cm" ? 4 : 1.5);
  const [sa, setSa] = useState(u === "cm" ? 0.75 : 0.25);
  const [method, setMethod] = useState<"fourAtATime" | "oneAtATime">(
    "fourAtATime",
  );
  const fabric = L.fabric;
  const cuts: QuiltCut[] = useMemo(() => {
    const A = fromUnit(a, u);
    const B = fromUnit(b, u);
    const S = fromUnit(sa, u);
    switch (kind) {
      case "hst":
        return halfSquareTriangles(n, A, S, u);
      case "qst":
        return quarterSquareTriangles(n, A, S, u);
      case "geese":
        return flyingGeese(n, A, B, S, u, method);
      case "strips":
        return stripsAndSubcuts(n, A, B, S, fabric?.width ?? 0, u);
    }
  }, [kind, n, a, b, sa, u, method, fabric?.width]);

  function add() {
    if (!L.activeKey) return;
    const list: { piece: Piece; options?: { grain: "crosswise" } }[] = [];
    let all = pieces.pieces;
    for (const c of cuts) {
      const label =
        t(`quilt.cut.${c.kind}`) + (c.fabric ? ` (${c.fabric})` : "");
      let p = createShapePiece({
        shape: c.shape,
        at: { x: 0, y: 0 },
        pieces: all,
        name: label,
      });
      const cut = p.cuts[0];
      p = setQuantity(
        { ...p, cuts: [{ ...cut, ...materialFromKey(L.activeKey) }] },
        cut.id,
        c.quantity,
      );
      p = {
        ...p,
        notes: c.subCuts
          ? t("quilt.subcutNote", {
              count: c.subCuts.count,
              length: fmtLen(c.subCuts.length, u, 2),
            })
          : t("quilt.yieldNote", { count: c.yieldEach }),
      };
      all = [...all, p];
      list.push(
        c.kind === "strip"
          ? { piece: p, options: { grain: "crosswise" } }
          : { piece: p },
      );
    }
    L.addLayoutPieces(list);
  }

  return (
    <Section title={t("quilt.title")}>
      <p className="text-xs text-gray-500">{t("quilt.help")}</p>
      <F label={t("quilt.unit")}>
        <select
          className={inputClass}
          value={kind}
          onChange={(e) => setKind(e.target.value as typeof kind)}
        >
          {(["hst", "qst", "geese", "strips"] as const).map((k) => (
            <option key={k} value={k}>
              {t(`quilt.kind.${k}`)}
            </option>
          ))}
        </select>
      </F>
      <div className="flex gap-1">
        <F label={t("quilt.count")}>
          <NumberInput
            value={n}
            min={1}
            onChange={(v) => setN(Math.floor(v))}
          />
        </F>
        <F
          label={t(
            kind === "geese"
              ? "quilt.finishedW"
              : kind === "strips"
                ? "quilt.finishedW"
                : "quilt.finished",
            { unit: u },
          )}
        >
          <NumberInput value={a} step={0.125} onChange={setA} />
        </F>
        {(kind === "geese" || kind === "strips") && (
          <F
            label={t(
              kind === "strips" ? "quilt.finishedL" : "quilt.finishedH",
              { unit: u },
            )}
          >
            <NumberInput value={b} step={0.125} onChange={setB} />
          </F>
        )}
        <F label={t("quilt.sa", { unit: u })}>
          <NumberInput value={sa} step={0.125} onChange={setSa} />
        </F>
      </div>
      {kind === "geese" && (
        <F label={t("quilt.method")}>
          <select
            className={inputClass}
            value={method}
            onChange={(e) => setMethod(e.target.value as typeof method)}
          >
            <option value="fourAtATime">{t("quilt.fourAtATime")}</option>
            <option value="oneAtATime">{t("quilt.oneAtATime")}</option>
          </select>
        </F>
      )}
      {cuts.length === 0 ? (
        <p className="text-xs">{t("quilt.none")}</p>
      ) : (
        <ul className="text-xs list-disc pl-4">
          {cuts.map((c, i) => (
            <li key={i}>
              {t("quilt.line", {
                quantity: c.quantity,
                name:
                  t(`quilt.cut.${c.kind}`) + (c.fabric ? ` (${c.fabric})` : ""),
                size: describeShape(c.shape, u),
              })}
              {c.subCuts &&
                ` → ${t("quilt.subcutNote", { count: c.subCuts.count, length: fmtLen(c.subCuts.length, u, 2) })}`}
            </li>
          ))}
        </ul>
      )}
      <button
        type="button"
        className={buttonClass}
        disabled={cuts.length === 0}
        onClick={add}
      >
        {t("quilt.add")}
      </button>
    </Section>
  );
}

// ---------------------------------------------------------------------------

export function SavedTab({ t }: { t: LayoutT }) {
  const L = useLayout();
  const u = lenUnit(L.unitOfMeasure);
  const [name, setName] = useState("");
  const fabric = L.fabric;
  if (!fabric || !L.activeKey) return null;
  const ranked = rankSavedLayouts(
    L.saved,
    L.activeKey,
    fabric.width,
    fabric.fold,
    (2 * 72) / 2.54,
  );

  async function loadImage(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !fabric) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.src = url;
    await img.decode().catch(() => null);
    const scale = Math.min(1, 1600 / Math.max(img.width, img.height, 1));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.width * scale));
    c.height = Math.max(1, Math.round(img.height * scale));
    c.getContext("2d")?.drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(url);
    // Default length from the image's aspect over the canvas width.
    const length = (canvasWidth(fabric) * c.width) / c.height;
    L.setDiagram({
      dataUrl: c.toDataURL("image/jpeg", 0.8),
      length,
      opacity: 0.4,
    });
  }

  return (
    <>
      <Section title={t("saved.title")}>
        <p className="text-xs text-gray-500">
          {t("saved.help", { width: fmtLen(fabric.width, u, 0) })}
        </p>
        <div className="flex gap-1">
          <input
            className={inputClass}
            value={name}
            placeholder={t("saved.name")}
            onChange={(e) => setName(e.target.value)}
          />
          <button
            type="button"
            className={buttonClass}
            onClick={() => {
              L.saveLayout(
                name.trim() || `${fabric.name} ${fmtLen(fabric.width, u, 0)}`,
              );
              setName("");
            }}
          >
            {t("saved.save")}
          </button>
        </div>
        <ul className="flex flex-col gap-1">
          {ranked.map(({ layout: s, matches }) => (
            <li key={s.id} className="flex items-center gap-1 text-xs">
              <span className="flex-1">
                {s.name} · {fmtLen(s.fabricWidth, u, 0)} ·{" "}
                {t(
                  s.fold === "single"
                    ? "fabric.foldSingle"
                    : "fabric.foldLengthwise",
                )}
                {matches ? ` · ✓ ${t("saved.matches")}` : ""}
              </span>
              <button
                type="button"
                className={buttonClass}
                onClick={() => L.loadSaved(s.id)}
              >
                {t("saved.load")}
              </button>
              <button
                type="button"
                className={buttonClass}
                aria-label={t("remove")}
                onClick={() => L.deleteSaved(s.id)}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      </Section>
      <Section title={t("diagram.title")}>
        <p className="text-xs text-gray-500">{t("diagram.help")}</p>
        <input
          type="file"
          accept="image/*"
          onChange={loadImage}
          className="text-xs"
        />
        {L.diagram && (
          <>
            <F label={t("diagram.length", { unit: u })}>
              <NumberInput
                value={toUnit(L.diagram.length, u)}
                onChange={(v) =>
                  v > 0 &&
                  L.setDiagram({ ...L.diagram!, length: fromUnit(v, u) })
                }
              />
            </F>
            <F label={t("diagram.opacity")}>
              <input
                type="range"
                min={0.1}
                max={0.9}
                step={0.05}
                value={L.diagram.opacity}
                onChange={(e) =>
                  L.setDiagram({
                    ...L.diagram!,
                    opacity: parseFloat(e.target.value),
                  })
                }
              />
            </F>
            <button
              type="button"
              className={buttonClass}
              onClick={() => L.setDiagram(null)}
            >
              {t("diagram.remove")}
            </button>
          </>
        )}
      </Section>
    </>
  );
}
