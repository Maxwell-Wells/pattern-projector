"use client";

/**
 * Side-panel tabs for seam allowances (EDIT-01, DISP-04), derived pieces
 * and design changes (EDIT-07/08, NICHE-05) and truing (EDIT-10).
 */
import { ReactNode, useEffect, useState } from "react";
import { usePieces } from "@/_hooks/use-pieces";
import { useSeams } from "@/_hooks/use-seams";
import { apply, invert } from "@/_lib/pieces/geometry";
import {
  ALLOWANCE_PRESETS,
  CORNER_STYLES,
  CornerStyle,
  DerivedKind,
  DerivedParams,
  EDGE_KINDS,
  EdgeKind,
  EdgeSpec,
  Material,
  MirrorRule,
  Piece,
  SeamSpec,
  acknowledgeSource,
  computeDerived,
  createDerivedPiece,
  createShapePiece,
  derivedStatus,
  detectCorners,
  formatLength,
  layoutToPattern,
  newSeamSpec,
  pieceMatrix,
  rederive,
  rollLineLength,
  setVertexOffset,
  smoothAcross,
} from "@/_lib/pieces";
import { CM } from "@/_lib/unit";
import { PiecesT, pieceTitle } from "./piece-text";
import { TRUING_WINDOW, useTruingView } from "./seam-overlay";

const inputClass =
  "p-1 bg-gray-50 border border-gray-300 text-gray-900 text-sm rounded-md focus:ring-2 focus:outline-none focus:ring-blue-300 dark:bg-black dark:border-gray-600 dark:text-white w-full";
const buttonClass =
  "px-2 py-1 text-sm rounded-md border border-gray-400 dark:border-gray-500 hover:bg-gray-200 dark:hover:bg-gray-700 disabled:opacity-40";
const activeButtonClass = "!bg-purple-600 !text-white !border-purple-600";
const helpClass = "text-xs text-gray-600 dark:text-gray-300";

type Unit = "in" | "cm";
const PT_PER_UNIT = (u: Unit) => (u === "cm" ? 72 / 2.54 : 72);

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-0.5 text-xs font-medium text-gray-600 dark:text-gray-300 w-full">
      {label}
      {children}
    </label>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-1 border-t border-gray-300 dark:border-gray-700 pt-2">
      <legend className="text-xs font-bold">{title}</legend>
      {children}
    </fieldset>
  );
}

/** A length in the user's unit; empty = null (use the default). */
function LengthInput({
  value,
  unit,
  onChange,
  placeholder,
  allowNegative,
  label,
}: {
  value: number | null;
  unit: Unit;
  onChange: (pt: number | null) => void;
  placeholder?: string;
  allowNegative?: boolean;
  label?: string;
}) {
  const fmt = (v: number | null) =>
    v === null ? "" : String(Number((v / PT_PER_UNIT(unit)).toFixed(3)));
  const [text, setText] = useState(fmt(value));
  useEffect(() => setText(fmt(value)), [value, unit]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <input
      className={inputClass}
      inputMode="decimal"
      aria-label={label}
      value={text}
      placeholder={placeholder}
      onChange={(e) => {
        setText(e.target.value);
        const s = e.target.value.replace(",", ".").trim();
        if (s === "") return onChange(null);
        const v = Number(s);
        if (!Number.isFinite(v) || (!allowNegative && v < 0)) return;
        onChange(v * PT_PER_UNIT(unit));
      }}
    />
  );
}

/** Preset allowance picker plus a free value. */
function AllowancePicker({
  value,
  unit,
  onChange,
  defaultLabel,
  label,
}: {
  value: number | null;
  unit: Unit;
  onChange: (pt: number | null) => void;
  defaultLabel?: string;
  label: string;
}) {
  const preset = ALLOWANCE_PRESETS.find(
    (p) => value !== null && Math.abs(p.pt - value) < 0.01,
  );
  return (
    <div className="flex gap-1 items-end">
      <Field label={label}>
        <select
          className={inputClass}
          value={
            value === null ? "default" : preset ? String(preset.pt) : "custom"
          }
          onChange={(e) => {
            const v = e.target.value;
            if (v === "default") onChange(null);
            else if (v !== "custom") onChange(Number(v));
          }}
        >
          {defaultLabel && <option value="default">{defaultLabel}</option>}
          {ALLOWANCE_PRESETS.map((p) => (
            <option key={p.label} value={String(p.pt)}>
              {p.label}
            </option>
          ))}
          <option value="custom">…</option>
        </select>
      </Field>
      <div className="w-20">
        <LengthInput
          value={value}
          unit={unit}
          onChange={onChange}
          placeholder={unit}
          label={label}
        />
      </div>
    </div>
  );
}

function useUnit(): Unit {
  return usePieces().unitOfMeasure === CM ? "cm" : "in";
}

// ---------------------------------------------------------------------------
// Allowance tab (EDIT-01, DISP-04)
// ---------------------------------------------------------------------------

