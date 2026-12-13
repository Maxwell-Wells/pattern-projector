"use client";

/**
 * Side-menu panel for pattern pieces: creation tools (IMP-10), piece list in
 * cutting order with the metadata editor (IMP-09), cutting list with cut
 * tracking (PRJ-04, TRK-01), dimension-only pieces (IMP-08) and display
 * settings (DISP-05/06/07).
 */
import { ChangeEvent, ReactNode, useState } from "react";
import { usePieces } from "@/_hooks/use-pieces";
import {
  CutRequirement,
  MATERIALS,
  Material,
  MirrorRule,
  Nap,
  Piece,
  ShapeSpec,
  buildCuttingList,
  cutCount,
  describeShape,
  duplicatePiece,
  fromPt,
  isMirroredCopy,
  layoutLineToPiece,
  newCutRequirement,
  pieceCutTotals,
  progress,
  reshapePiece,
  setQuantity,
  toPt,
  validateShape,
  waistRadius,
} from "@/_lib/pieces";
import { CM } from "@/_lib/unit";
import MarkingPanel from "./marking-panel";
import { materialName, pieceTitle, usePiecesT, PiecesT } from "./piece-text";
import { AllowancePanel, DerivePanel, TruingPanel } from "./seam-panel";
import AlterPanel from "./alter/alter-panel";
import SizingPanel from "./alter/sizing-panel";
import { useOptionalNiche } from "@/_hooks/use-niche";
import { matchesPerformer } from "@/_lib/niche";
import { useCutAgain } from "@/_components/niche/costume-section";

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

type Tab =
  | "pieces"
  | "cutting"
  | "shape"
  | "allowance"
  | "derive"
  | "true"
  | "marks"
  | "alter"
  | "sizing"
  | "display";
const TABS: Tab[] = [
  "pieces",
  "cutting",
  "shape",
  "allowance",
  "derive",
  "true",
  "marks",
  "alter",
  "sizing",
  "display",
];

export default function PiecesPanel() {
  const pieces = usePieces();
  const t = usePiecesT();
  const [tab, setTab] = useState<Tab>("pieces");
  const { tool, setTool, selected, message, state } = pieces;

  const tools: { id: typeof tool; label: string; help: string }[] = [
    { id: "polygon", label: t("tool.polygon"), help: t("tool.polygonHelp") },
    {
      id: "autodetect",
      label: t("tool.autodetect"),
      help: t("tool.autodetectHelp"),
    },
    { id: "grain", label: t("tool.grain"), help: t("tool.grainHelp") },
    { id: "fold", label: t("tool.fold"), help: t("tool.foldHelp") },
  ];
  const current = tools.find((x) => x.id === tool);

  return (
    <menu
      className={`flex flex-col gap-2 p-2 ${tab === "alter" || tab === "sizing" ? "w-[26rem]" : "w-80"} max-h-[calc(100vh-4rem)] overflow-y-auto items-stretch bg-white dark:bg-black border-b border-r border-gray-200 dark:border-gray-700 text-sm`}
    >
      <h2 className="font-bold">{t("title")}</h2>
      <div className="flex flex-wrap gap-1">
        {tools.map((x) => (
          <button
            key={x.id}
            type="button"
            className={`${buttonClass} ${tool === x.id ? activeButtonClass : ""}`}
            onClick={() => setTool(tool === x.id ? "select" : x.id)}
            disabled={(x.id === "grain" || x.id === "fold") && !selected}
          >
            {x.label}
          </button>
        ))}
      </div>
      {current && (
        <p className="text-xs text-gray-600 dark:text-gray-300">
          {current.help}
        </p>
      )}
      {message && (
        <p className="text-xs font-bold">{t(`message.${message}`)}</p>
      )}
      {pieces.storageError && (
        <p className="text-xs font-bold text-red-600">{t("storageError")}</p>
      )}
      {state.lastDeleted && (
        <p className="flex items-center gap-2 text-xs">
          {t("deleted", { name: pieceTitle(t, state.lastDeleted.piece) })}
          <button
            type="button"
            className={buttonClass}
            onClick={() => pieces.dispatch({ type: "undoRemove" })}
          >
            {t("undo")}
          </button>
        </p>
      )}
      <div className="flex flex-wrap gap-x-1 border-b border-gray-300 dark:border-gray-700">
        {TABS.map((x) => (
          <button
            key={x}
            type="button"
            className={`px-2 py-1 text-sm ${tab === x ? "border-b-2 border-purple-600 font-bold" : ""}`}
            onClick={() => setTab(x)}
          >
            {t(`tab.${x}`)}
          </button>
        ))}
      </div>
      {tab === "pieces" && <PieceList t={t} />}
      {tab === "cutting" && <CuttingList t={t} />}
      {tab === "shape" && <ShapeForm t={t} onAdded={() => setTab("pieces")} />}
      {tab === "allowance" && <AllowancePanel t={t} />}
      {tab === "derive" && <DerivePanel t={t} />}
      {tab === "true" && <TruingPanel t={t} />}
      {tab === "marks" && <MarkingPanel />}
      {tab === "display" && <DisplaySettingsForm t={t} />}
      {tab === "alter" && <AlterPanel t={t} />}
      {tab === "sizing" && <SizingPanel t={t} />}
    </menu>
  );
}

function PieceList({ t }: { t: PiecesT }) {
  const pieces = usePieces();
  const niche = useOptionalNiche();
  const cutAgain = useCutAgain();
  const { selected } = pieces;
  const costume = niche?.settings.modes.costume === true;
  if (pieces.pieces.length === 0) {
    return (
      <p className="text-xs text-gray-600 dark:text-gray-300">{t("empty")}</p>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <ol className="flex flex-col gap-0.5">
        {pieces.pieces.map((p, i) => {
          const { cut, total } = pieceCutTotals(p);
          if (
            costume &&
            !matchesPerformer(p, niche?.doc.performerFilter ?? null)
          )
            return null;
          return (
            <li
              key={p.id}
              className={`flex items-center gap-1 rounded px-1 ${p.id === selected?.id ? "bg-purple-100 dark:bg-purple-900" : ""}`}
            >
              <button
                type="button"
                className="flex-1 text-left truncate"
                onClick={() => pieces.select(p.id)}
              >
                {pieceTitle(t, p)}
                {!p.grainline && <span title={t("noGrainline")}> ⚠</span>}
                {costume && p.niche?.performer && (
                  <span className="text-xs"> · {p.niche.performer}</span>
                )}
              </button>
              {costume && (
                <button
                  type="button"
                  className={buttonClass}
                  title={t("cutAgainTitle")}
                  onClick={() => cutAgain(p.id)}
                >
                  {t("cutAgain")}
                </button>
              )}
              <span className="text-xs tabular-nums">
                {cut}/{total}
              </span>
              <button
                type="button"
                className={buttonClass}
                aria-label={t("moveUp")}
                disabled={i === 0}
                onClick={() =>
                  pieces.dispatch({ type: "reorder", id: p.id, delta: -1 })
                }
              >
                ↑
              </button>
              <button
                type="button"
                className={buttonClass}
                aria-label={t("moveDown")}
                disabled={i === pieces.pieces.length - 1}
                onClick={() =>
                  pieces.dispatch({ type: "reorder", id: p.id, delta: 1 })
                }
              >
                ↓
              </button>
            </li>
          );
        })}
      </ol>
      {selected && <PieceEditor key={selected.id} t={t} piece={selected} />}
    </div>
  );
}

function PieceEditor({ t, piece }: { t: PiecesT; piece: Piece }) {
  const pieces = usePieces();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const patch = (p: Partial<Piece>) => pieces.patchPiece(piece.id, p);
  const update = (f: (p: Piece) => Piece) => pieces.updatePiece(piece.id, f);
  const updateCut = (cutId: string, c: Partial<CutRequirement>) =>
    update((p) => ({
      ...p,
      cuts: p.cuts.map((x) => (x.id === cutId ? { ...x, ...c } : x)),
    }));
  const { lines, selected: lineIndex } = pieces.lineTool;
  const line = lineIndex >= 0 ? lines[lineIndex] : null;
  const unit = pieces.unitOfMeasure === CM ? "cm" : "in";
  const layoutStale =
    piece.source.kind === "raster" &&
    piece.source.layoutSignature !== pieces.layoutSignature;

  return (
    <div className="flex flex-col gap-2 border-t border-gray-300 dark:border-gray-700 pt-2">
      <div className="flex gap-2">
        <div className="w-16">
          <Field label={t("number")}>
            <input
              className={inputClass}
              value={piece.number}
              onChange={(e) => patch({ number: e.target.value })}
            />
          </Field>
        </div>
        <Field label={t("name")}>
          <input
            className={inputClass}
            value={piece.name}
            placeholder={t("untitled")}
            onChange={(e) => patch({ name: e.target.value })}
          />
        </Field>
        <div className="w-16">
          <Field label={t("size")}>
            <input
              className={inputClass}
              value={piece.size}
              onChange={(e) => patch({ size: e.target.value })}
            />
          </Field>
        </div>
      </div>

      {piece.source.kind === "shape" && (
        <ShapeDimensions
          t={t}
          shape={piece.source.shape}
          unit={unit}
          onChange={(shape) => update((p) => reshapePiece(p, shape))}
        />
      )}
      {layoutStale && (
        <p className="text-xs font-bold">
          ⚠ {t("layoutChangedHelp")}{" "}
          <button
            type="button"
            className={buttonClass}
            onClick={() =>
              update((p) =>
                p.source.kind === "raster"
                  ? {
                      ...p,
                      source: {
                        ...p.source,
                        layoutSignature: pieces.layoutSignature,
                      },
                    }
                  : p,
              )
            }
          >
            {t("keepLayout")}
          </button>
        </p>
      )}

      <fieldset className="flex flex-col gap-1">
        <legend className="text-xs font-bold">{t("cuts")}</legend>
        {piece.cuts.map((c) => (
          <div
            key={c.id}
            className="flex flex-col gap-1 rounded border border-gray-300 dark:border-gray-700 p-1"
          >
            <div className="flex gap-1">
              <select
                className={inputClass}
                aria-label={t("material.label")}
                value={c.material}
                onChange={(e) =>
                  updateCut(c.id, { material: e.target.value as Material })
                }
              >
                {MATERIALS.map((m) => (
                  <option key={m} value={m}>
                    {t(`material.${m}`)}
                  </option>
                ))}
              </select>
              <input
                className={`${inputClass} !w-14`}
                type="number"
                min={1}
                max={99}
                aria-label={t("quantity")}
                value={c.quantity}
                onChange={(e) =>
                  update((p) => setQuantity(p, c.id, Number(e.target.value)))
                }
              />
              <select
                className={inputClass}
                aria-label={t("mirrorRule")}
                value={c.mirrorRule}
                onChange={(e) =>
                  updateCut(c.id, { mirrorRule: e.target.value as MirrorRule })
                }
              >
                <option value={MirrorRule.Pair}>{t("pair")}</option>
                <option value={MirrorRule.Identical}>{t("identical")}</option>
              </select>
              {piece.cuts.length > 1 && (
                <button
                  type="button"
                  className={buttonClass}
                  aria-label={t("removeCut")}
                  disabled={cutCount(c) > 0}
                  title={
                    cutCount(c) > 0 ? t("removeCutBlocked") : t("removeCut")
                  }
                  onClick={() =>
                    update((p) => ({
                      ...p,
                      cuts: p.cuts.filter((x) => x.id !== c.id),
                    }))
                  }
                >
                  ×
                </button>
              )}
            </div>
            {c.material === Material.Custom && (
              <input
                className={inputClass}
                placeholder={t("customMaterial")}
                value={c.customMaterial ?? ""}
                onChange={(e) =>
                  updateCut(c.id, { customMaterial: e.target.value })
                }
              />
            )}
            <CopyChecks t={t} piece={piece} cut={c} />
          </div>
        ))}
        <button
          type="button"
          className={buttonClass}
          onClick={() =>
            update((p) => ({
              ...p,
              cuts: [
                ...p.cuts,
                newCutRequirement({ material: Material.Interfacing }),
              ],
            }))
          }
        >
          {t("addCut")}
        </button>
      </fieldset>

      <fieldset className="flex flex-col gap-1">
        <legend className="text-xs font-bold">{t("grainAndFold")}</legend>
        <p className="text-xs">
          {piece.grainline ? t("grainSet") : `⚠ ${t("noGrainlineHelp")}`}
        </p>
        <div className="flex flex-wrap gap-1">
          <button
            type="button"
            className={buttonClass}
            onClick={() => pieces.setTool("grain")}
          >
            {t("tool.grain")}
          </button>
          <button
            type="button"
            className={buttonClass}
            disabled={!line}
            title={line ? undefined : t("noLineSelected")}
            onClick={() =>
              line &&
              patch({
                grainline: layoutLineToPiece(line, piece, pieces.patternScale),
              })
            }
          >
            {t("lineAsGrain")}
          </button>
          {piece.grainline && (
            <button
              type="button"
              className={buttonClass}
              onClick={() =>
                piece.grainline &&
                patch({ grainline: [piece.grainline[1], piece.grainline[0]] })
              }
            >
              {t("reverseGrain")}
            </button>
          )}
        </div>
        <Field label={t("nap")}>
          <select
            className={inputClass}
            value={piece.nap}
            onChange={(e) => patch({ nap: e.target.value as Nap })}
          >
            <option value={Nap.Any}>{t("napAny")}</option>
            <option value={Nap.OneWay}>{t("napOneWay")}</option>
          </select>
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={piece.onFold}
            onChange={(e) => patch({ onFold: e.target.checked })}
          />
          {t("onFoldLabel")}
        </label>
        {piece.onFold && (
          <div className="flex flex-wrap gap-1">
            {!piece.foldLine && (
              <span className="text-xs">⚠ {t("noFoldLine")}</span>
            )}
            <button
              type="button"
              className={buttonClass}
              onClick={() => pieces.setTool("fold")}
            >
              {t("tool.fold")}
            </button>
            <button
              type="button"
              className={buttonClass}
              disabled={!line}
              onClick={() =>
                line &&
                patch({
                  foldLine: layoutLineToPiece(line, piece, pieces.patternScale),
                })
              }
            >
              {t("lineAsFold")}
            </button>
          </div>
        )}
      </fieldset>

      <Field label={t("notes")}>
        <textarea
          className={inputClass}
          rows={2}
          value={piece.notes}
          onChange={(e) => patch({ notes: e.target.value })}
        />
      </Field>

      <div className="flex flex-wrap gap-1">
        <button
          type="button"
          className={buttonClass}
          onClick={() => pieces.bringToCenter(piece.id)}
        >
          {t("bringToCenter")}
        </button>
        <button
          type="button"
          className={buttonClass}
          onClick={() =>
            pieces.addPiece(
              duplicatePiece(piece, pieces.pieces, { x: 18, y: 18 }),
            )
          }
        >
          {t("duplicate")}
        </button>
        {confirmDelete ? (
          <>
            <button
              type="button"
              className={`${buttonClass} !border-red-600 text-red-600`}
              onClick={() => pieces.removePiece(piece.id)}
            >
              {t("confirmDelete")}
            </button>
            <button
              type="button"
              className={buttonClass}
              onClick={() => setConfirmDelete(false)}
            >
              {t("cancel")}
            </button>
          </>
        ) : (
          <button
            type="button"
            className={buttonClass}
            onClick={() => setConfirmDelete(true)}
          >
            {t("delete")}
          </button>
        )}
      </div>
    </div>
  );
}

/** Edit the measurements of a dimension-only piece in place. */
function ShapeDimensions({
  t,
  shape,
  unit,
  onChange,
}: {
  t: PiecesT;
  shape: ShapeSpec;
  unit: "in" | "cm";
  onChange: (s: ShapeSpec) => void;
}) {
  const fields: [string, string][] = (() => {
    switch (shape.type) {
      case "rectangle":
        return [
          ["width", t("shape.width")],
          ["height", t("shape.height")],
        ];
      case "strip":
        return [
          ["width", t("shape.stripWidth")],
          ["length", t("shape.length")],
        ];
      case "circle":
        return [["radius", t("shape.radius")]];
      case "ring":
        return [
          ["innerRadius", t("shape.waistRadius")],
          ["length", t("shape.skirtLength")],
        ];
    }
  })();
  return (
    <div className="flex flex-col gap-1">
      <p className="text-xs">
        {t("dimensions")}: {describeShape(shape, unit)}
      </p>
      <div className="flex gap-2">
        {fields.map(([key, label]) => (
          <Field key={key} label={`${label} (${unit})`}>
            <input
              className={inputClass}
              type="number"
              min={0}
              step={unit === "cm" ? 0.1 : 0.125}
              defaultValue={Number(
                fromPt(
                  (shape as unknown as Record<string, number>)[key],
                  unit,
                ).toFixed(3),
              )}
              onChange={(e) => {
                const next = {
                  ...shape,
                  [key]: toPt(Number(e.target.value), unit),
                } as ShapeSpec;
                if (validateShape(next)) onChange(next);
              }}
            />
          </Field>
        ))}
      </div>
    </div>
  );
}

function CopyChecks({
  t,
  piece,
  cut,
}: {
  t: PiecesT;
  piece: Piece;
  cut: CutRequirement;
}) {
  const pieces = usePieces();
  return (
    <div className="flex flex-wrap gap-2 text-xs items-center">
      <span>{t("cutStatus")}</span>
      {cut.cutAt.map((at, i) => (
        <label
          key={i}
          className="flex items-center gap-0.5"
          title={at ? new Date(at).toLocaleString() : undefined}
        >
          <input
            type="checkbox"
            checked={at !== null}
            onChange={(e) =>
              pieces.dispatch({
                type: "setCopyCut",
                id: piece.id,
                cutId: cut.id,
                index: i,
                cut: e.target.checked,
                now: Date.now(),
              })
            }
          />
          {i + 1}
          {isMirroredCopy(cut, i) ? ` (${t("mirrorShort")})` : ""}
        </label>
      ))}
    </div>
  );
}

function CuttingList({ t }: { t: PiecesT }) {
  const pieces = usePieces();
  const groups = buildCuttingList(pieces.pieces);
  const all = progress(pieces.pieces);
  const active = pieces.state.activeMaterial;
  if (groups.length === 0) {
    return (
      <p className="text-xs text-gray-600 dark:text-gray-300">{t("empty")}</p>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <Field label={t("cuttingIn")}>
        <select
          className={inputClass}
          value={active ?? ""}
          onChange={(e) =>
            pieces.dispatch({
              type: "activeMaterial",
              key: e.target.value || null,
            })
          }
        >
          <option value="">
            {t("allMaterials", { cut: all.cut, total: all.total })}
          </option>
          {groups.map((g) => (
            <option key={g.key} value={g.key}>
              {materialName(t, g)} ({g.cut}/{g.total})
            </option>
          ))}
        </select>
      </Field>
      {groups.map((g) => (
        <section
          key={g.key}
          className={active && active !== g.key ? "opacity-50" : ""}
        >
          <h3 className="font-bold flex justify-between">
            <span>{materialName(t, g)}</span>
            <span className="tabular-nums">
              {g.cut}/{g.total}
            </span>
          </h3>
          <table className="w-full text-xs">
            <tbody>
              {g.entries.map((e) => {
                const piece = pieces.pieces.find((p) => p.id === e.pieceId)!;
                const cut = piece.cuts.find((c) => c.id === e.cutId)!;
                return (
                  <tr
                    key={e.cutId}
                    className={
                      e.pieceId === pieces.state.selectedId
                        ? "bg-purple-100 dark:bg-purple-900"
                        : ""
                    }
                  >
                    <td className="py-0.5">
                      <button
                        type="button"
                        className="text-left"
                        onClick={() => pieces.select(e.pieceId)}
                      >
                        {pieceTitle(t, piece)}
                        {e.size && ` (${e.size})`}
                        {!e.hasGrainline && " ⚠"}
                      </button>
                    </td>
                    <td>
                      {t("cutN", { quantity: e.quantity })}
                      {e.quantity > 1 &&
                        ` ${e.mirrorRule === MirrorRule.Pair ? t("pair") : t("identical")}`}
                      {e.onFold && `, ${t("onFold")}`}
                    </td>
                    <td className="text-right">
                      <CopyChecks t={t} piece={piece} cut={cut} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      ))}
      <button
        type="button"
        className={buttonClass}
        onClick={() => {
          const text = groups
            .map(
              (g) =>
                `${materialName(t, g)} (${g.cut}/${g.total})\n` +
                g.entries
                  .map((e) => {
                    const p = pieces.pieces.find((x) => x.id === e.pieceId)!;
                    const c = p.cuts.find((x) => x.id === e.cutId)!;
                    return `  ${pieceTitle(t, p)}${e.size ? ` (${e.size})` : ""}: ${t("cutN", { quantity: e.quantity })}${e.quantity > 1 ? ` ${e.mirrorRule === MirrorRule.Pair ? t("pair") : t("identical")}` : ""}${e.onFold ? `, ${t("onFold")}` : ""} [${cutCount(c)}/${e.quantity}]`;
                  })
                  .join("\n"),
            )
            .join("\n\n");
          navigator.clipboard?.writeText(text);
          pieces.setMessage("copied");
        }}
      >
        {t("copyList")}
      </button>
    </div>
  );
}

type ShapeType = ShapeSpec["type"];

function ShapeForm({ t, onAdded }: { t: PiecesT; onAdded: () => void }) {
  const pieces = usePieces();
  const unit = pieces.unitOfMeasure === CM ? "cm" : "in";
  const [type, setType] = useState<ShapeType>("rectangle");
  const [name, setName] = useState("");
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [bias, setBias] = useState(false);
  const [sweep, setSweep] = useState<360 | 180 | 90>(360);
  const [fromWaist, setFromWaist] = useState(true);
  const [onFold, setOnFold] = useState(false);
  const [quantity, setQty] = useState("1");
  const [material, setMaterial] = useState<Material>(Material.Shell);

  const n = (s: string) => toPt(Number(s.replace(",", ".")), unit);
  let spec: ShapeSpec;
  switch (type) {
    case "rectangle":
      spec = { type, width: n(a), height: n(b) };
      break;
    case "strip":
      spec = { type, width: n(a), length: n(b), bias };
      break;
    case "circle":
      spec = { type, radius: n(a) };
      break;
    case "ring":
      spec = {
        type,
        innerRadius: fromWaist ? waistRadius(n(a), sweep) : n(a),
        length: n(b),
        sweep,
      };
      break;
  }
  const valid = validateShape(spec);
  const labels: Record<ShapeType, [string, string | null]> = {
    rectangle: [t("shape.width"), t("shape.height")],
    strip: [t("shape.stripWidth"), t("shape.length")],
    circle: [t("shape.radius"), null],
    ring: [
      fromWaist ? t("shape.waist") : t("shape.waistRadius"),
      t("shape.skirtLength"),
    ],
  };
  const onNum =
    (set: (s: string) => void) => (e: ChangeEvent<HTMLInputElement>) =>
      set(e.target.value);

  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs text-gray-600 dark:text-gray-300">
        {t("shape.help")}
      </p>
      <Field label={t("shape.type")}>
        <select
          className={inputClass}
          value={type}
          onChange={(e) => setType(e.target.value as ShapeType)}
        >
          {(["rectangle", "strip", "circle", "ring"] as ShapeType[]).map(
            (x) => (
              <option key={x} value={x}>
                {t(`shape.${x}`)}
              </option>
            ),
          )}
        </select>
      </Field>
      <Field label={t("name")}>
        <input
          className={inputClass}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </Field>
      <div className="flex gap-2">
        <Field label={`${labels[type][0]} (${unit})`}>
          <input
            className={inputClass}
            inputMode="decimal"
            value={a}
            onChange={onNum(setA)}
          />
        </Field>
        {labels[type][1] && (
          <Field label={`${labels[type][1]} (${unit})`}>
            <input
              className={inputClass}
              inputMode="decimal"
              value={b}
              onChange={onNum(setB)}
            />
          </Field>
        )}
      </div>
      {type === "strip" && (
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={bias}
            onChange={(e) => setBias(e.target.checked)}
          />
          {t("shape.bias")}
        </label>
      )}
      {type === "ring" && (
        <>
          <Field label={t("shape.sweep")}>
            <select
              className={inputClass}
              value={sweep}
              onChange={(e) =>
                setSweep(Number(e.target.value) as 360 | 180 | 90)
              }
            >
              <option value={360}>{t("shape.full")}</option>
              <option value={180}>{t("shape.half")}</option>
              <option value={90}>{t("shape.quarter")}</option>
            </select>
          </Field>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={fromWaist}
              onChange={(e) => setFromWaist(e.target.checked)}
            />
            {t("shape.fromWaist")}
          </label>
          {valid && spec.type === "ring" && (
            <p className="text-xs">
              {t("shape.radiusResult", {
                radius: fromPt(spec.innerRadius, unit).toFixed(
                  unit === "cm" ? 1 : 2,
                ),
                unit,
              })}
            </p>
          )}
        </>
      )}
      <div className="flex gap-2">
        <Field label={t("material.label")}>
          <select
            className={inputClass}
            value={material}
            onChange={(e) => setMaterial(e.target.value as Material)}
          >
            {MATERIALS.map((m) => (
              <option key={m} value={m}>
                {t(`material.${m}`)}
              </option>
            ))}
          </select>
        </Field>
        <div className="w-20">
          <Field label={t("quantity")}>
            <input
              className={inputClass}
              type="number"
              min={1}
              value={quantity}
              onChange={onNum(setQty)}
            />
          </Field>
        </div>
      </div>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={onFold}
          onChange={(e) => setOnFold(e.target.checked)}
        />
        {t("onFoldLabel")}
      </label>
      <button
        type="button"
        className={`${buttonClass} ${valid ? activeButtonClass : ""}`}
        disabled={!valid}
        onClick={() => {
          pieces.addShape(spec, {
            name,
            material,
            quantity: Number(quantity) || 1,
            onFold,
          });
          setA("");
          setB("");
          setName("");
          onAdded();
        }}
      >
        {t("shape.add")}
      </button>
    </div>
  );
}

function DisplaySettingsForm({ t }: { t: PiecesT }) {
  const { settings, setSettings, unitOfMeasure } = usePieces();
  const unit = unitOfMeasure === CM ? "cm" : "in";
  const inUnit = (inches: number) => (unit === "cm" ? inches * 2.54 : inches);
  const toInches = (v: number) => (unit === "cm" ? v / 2.54 : v);
  return (
    <div className="flex flex-col gap-2">
      <Field label={t("settings.sourcePage")}>
        <select
          className={inputClass}
          value={settings.sourcePage}
          onChange={(e) =>
            setSettings({
              sourcePage: e.target.value as typeof settings.sourcePage,
            })
          }
        >
          <option value="hide">{t("settings.hide")}</option>
          <option value="faint">{t("settings.faint")}</option>
          <option value="show">{t("settings.show")}</option>
        </select>
      </Field>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={settings.showLabels}
          onChange={(e) => setSettings({ showLabels: e.target.checked })}
        />
        {t("settings.showLabels")}
      </label>
      <Field label={`${t("settings.labelSize")} (${unit})`}>
        <input
          className={inputClass}
          type="number"
          step={0.1}
          min={0.2}
          value={Number(inUnit(settings.labelSize).toFixed(2))}
          onChange={(e) =>
            setSettings({
              labelSize: Math.max(0.2, toInches(Number(e.target.value))),
            })
          }
        />
      </Field>
      <Field label={t("settings.labelOrientation")}>
        <select
          className={inputClass}
          value={settings.labelOrientation}
          onChange={(e) =>
            setSettings({
              labelOrientation: e.target
                .value as typeof settings.labelOrientation,
            })
          }
        >
          <option value="upright">{t("settings.upright")}</option>
          <option value="piece">{t("settings.withPiece")}</option>
        </select>
      </Field>
      <Field label={`${t("settings.grainExtension")} (${unit})`}>
        <input
          className={inputClass}
          type="number"
          min={0}
          value={Number(inUnit(settings.grainExtension).toFixed(1))}
          onChange={(e) =>
            setSettings({
              grainExtension: Math.max(0, toInches(Number(e.target.value))),
            })
          }
        />
      </Field>
      <Field label={t("settings.grainAxis")}>
        <select
          className={inputClass}
          value={settings.grainAxis}
          onChange={(e) =>
            setSettings({ grainAxis: Number(e.target.value) === 90 ? 90 : 0 })
          }
        >
          <option value={0}>{t("settings.horizontal")}</option>
          <option value={90}>{t("settings.vertical")}</option>
        </select>
      </Field>
      <Field label={t("settings.cutStyle")}>
        <select
          className={inputClass}
          value={settings.cutStyle}
          onChange={(e) =>
            setSettings({
              cutStyle: e.target.value as typeof settings.cutStyle,
            })
          }
        >
          <option value="hatch">{t("settings.hatch")}</option>
          <option value="ghost">{t("settings.ghost")}</option>
        </select>
      </Field>
      <Field label={t("settings.focusOthers")}>
        <select
          className={inputClass}
          value={settings.focusOthers}
          onChange={(e) =>
            setSettings({
              focusOthers: e.target.value as typeof settings.focusOthers,
            })
          }
        >
          <option value="dim">{t("settings.dim")}</option>
          <option value="hide">{t("settings.hide")}</option>
        </select>
      </Field>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={settings.focusRecenter}
          onChange={(e) => setSettings({ focusRecenter: e.target.checked })}
        />
        {t("settings.focusRecenter")}
      </label>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={settings.autoAdvance}
          onChange={(e) => setSettings({ autoAdvance: e.target.checked })}
        />
        {t("settings.autoAdvance")}
      </label>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={settings.grainLock}
          onChange={(e) => setSettings({ grainLock: e.target.checked })}
        />
        {t("settings.grainLock")}
      </label>
      <div className="flex gap-2">
        <Field label={t("settings.rotateStep")}>
          <input
            className={inputClass}
            type="number"
            min={0.1}
            max={90}
            value={settings.rotateStep}
            onChange={(e) =>
              setSettings({
                rotateStep: Math.min(
                  90,
                  Math.max(0.1, Number(e.target.value) || 1),
                ),
              })
            }
          />
        </Field>
        <Field label={t("settings.nudge")}>
          <select
            className={inputClass}
            value={settings.nudgeMm}
            onChange={(e) => setSettings({ nudgeMm: Number(e.target.value) })}
          >
            {[1, 5, 10].map((mm) => (
              <option key={mm} value={mm}>
                {unit === "cm" ? `${mm} mm` : `${(mm / 25.4).toFixed(2)}"`}
              </option>
            ))}
            <option value={3.175}>1/8&quot;</option>
            <option value={6.35}>1/4&quot;</option>
          </select>
        </Field>
      </div>
      <Field label={t("settings.detectGap")}>
        <input
          className={inputClass}
          type="number"
          min={0}
          max={10}
          step={0.5}
          value={settings.detectGap}
          onChange={(e) =>
            setSettings({ detectGap: Math.max(0, Number(e.target.value)) })
          }
        />
      </Field>
      <p className="text-xs text-gray-600 dark:text-gray-300">
        {t("settings.grainNote")}
      </p>
    </div>
  );
}