export function AllowancePanel({ t }: { t: PiecesT }) {
  const pieces = usePieces();
  const seams = useSeams();
  const unit = useUnit();
  const { selected } = pieces;
  const { defaults } = seams;
  useEffect(() => {
    seams.setEditing(true);
    return () => {
      seams.setEditing(false);
      seams.setTool("none");
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="flex flex-col gap-2">
      <Section title={t("seam.projectDefaults")}>
        {!defaults.chosen && (
          <p className="text-xs font-bold">{t("seam.askDefaults")}</p>
        )}
        <AllowancePicker
          label={t("seam.seamAllowance")}
          unit={unit}
          value={defaults.allowance}
          onChange={(v) => seams.setDefaults({ allowance: v ?? 0 })}
        />
        <AllowancePicker
          label={t("seam.hemAllowance")}
          unit={unit}
          value={defaults.hemAllowance}
          onChange={(v) => seams.setDefaults({ hemAllowance: v ?? 0 })}
        />
        {!defaults.chosen && (
          <button
            type="button"
            className={buttonClass}
            onClick={() => seams.setDefaults({})}
          >
            {t("seam.useTheseDefaults")}
          </button>
        )}
      </Section>
      {selected ? (
        <PieceAllowance key={selected.id} t={t} piece={selected} unit={unit} />
      ) : (
        <p className={helpClass}>{t("seam.selectPiece")}</p>
      )}
      <SeamDisplayForm t={t} />
    </div>
  );
}

function PieceAllowance({
  t,
  piece,
  unit,
}: {
  t: PiecesT;
  piece: Piece;
  unit: Unit;
}) {
  const pieces = usePieces();
  const seams = useSeams();
  const spec = piece.seam;
  const g = seams.geometry.get(piece.id);
  const update = (f: (s: SeamSpec) => SeamSpec) =>
    seams.updateSeam(piece.id, (s) => f(s));
  const fmt = (v: number) => formatLength(v, unit);

  if (!spec || !spec.enabled) {
    return (
      <Section title={pieceTitle(t, piece)}>
        <p className={helpClass}>{t("seam.noAllowanceHelp")}</p>
        <div className="flex flex-wrap gap-1">
          <button
            type="button"
            className={`${buttonClass} ${activeButtonClass}`}
            onClick={() =>
              pieces.patchPiece(piece.id, {
                seam: spec
                  ? { ...spec, enabled: true }
                  : newSeamSpec(piece.outline),
              })
            }
          >
            {t("seam.addAllowance")}
          </button>
          <button
            type="button"
            className={buttonClass}
            onClick={() =>
              pieces.patchPiece(piece.id, {
                seam: {
                  ...(spec ?? newSeamSpec(piece.outline)),
                  enabled: true,
                  allowance: 0,
                  hemAllowance: 0,
                  existing: seams.defaults.allowance,
                },
              })
            }
          >
            {t("seam.removeExisting")}
          </button>
        </div>
      </Section>
    );
  }

  const selEdges = seams.selectedEdges.filter((i) => g && i < g.edges.length);
  const first = g && selEdges.length ? g.edges[selEdges[0]] : null;
  const setEdges = (patch: Partial<EdgeSpec>) =>
    update((s) => {
      const edges = s.edges.slice();
      // Spec edges are aligned with resolved corners in the same order.
      for (const i of selEdges)
        if (edges[i]) edges[i] = { ...edges[i], ...patch };
      return { ...s, edges };
    });

  return (
    <div className="flex flex-col gap-2">
      <Section title={pieceTitle(t, piece)}>
        <Field label={t("seam.outlineIs")}>
          <select
            className={inputClass}
            value={spec.existing > 0 ? "includes" : "net"}
            onChange={(e) =>
              update((s) => ({
                ...s,
                existing:
                  e.target.value === "net"
                    ? 0
                    : s.existing || seams.defaults.allowance,
              }))
            }
          >
            <option value="net">{t("seam.outlineNet")}</option>
            <option value="includes">{t("seam.outlineIncludes")}</option>
          </select>
        </Field>
        {spec.existing > 0 && (
          <AllowancePicker
            label={t("seam.existingAllowance")}
            unit={unit}
            value={spec.existing}
            onChange={(v) => update((s) => ({ ...s, existing: v ?? 0 }))}
          />
        )}
        <AllowancePicker
          label={t("seam.pieceAllowance")}
          unit={unit}
          value={spec.allowance}
          defaultLabel={t("seam.projectDefault", {
            value: fmt(seams.defaults.allowance),
          })}
          onChange={(v) => update((s) => ({ ...s, allowance: v }))}
        />
        <AllowancePicker
          label={t("seam.pieceHem")}
          unit={unit}
          value={spec.hemAllowance}
          defaultLabel={t("seam.projectDefault", {
            value: fmt(seams.defaults.hemAllowance),
          })}
          onChange={(v) => update((s) => ({ ...s, hemAllowance: v }))}
        />
      </Section>

      <Section title={t("seam.edges")}>
        <div className="flex flex-wrap gap-1">
          {(["edges", "corners", "dart"] as const).map((tool) => (
            <button
              key={tool}
              type="button"
              className={`${buttonClass} ${seams.tool === tool ? activeButtonClass : ""}`}
              onClick={() => seams.setTool(seams.tool === tool ? "none" : tool)}
            >
              {t(`seam.tool.${tool}`)}
            </button>
          ))}
          <button
            type="button"
            className={buttonClass}
            onClick={() => {
              const idx = detectCorners(piece.outline);
              update((s) => ({
                ...s,
                corners: idx.map((i) => piece.outline[i]),
                edges: (idx.length ? idx : [0]).map(
                  (_, i) => s.edges[i] ?? newSeamSpec(piece.outline).edges[0],
                ),
              }));
              seams.setSelectedEdges([]);
            }}
          >
            {t("seam.redetect")}
          </button>
        </div>
        {seams.tool !== "none" && (
          <p className={helpClass}>{t(`seam.tool.${seams.tool}Help`)}</p>
        )}
        {g && (
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left">
                <th>#</th>
                <th>{t("seam.kind")}</th>
                <th>{t("seam.allowance")}</th>
                <th className="text-right">{t("seam.length")}</th>
              </tr>
            </thead>
            <tbody>
              {g.edges.map((e, i) => (
                <tr
                  key={i}
                  className={`cursor-pointer ${selEdges.includes(i) ? "bg-purple-100 dark:bg-purple-900 font-bold" : ""}`}
                  onClick={(ev) =>
                    seams.setSelectedEdges(
                      ev.shiftKey || ev.metaKey || ev.ctrlKey
                        ? selEdges.includes(i)
                          ? selEdges.filter((x) => x !== i)
                          : [...selEdges, i]
                        : [i],
                    )
                  }
                >
                  <td>{i + 1}</td>
                  <td>{t(`seam.edgeKind.${e.kind}`)}</td>
                  <td>
                    {fmt(g.allowances[i])}
                    {e.allowance === null &&
                    e.kind !== "fold" &&
                    e.kind !== "none"
                      ? "*"
                      : ""}
                    {e.adjust
                      ? ` (${e.adjust > 0 ? "+" : ""}${fmt(e.adjust)})`
                      : ""}
                  </td>
                  <td className="text-right tabular-nums">
                    {fmt(g.lengths[i])}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className={helpClass}>{t("seam.edgesHelp")}</p>
        {first && (
          <div className="flex flex-col gap-1 rounded border border-purple-400 p-1">
            <p className="text-xs font-bold">
              {t("seam.selectedEdges", {
                list: selEdges.map((i) => i + 1).join(", "),
              })}
            </p>
            <Field label={t("seam.kind")}>
              <select
                className={inputClass}
                value={first.kind}
                onChange={(e) => setEdges({ kind: e.target.value as EdgeKind })}
              >
                {EDGE_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {t(`seam.edgeKind.${k}`)}
                  </option>
                ))}
              </select>
            </Field>
            {(first.kind === "seam" || first.kind === "hem") && (
              <AllowancePicker
                label={t("seam.allowance")}
                unit={unit}
                value={first.allowance}
                defaultLabel={t("seam.pieceDefault")}
                onChange={(v) => setEdges({ allowance: v })}
              />
            )}
            {spec.existing > 0 || first.existing !== null ? (
              <Field label={t("seam.edgeExisting")}>
                <LengthInput
                  value={first.existing}
                  unit={unit}
                  placeholder={fmt(spec.existing)}
                  onChange={(v) => setEdges({ existing: v })}
                />
              </Field>
            ) : null}
            <Field label={t("seam.cornerAtEnd")}>
              <select
                className={inputClass}
                value={first.corner}
                onChange={(e) =>
                  setEdges({ corner: e.target.value as CornerStyle })
                }
              >
                {CORNER_STYLES.map((c) => (
                  <option key={c} value={c}>
                    {t(`seam.corner.${c}`)}
                  </option>
                ))}
              </select>
            </Field>
            <p className={helpClass}>{t(`seam.cornerHelp.${first.corner}`)}</p>
          </div>
        )}
      </Section>

      {spec.darts.length > 0 && (
        <Section title={t("seam.darts")}>
          {spec.darts.map((d, i) => (
            <div key={d.id} className="flex flex-col gap-1">
              <div className="flex gap-1 items-center text-xs">
                <span className="flex-1">{t("seam.dartN", { n: i + 1 })}</span>
                <select
                  className={`${inputClass} !w-32`}
                  value={d.pressToward}
                  aria-label={t("seam.pressToward")}
                  onChange={(e) =>
                    update((s) => ({
                      ...s,
                      darts: s.darts.map((x) =>
                        x.id === d.id
                          ? { ...x, pressToward: e.target.value as "A" | "B" }
                          : x,
                      ),
                    }))
                  }
                >
                  <option value="A">{t("seam.pressFirst")}</option>
                  <option value="B">{t("seam.pressSecond")}</option>
                </select>
                <button
                  type="button"
                  className={buttonClass}
                  aria-label={t("delete")}
                  onClick={() =>
                    update((s) => ({
                      ...s,
                      darts: s.darts.filter((x) => x.id !== d.id),
                    }))
                  }
                >
                  ×
                </button>
              </div>
              {g?.dartIssues.includes(d.id) && (
                <p className="text-xs font-bold">
                  ⚠ {t("seam.dartInfeasible")}
                </p>
              )}
            </div>
          ))}
        </Section>
      )}

      <div className="flex flex-wrap gap-1">
        {spec.vertexOffsets.length > 0 && (
          <button
            type="button"
            className={buttonClass}
            onClick={() => update((s) => ({ ...s, vertexOffsets: [] }))}
          >
            {t("seam.resetTruing", { n: spec.vertexOffsets.length })}
          </button>
        )}
        <button
          type="button"
          className={buttonClass}
          onClick={() => update((s) => ({ ...s, enabled: false }))}
        >
          {t("seam.turnOff")}
        </button>
      </div>
      <p className={helpClass}>{t("seam.nonDestructive")}</p>
    </div>
  );
}

function SeamDisplayForm({ t }: { t: PiecesT }) {
  const { display, setDisplay } = useSeams();
  return (
    <Section title={t("seam.display")}>
      <Field label={t("seam.linesShown")}>
        <select
          className={inputClass}
          value={display.lines}
          onChange={(e) =>
            setDisplay({ lines: e.target.value as typeof display.lines })
          }
        >
          <option value="both">{t("seam.lines.both")}</option>
          <option value="cut">{t("seam.lines.cut")}</option>
          <option value="seam">{t("seam.lines.seam")}</option>
        </select>
      </Field>
      <Field label={t("seam.primary")}>
        <select
          className={inputClass}
          value={display.primary}
          onChange={(e) =>
            setDisplay({ primary: e.target.value as "cut" | "seam" })
          }
        >
          <option value="cut">{t("seam.primaryCut")}</option>
          <option value="seam">{t("seam.primarySeam")}</option>
        </select>
      </Field>
      <p className={helpClass}>
        {display.primary === "cut" ? t("seam.legendCut") : t("seam.legendSeam")}
      </p>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={display.trimRaster}
          onChange={(e) => setDisplay({ trimRaster: e.target.checked })}
        />
        {t("seam.trimRaster")}
      </label>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={display.edgeLabels}
          onChange={(e) => setDisplay({ edgeLabels: e.target.checked })}
        />
        {t("seam.edgeLabels")}
      </label>
    </Section>
  );
}

// ---------------------------------------------------------------------------
// Derive tab (EDIT-07, EDIT-08, NICHE-05)
// ---------------------------------------------------------------------------

function EdgeSelect({
  t,
  count,
  value,
  onChange,
  label,
  none = true,
}: {
  t: PiecesT;
  count: number;
  value: number;
  onChange: (i: number) => void;
  label: string;
  none?: boolean;
}) {
  return (
    <Field label={label}>
      <select
        className={inputClass}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      >
        {none && <option value={-1}>{t("seam.noEdge")}</option>}
        {Array.from({ length: count }, (_, i) => (
          <option key={i} value={i}>
            {t("seam.edgeN", { n: i + 1 })}
          </option>
        ))}
      </select>
    </Field>
  );
}

const cm = (v: number) => v * (72 / 2.54);

export function DerivePanel({ t }: { t: PiecesT }) {
  const pieces = usePieces();
  const seams = useSeams();
  const { selected } = pieces;
  useEffect(() => {
    seams.setEditing(true);
    return () => {
      seams.setEditing(false);
      seams.setTool("none");
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!selected) {
    return <p className={helpClass}>{t("seam.selectPiece")}</p>;
  }
  return <DeriveForms key={selected.id} t={t} piece={selected} />;
}

function DeriveForms({ t, piece }: { t: PiecesT; piece: Piece }) {
  const pieces = usePieces();
  const seams = useSeams();
  const unit = useUnit();
  const g = seams.geometry.get(piece.id);
  const edgeCount = g
    ? g.edges.length
    : Math.max(1, detectCorners(piece.outline).length);
  const sel = seams.selectedEdges;
  const [error, setError] = useState<string | null>(null);

  // Lining
  const hemGuess = g ? g.edges.findIndex((e) => e.kind === "hem") : -1;
  const foldGuess = g ? g.edges.findIndex((e) => e.kind === "fold") : -1;
  const [hemEdge, setHemEdge] = useState(hemGuess);
  const [shorten, setShorten] = useState<number | null>(cm(1));
  const [pleatEdge, setPleatEdge] = useState(foldGuess);
  const [pleat, setPleat] = useState<number | null>(cm(2.5));
  const [removeFacing, setRemoveFacing] = useState(false);
  const [facingWidth, setFacingWidth] = useState<number | null>(cm(7));
  // Interfacing
  const [ifMode, setIfMode] = useState<"net" | "identical">("net");
  const [trim, setTrim] = useState<number | null>(0);
  // Pockets
  const [pw, setPw] = useState<number | null>(cm(15));
  const [ph, setPh] = useState<number | null>(cm(17));
  const [pHem, setPHem] = useState<number | null>(cm(3));
  const [pRadius, setPRadius] = useState<number | null>(0);
  const [bagFrom, setBagFrom] = useState<number | null>(cm(5));
  const [bagOpening, setBagOpening] = useState<number | null>(cm(15));
  const [bagExtend, setBagExtend] = useState<number | null>(cm(2));
  const [bagDepth, setBagDepth] = useState<number | null>(cm(18));
  // Length
  const [lenEdge, setLenEdge] = useState(hemGuess);
  const [lenAmount, setLenAmount] = useState<number | null>(cm(5));
  // Tailoring
  const [canvasInset, setCanvasInset] = useState<number | null>(0);
  const [chestLength, setChestLength] = useState<number | null>(cm(28));
  const [chestInset, setChestInset] = useState<number | null>(cm(1));

  const roll = piece.designMarks?.find((m) => m.kind === "roll");
  const status = derivedStatus(piece, pieces.pieces, pieces.patternScale);
  const source = piece.derived
    ? pieces.pieces.find((p) => p.id === piece.derived!.sourceId)
    : null;

  /** Make sure edges are visible/selectable without adding allowance. */
  const ensureEdges = () => {
    if (!piece.seam?.enabled) {
      pieces.patchPiece(piece.id, {
        seam: {
          ...(piece.seam ?? newSeamSpec(piece.outline)),
          enabled: true,
          allowance: piece.seam?.allowance ?? 0,
          hemAllowance: piece.seam?.hemAllowance ?? 0,
        },
      });
    }
  };

  const create = (
    kind: DerivedKind,
    params: DerivedParams,
    name: string,
    material: Material,
    quantity: number,
    mirrorRule: MirrorRule,
    customMaterial?: string,
  ) => {
    const geometry = computeDerived(
      kind,
      piece,
      seams.defaults,
      pieces.patternScale,
      params,
    );
    if (geometry.error) {
      setError(t(`seam.deriveError.${geometry.error}`));
      return;
    }
    setError(null);
    const d = createDerivedPiece({
      source: piece,
      pieces: pieces.pieces,
      patternScale: pieces.patternScale,
      kind,
      params,
      geometry,
      name,
      material,
      customMaterial,
      quantity,
      mirrorRule,
    });
    if (geometry.sourceMarks?.length) {
      const marks = geometry.sourceMarks.map((m) => ({ ...m, linkId: d.id }));
      pieces.updatePiece(piece.id, (p) => ({
        ...p,
        designMarks: [...(p.designMarks ?? []), ...marks],
      }));
    }
    pieces.addPiece(d, false);
    pieces.setMessage("derived");
  };
  const baseName = piece.name || pieceTitle(t, piece);
  const shellCut = piece.cuts[0];
  const n = (v: number | null) => v ?? 0;

  return (
    <div className="flex flex-col gap-2">
      {piece.derived && (
        <Section title={t("seam.derivedFrom")}>
          <p className="text-xs">
            {t(`seam.kindName.${piece.derived.kind}`)} ←{" "}
            {source ? pieceTitle(t, source) : "?"}
          </p>
          {status !== "ok" && (
            <p className="text-xs font-bold">
              ⚠ {t(`seam.derivedStatusHelp.${status}`)}
            </p>
          )}
          {status === "stale" && source && (
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                className={`${buttonClass} ${activeButtonClass}`}
                onClick={() => {
                  const r = rederive(
                    piece,
                    source,
                    seams.defaults,
                    pieces.patternScale,
                  );
                  if (r.error) setError(t(`seam.deriveError.${r.error}`));
                  else pieces.updatePiece(piece.id, () => r.piece);
                }}
              >
                {t("seam.updateFromSource")}
              </button>
              <button
                type="button"
                className={buttonClass}
                onClick={() =>
                  pieces.updatePiece(piece.id, (p) =>
                    acknowledgeSource(p, source, pieces.patternScale),
                  )
                }
              >
                {t("seam.keepAsIs")}
              </button>
            </div>
          )}
          {source && (
            <button
              type="button"
              className={buttonClass}
              onClick={() => pieces.select(source.id)}
            >
              {t("seam.selectSource")}
            </button>
          )}
        </Section>
      )}

      <p className={helpClass}>{t("seam.deriveHelp")}</p>
      <div className="flex flex-wrap gap-1 items-center">
        <button
          type="button"
          className={`${buttonClass} ${seams.tool === "edges" ? activeButtonClass : ""}`}
          onClick={() => {
            ensureEdges();
            seams.setTool(seams.tool === "edges" ? "none" : "edges");
          }}
        >
          {t("seam.tool.edges")}
        </button>
        <span className="text-xs">
          {sel.length
            ? t("seam.selectedEdges", {
                list: sel.map((i) => i + 1).join(", "),
              })
            : t("seam.noEdgesSelected")}
        </span>
      </div>
      {error && <p className="text-xs font-bold">⚠ {error}</p>}

      <Section title={t("seam.lining")}>
        <div className="flex gap-1">
          <EdgeSelect
            t={t}
            count={edgeCount}
            value={hemEdge}
            onChange={setHemEdge}
            label={t("seam.hemEdge")}
          />
          <Field label={t("seam.shorterBy")}>
            <LengthInput value={shorten} unit={unit} onChange={setShorten} />
          </Field>
        </div>
        <div className="flex gap-1">
          <EdgeSelect
            t={t}
            count={edgeCount}
            value={pleatEdge}
            onChange={setPleatEdge}
            label={t("seam.pleatEdge")}
          />
          <Field label={t("seam.pleat")}>
            <LengthInput value={pleat} unit={unit} onChange={setPleat} />
          </Field>
        </div>
        <label className="flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={removeFacing}
            onChange={(e) => setRemoveFacing(e.target.checked)}
          />
          {t("seam.removeFacingArea")}
        </label>
        {removeFacing && (
          <Field label={t("seam.facingWidth")}>
            <LengthInput
              value={facingWidth}
              unit={unit}
              onChange={setFacingWidth}
            />
          </Field>
        )}
        <button
          type="button"
          className={buttonClass}
          disabled={removeFacing && sel.length === 0}
          onClick={() =>
            create(
              "lining",
              {
                hemEdge,
                shorten: n(shorten),
                pleatEdge,
                pleat: n(pleat),
                facingEdges: removeFacing ? sel : [],
                facingWidth: removeFacing ? n(facingWidth) : 0,
              },
              `${baseName} – ${t("seam.kindName.lining")}`,
              Material.Lining,
              shellCut?.quantity ?? 1,
              shellCut?.mirrorRule ?? MirrorRule.Identical,
            )
          }
        >
          {t("seam.createLining")}
        </button>
      </Section>

      <Section title={t("seam.facing")}>
        <Field label={t("seam.facingWidth")}>
          <LengthInput
            value={facingWidth}
            unit={unit}
            onChange={setFacingWidth}
          />
        </Field>
        <button
          type="button"
          className={buttonClass}
          disabled={sel.length === 0}
          title={sel.length ? undefined : t("seam.noEdgesSelected")}
          onClick={() =>
            create(
              "facing",
              { edges: sel, width: n(facingWidth) },
              `${baseName} – ${t("seam.kindName.facing")}`,
              Material.Shell,
              shellCut?.quantity ?? 1,
              shellCut?.mirrorRule ?? MirrorRule.Identical,
            )
          }
        >
          {t("seam.createFacing")}
        </button>
      </Section>

      <Section title={t("seam.interfacing")}>
        <div className="flex gap-1">
          <Field label={t("seam.interfacingMode")}>
            <select
              className={inputClass}
              value={ifMode}
              onChange={(e) => setIfMode(e.target.value as "net" | "identical")}
            >
              <option value="net">{t("seam.ifNet")}</option>
              <option value="identical">{t("seam.ifIdentical")}</option>
            </select>
          </Field>
          {ifMode === "net" && (
            <Field label={t("seam.trim")}>
              <LengthInput value={trim} unit={unit} onChange={setTrim} />
            </Field>
          )}
        </div>
        <button
          type="button"
          className={buttonClass}
          onClick={() =>
            create(
              "interfacing",
              { mode: ifMode, trim: n(trim) },
              `${baseName} – ${t("seam.kindName.interfacing")}`,
              Material.Interfacing,
              shellCut?.quantity ?? 1,
              shellCut?.mirrorRule ?? MirrorRule.Identical,
            )
          }
        >
          {t("seam.createInterfacing")}
        </button>
      </Section>

      <Section title={t("seam.designChanges")}>
        <p className="text-xs font-bold">{t("seam.lengthen")}</p>
        <div className="flex gap-1">
          <EdgeSelect
            t={t}
            count={edgeCount}
            value={lenEdge}
            onChange={setLenEdge}
            label={t("seam.hemEdge")}
            none={false}
          />
          <Field label={t("seam.lengthenBy")}>
            <LengthInput
              value={lenAmount}
              unit={unit}
              onChange={setLenAmount}
              allowNegative
            />
          </Field>
        </div>
        <button
          type="button"
          className={buttonClass}
          disabled={lenEdge < 0}
          onClick={() => {
            ensureEdges();
            seams.updateSeam(piece.id, (s) => {
              const edges = s.edges.slice();
              while (edges.length <= lenEdge)
                edges.push(newSeamSpec(piece.outline).edges[0]);
              edges[lenEdge] = { ...edges[lenEdge], adjust: n(lenAmount) };
              return { ...s, edges };
            });
          }}
        >
          {t("seam.applyLength")}
        </button>
        <p className={helpClass}>{t("seam.lengthenHelp")}</p>

        <p className="text-xs font-bold">{t("seam.patchPocket")}</p>
        <div className="flex gap-1">
          <Field label={t("shape.width")}>
            <LengthInput value={pw} unit={unit} onChange={setPw} />
          </Field>
          <Field label={t("shape.height")}>
            <LengthInput value={ph} unit={unit} onChange={setPh} />
          </Field>
        </div>
        <div className="flex gap-1">
          <Field label={t("seam.pocketHem")}>
            <LengthInput value={pHem} unit={unit} onChange={setPHem} />
          </Field>
          <Field label={t("seam.cornerRadius")}>
            <LengthInput value={pRadius} unit={unit} onChange={setPRadius} />
          </Field>
        </div>
        <div className="flex flex-wrap gap-1 items-center">
          <button
            type="button"
            className={`${buttonClass} ${seams.tool === "place" ? activeButtonClass : ""}`}
            onClick={() =>
              seams.setTool(seams.tool === "place" ? "none" : "place")
            }
          >
            {t("seam.tool.place")}
          </button>
          <span className="text-xs">
            {seams.draft.length === 1 && seams.tool === "none"
              ? t("seam.placed")
              : t("seam.placeDefault")}
          </span>
        </div>
        <button
          type="button"
          className={buttonClass}
          onClick={() => {
            let at = g ? centroidOf(g.seam) : centroidOf(piece.outline);
            if (seams.draft.length === 1 && seams.tool === "none") {
              at = apply(
                invert(pieceMatrix(piece, pieces.patternScale)),
                seams.draft[0],
              );
            }
            create(
              "patchPocket",
              {
                width: n(pw),
                height: n(ph),
                hem: n(pHem),
                allowance: piece.seam?.allowance ?? seams.defaults.allowance,
                radius: n(pRadius),
                atX: at.x,
                atY: at.y,
              },
              `${baseName} – ${t("seam.kindName.patchPocket")}`,
              Material.Shell,
              1,
              MirrorRule.Identical,
            );
            seams.setDraft([]);
          }}
        >
          {t("seam.createPatchPocket")}
        </button>

        <p className="text-xs font-bold">{t("seam.pocketBag")}</p>
        <p className={helpClass}>{t("seam.pocketBagHelp")}</p>
        <div className="flex gap-1">
          <Field label={t("seam.fromTop")}>
            <LengthInput value={bagFrom} unit={unit} onChange={setBagFrom} />
          </Field>
          <Field label={t("seam.opening")}>
            <LengthInput
              value={bagOpening}
              unit={unit}
              onChange={setBagOpening}
            />
          </Field>
        </div>
        <div className="flex gap-1">
          <Field label={t("seam.extend")}>
            <LengthInput
              value={bagExtend}
              unit={unit}
              onChange={setBagExtend}
            />
          </Field>
          <Field label={t("seam.depth")}>
            <LengthInput value={bagDepth} unit={unit} onChange={setBagDepth} />
          </Field>
        </div>
        <button
          type="button"
          className={buttonClass}
          disabled={sel.length !== 1}
          title={sel.length === 1 ? undefined : t("seam.selectOneEdge")}
          onClick={() =>
            create(
              "pocketBag",
              {
                edge: sel[0],
                from: n(bagFrom),
                opening: n(bagOpening),
                extend: n(bagExtend),
                depth: n(bagDepth),
              },
              `${baseName} – ${t("seam.kindName.pocketBag")}`,
              Material.Pocketing,
              4,
              MirrorRule.Pair,
            )
          }
        >
          {t("seam.createPocketBag")}
        </button>
      </Section>

      <Section title={t("seam.tailoring")}>
        <div className="flex gap-1">
          <Field label={t("seam.canvasInset")}>
            <LengthInput
              value={canvasInset}
              unit={unit}
              onChange={setCanvasInset}
            />
          </Field>
        </div>
        <button
          type="button"
          className={buttonClass}
          onClick={() =>
            create(
              "canvas",
              { inset: n(canvasInset), length: 0 },
              `${baseName} – ${t("seam.kindName.canvas")}`,
              Material.Custom,
              shellCut?.quantity ?? 1,
              shellCut?.mirrorRule ?? MirrorRule.Identical,
              t("seam.hairCanvas"),
            )
          }
        >
          {t("seam.createCanvas")}
        </button>
        <div className="flex gap-1">
          <Field label={t("seam.chestLength")}>
            <LengthInput
              value={chestLength}
              unit={unit}
              onChange={setChestLength}
            />
          </Field>
          <Field label={t("seam.canvasInset")}>
            <LengthInput
              value={chestInset}
              unit={unit}
              onChange={setChestInset}
            />
          </Field>
        </div>
        <button
          type="button"
          className={buttonClass}
          onClick={() =>
            create(
              "chestPiece",
              { inset: n(chestInset), length: n(chestLength) },
              `${baseName} – ${t("seam.kindName.chestPiece")}`,
              Material.Custom,
              shellCut?.quantity ?? 1,
              shellCut?.mirrorRule ?? MirrorRule.Identical,
              t("seam.hairCanvas"),
            )
          }
        >
          {t("seam.createChestPiece")}
        </button>
        <p className={helpClass}>{t("seam.canvasHelp")}</p>
        <button
          type="button"
          className={`${buttonClass} ${seams.tool === "roll" ? activeButtonClass : ""}`}
          onClick={() => seams.setTool(seams.tool === "roll" ? "none" : "roll")}
        >
          {roll ? t("seam.redrawRoll") : t("seam.tool.roll")}
        </button>
        {seams.tool === "roll" && (
          <p className={helpClass}>{t("seam.tool.rollHelp")}</p>
        )}
        {roll && (
          <div className="flex flex-col gap-1">
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={!!roll.padStitch}
                onChange={(e) =>
                  pieces.updatePiece(piece.id, (p) => ({
                    ...p,
                    designMarks: (p.designMarks ?? []).map((m) =>
                      m.id === roll.id
                        ? { ...m, padStitch: e.target.checked }
                        : m,
                    ),
                  }))
                }
              />
              {t("seam.padStitch")}
            </label>
            <Field label={t("seam.padSpacing")}>
              <LengthInput
                value={roll.spacing ?? cm(1)}
                unit={unit}
                onChange={(v) =>
                  v &&
                  v > 0 &&
                  pieces.updatePiece(piece.id, (p) => ({
                    ...p,
                    designMarks: (p.designMarks ?? []).map((m) =>
                      m.id === roll.id ? { ...m, spacing: v } : m,
                    ),
                  }))
                }
              />
            </Field>
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                className={buttonClass}
                onClick={() => {
                  const length = Math.max(
                    cm(2),
                    rollLineLength(roll, seams.sizeScale(piece)) - cm(1),
                  );
                  let at = { x: piece.placement.x, y: piece.placement.y };
                  try {
                    at = layoutToPattern(
                      apply(
                        pieceMatrix(piece, pieces.patternScale),
                        roll.pts[0],
                      ),
                      pieces.patternScale,
                    );
                  } catch {}
                  const tape = createShapePiece({
                    shape: { type: "strip", width: cm(1), length, bias: true },
                    at,
                    pieces: pieces.pieces,
                    name: `${baseName} – ${t("seam.rollTape")}`,
                  });
                  pieces.addPiece(
                    {
                      ...tape,
                      cuts: [
                        {
                          ...tape.cuts[0],
                          material: Material.Custom,
                          customMaterial: t("seam.tapeMaterial"),
                          quantity: shellCut?.quantity ?? 1,
                          cutAt: Array(shellCut?.quantity ?? 1).fill(null),
                        },
                      ],
                    },
                    false,
                  );
                  pieces.setMessage("derived");
                }}
              >
                {t("seam.addRollTape")}
              </button>
              <button
                type="button"
                className={buttonClass}
                onClick={() =>
                  pieces.updatePiece(piece.id, (p) => ({
                    ...p,
                    designMarks: (p.designMarks ?? []).filter(
                      (m) => m.id !== roll.id,
                    ),
                  }))
                }
              >
                {t("seam.removeRoll")}
              </button>
            </div>
          </div>
        )}
      </Section>

      {(piece.designMarks ?? []).some((m) => m.kind === "line") && (
        <button
          type="button"
          className={buttonClass}
          onClick={() =>
            pieces.updatePiece(piece.id, (p) => ({
              ...p,
              designMarks: (p.designMarks ?? []).filter(
                (m) => m.kind !== "line",
              ),
            }))
          }
        >
          {t("seam.removeMarks")}
        </button>
      )}
    </div>
  );
}

function centroidOf(pts: { x: number; y: number }[]) {
  let x = 0;
  let y = 0;
  for (const p of pts) {
    x += p.x;
    y += p.y;
  }
  return { x: x / pts.length, y: y / pts.length };
}

// ---------------------------------------------------------------------------
// Truing tab (EDIT-10)
// ---------------------------------------------------------------------------

export function TruingPanel({ t }: { t: PiecesT }) {
  const pieces = usePieces();
  const seams = useSeams();
  const unit = useUnit();
  const view = useTruingView();
  const tr = seams.truing;
  const [aId, setAId] = useState<string>(
    tr?.aId ?? pieces.selected?.id ?? pieces.pieces[0]?.id ?? "",
  );
  const [bId, setBId] = useState<string>(
    tr?.bId ?? pieces.pieces.find((p) => p.id !== aId)?.id ?? "",
  );
  const [aEdge, setAEdge] = useState(tr?.aEdge ?? 0);
  const [bEdge, setBEdge] = useState(tr?.bEdge ?? 0);
  useEffect(() => {
    seams.setEditing(true);
    return () => seams.setEditing(false);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (pieces.pieces.length < 2) {
    return <p className={helpClass}>{t("seam.truingNeedsTwo")}</p>;
  }
  const a = pieces.pieces.find((p) => p.id === aId);
  const b = pieces.pieces.find((p) => p.id === bId);
  const edgesOf = (p?: Piece) =>
    p
      ? seams.geometry.get(p.id)?.edges.length ??
        Math.max(1, detectCorners(p.outline).length)
      : 0;
  const ensure = (p: Piece) => {
    if (!p.seam?.enabled) {
      pieces.patchPiece(p.id, {
        seam: {
          ...(p.seam ?? newSeamSpec(p.outline)),
          enabled: true,
          allowance: p.seam?.allowance ?? 0,
          hemAllowance: p.seam?.hemAllowance ?? 0,
        },
      });
    }
  };
  const start = () => {
    if (!a || !b || a.id === b.id) return;
    ensure(a);
    ensure(b);
    seams.setTool("none");
    seams.setTruing({
      aId: a.id,
      aEdge,
      bId: b.id,
      bEdge,
      jointA: tr?.jointA ?? "start",
      alternate: false,
    });
  };
  const fmt = (v: number) => formatLength(v, unit);

  const smooth = () => {
    if (!view || !tr) return;
    const r = smoothAcross(view.aCurve, view.bCurve, TRUING_WINDOW);
    const apply1 = (
      id: string,
      pts: { x: number; y: number }[],
      verts: (number | null)[],
      m: typeof view.aMatrix,
    ) =>
      seams.updateSeam(id, (s, p) => {
        let spec = s;
        const inv = invert(m);
        pts.forEach((q, i) => {
          const v = verts[i];
          if (v === null || v === undefined) return;
          const local = apply(inv, q);
          const o = p.outline[v];
          spec = setVertexOffset(spec, p.outline, v, {
            x: local.x - o.x,
            y: local.y - o.y,
          });
        });
        return spec;
      });
    apply1(tr.aId, r.a, view.aCurveVertices, view.aMatrix);
    apply1(tr.bId, r.b, view.bCurveVertices, view.bMatrix);
  };

  return (
    <div className="flex flex-col gap-2">
      <p className={helpClass}>{t("seam.truingHelp")}</p>
      <div className="flex gap-1">
        <Field label={t("seam.pieceA")}>
          <select
            className={inputClass}
            value={aId}
            onChange={(e) => setAId(e.target.value)}
          >
            {pieces.pieces.map((p) => (
              <option key={p.id} value={p.id}>
                {pieceTitle(t, p)}
              </option>
            ))}
          </select>
        </Field>
        <div className="w-24">
          <EdgeSelect
            t={t}
            count={edgesOf(a)}
            value={aEdge}
            onChange={setAEdge}
            label={t("seam.seamEdge")}
            none={false}
          />
        </div>
      </div>
      <div className="flex gap-1">
        <Field label={t("seam.pieceB")}>
          <select
            className={inputClass}
            value={bId}
            onChange={(e) => setBId(e.target.value)}
          >
            {pieces.pieces.map((p) => (
              <option key={p.id} value={p.id}>
                {pieceTitle(t, p)}
              </option>
            ))}
          </select>
        </Field>
        <div className="w-24">
          <EdgeSelect
            t={t}
            count={edgesOf(b)}
            value={bEdge}
            onChange={setBEdge}
            label={t("seam.seamEdge")}
            none={false}
          />
        </div>
      </div>
      <p className={helpClass}>{t("seam.truingEdgesHelp")}</p>
      <div className="flex flex-wrap gap-1">
        <button
          type="button"
          className={`${buttonClass} ${activeButtonClass}`}
          disabled={!a || !b || aId === bId}
          onClick={start}
        >
          {tr ? t("seam.truingRestart") : t("seam.truingStart")}
        </button>
        {tr && (
          <>
            <button
              type="button"
              className={buttonClass}
              onClick={() =>
                seams.setTruing({
                  ...tr,
                  jointA: tr.jointA === "start" ? "end" : "start",
                })
              }
            >
              {t("seam.otherEnd")}
            </button>
            <button
              type="button"
              className={buttonClass}
              onClick={() =>
                seams.setTruing({ ...tr, alternate: !tr.alternate })
              }
            >
              {t("seam.flipAlignment")}
            </button>
            <button
              type="button"
              className={buttonClass}
              onClick={() => seams.setTruing(null)}
            >
              {t("seam.truingStop")}
            </button>
          </>
        )}
      </div>
      {tr && !view && (
        <p className="text-xs font-bold">⚠ {t("seam.truingFailed")}</p>
      )}
      {tr && view && (
        <div className="flex flex-col gap-1 text-xs">
          <p>
            {t("seam.kink", {
              angle: view.kink === null ? "–" : view.kink.toFixed(1),
            })}
          </p>
          <p className={helpClass}>{t("seam.kinkHelp")}</p>
          <p>
            {t("seam.seamLengths", {
              a: fmt(view.aLength),
              b: fmt(view.bLength),
              diff: fmt(view.aLength - view.bLength),
            })}
          </p>
          <p className={helpClass}>{t("seam.dragHandles")}</p>
          <div className="flex flex-wrap gap-1">
            <button type="button" className={buttonClass} onClick={smooth}>
              {t("seam.smooth")}
            </button>
            <button
              type="button"
              className={buttonClass}
              onClick={() => {
                for (const id of [tr.aId, tr.bId])
                  seams.updateSeam(id, (s) => ({ ...s, vertexOffsets: [] }));
              }}
            >
              {t("seam.resetBoth")}
            </button>
          </div>
        </div>
      )}
      <p className={helpClass}>{t("seam.truingNote")}</p>
    </div>
  );
}
