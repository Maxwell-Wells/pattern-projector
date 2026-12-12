"use client";

import { useEffect, useMemo, useState } from "react";
import { alterUi } from "@/_hooks/use-alter-ui";
import {
  AlterOp,
  Mark,
  Piece,
  Pt,
  Snapshot,
  applyOp,
  newId,
  snapshotOf,
} from "@/_lib/pieces";
import { PiecesT } from "../piece-text";
import {
  Field,
  NumberInput,
  buttonClass,
  hintClass,
  inputClass,
  primaryClass,
  ptFrom,
} from "./ui";
import { CommitSummary, useAlterations } from "./use-alterations";
import { PickKind, usePickSession } from "./use-pick-session";
import { SummaryView } from "./summary";

type ToolId =
  | "slash"
  | "pivot"
  | "addDart"
  | "rotateDart"
  | "closeDart"
  | "dartGathers"
  | "notch"
  | "markPoint"
  | "markLine"
  | "removeMark";

interface ToolDef {
  id: ToolId;
  steps: { id: string; kind: PickKind }[];
  amount?: boolean;
  needsDart?: boolean;
  label?: boolean;
}

const TOOLS: ToolDef[] = [
  {
    id: "slash",
    steps: [
      { id: "slashStart", kind: "edgePoint" },
      { id: "hinge", kind: "point" },
      { id: "movingSide", kind: "point" },
    ],
    amount: true,
  },
  {
    id: "pivot",
    steps: [
      { id: "chordEnd", kind: "edgePoint" },
      { id: "hingeEnd", kind: "edgePoint" },
      { id: "movingSide", kind: "point" },
      { id: "measureAt", kind: "point" },
    ],
    amount: true,
  },
  {
    id: "addDart",
    steps: [
      { id: "dartApex", kind: "point" },
      { id: "dartLeg1", kind: "edgePoint" },
      { id: "dartLeg2", kind: "edgePoint" },
    ],
    label: true,
  },
  {
    id: "rotateDart",
    steps: [{ id: "newDart", kind: "edgePoint" }],
    needsDart: true,
  },
  {
    id: "closeDart",
    steps: [{ id: "release", kind: "edgePoint" }],
    needsDart: true,
  },
  { id: "dartGathers", steps: [], amount: true, needsDart: true },
  { id: "notch", steps: [{ id: "notchAt", kind: "edgePoint" }], label: true },
  { id: "markPoint", steps: [{ id: "markAt", kind: "point" }], label: true },
  {
    id: "markLine",
    steps: [
      { id: "lineStart", kind: "point" },
      { id: "lineEnd", kind: "point" },
    ],
    label: true,
  },
  { id: "removeMark", steps: [] },
];

function markName(t: PiecesT, m: Mark): string {
  return `${t(`alter.mark.${m.kind}`)}${m.label ? " " + m.label : ""}`;
}

/** Manual tools: slash and spread, pivot, darts, markings (EDIT-03). */
export default function ToolsForm({ t, piece }: { t: PiecesT; piece: Piece }) {
  const a = useAlterations();
  const unit = a.unit;
  const [toolId, setToolId] = useState<ToolId>("slash");
  const def = TOOLS.find((x) => x.id === toolId) as ToolDef;
  const kinds = useMemo(() => def.steps.map((s) => s.kind), [def]);
  const session = usePickSession(piece, kinds);
  const [amount, setAmount] = useState(NaN);
  const [negative, setNegative] = useState(false);
  const [label, setLabel] = useState("");
  const [markKind, setMarkKind] = useState<"dart" | "gap" | "none">("gap");
  const [dartId, setDartId] = useState("");
  const [markId, setMarkId] = useState("");
  const [summary, setSummary] = useState<CommitSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  const marks = piece.marks ?? [];
  const darts = marks.filter((m) => m.kind === "dart" || m.kind === "gap");
  useEffect(() => {
    if (!darts.some((d) => d.id === dartId)) setDartId(darts[0]?.id ?? "");
    if (!marks.some((m) => m.id === markId)) setMarkId(marks[0]?.id ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [piece.marks]);
  useEffect(() => {
    setSummary(null);
    setError(null);
    alterUi.reset();
  }, [toolId]);

  const op = useMemo(():
    | { op: AlterOp; snap: Snapshot; notes: string[] }
    | { error: string }
    | null => {
    const p = session.picks;
    if (def.steps.length > 0 && !session.complete) return null;
    const amt = ptFrom(amount, unit) * (negative ? -1 : 1);
    const base = { id: newId() };
    let built: AlterOp | null = null;
    switch (toolId) {
      case "slash":
        if (!(amount > 0)) return null;
        built = {
          ...base,
          label: "slash",
          type: "slash",
          s: p[0],
          h: p[1],
          side: p[2],
          amount: amt,
          mark: markKind === "none" ? null : markKind,
        };
        break;
      case "pivot":
        if (!(amount > 0)) return null;
        built = {
          ...base,
          label: "pivot",
          type: "slash",
          s: p[0],
          h: p[1],
          side: p[2],
          measure: p[3],
          amount: amt,
          mark: markKind === "none" ? null : markKind,
          markApex: p[3],
        };
        break;
      case "addDart":
        built = {
          ...base,
          label: "addDart",
          type: "addMark",
          mark: {
            id: newId(),
            kind: "dart",
            apex: p[0],
            a: p[1],
            b: p[2],
            label: label || undefined,
          },
        };
        break;
      case "rotateDart":
      case "closeDart":
        if (!dartId) return null;
        built = {
          ...base,
          label: toolId,
          type: "dartMove",
          dartId,
          to: p[0],
          keep: toolId === "rotateDart" ? "dart" : "gap",
        };
        break;
      case "dartGathers":
        if (!dartId || !(amount > 0)) return null;
        built = {
          ...base,
          label: "dartGathers",
          type: "dartToGathers",
          dartId,
          margin: ptFrom(amount, unit),
        };
        break;
      case "notch":
        built = {
          ...base,
          label: "notch",
          type: "addMark",
          mark: {
            id: newId(),
            kind: "notch",
            at: p[0],
            label: label || undefined,
          },
        };
        break;
      case "markPoint":
        built = {
          ...base,
          label: "markPoint",
          type: "addMark",
          mark: {
            id: newId(),
            kind: "point",
            at: p[0],
            label: label || undefined,
          },
        };
        break;
      case "markLine":
        built = {
          ...base,
          label: "markLine",
          type: "addMark",
          mark: {
            id: newId(),
            kind: "line",
            a: p[0],
            b: p[1],
            label: label || undefined,
          },
        };
        break;
      case "removeMark":
        if (!markId) return null;
        built = { ...base, label: "removeMark", type: "removeMark", markId };
        break;
    }
    if (!built) return null;
    const r = applyOp(snapshotOf(piece), built);
    return r.ok
      ? { op: built, snap: r.snap, notes: r.notes }
      : { error: r.error };
  }, [
    toolId,
    session.picks,
    session.complete,
    amount,
    negative,
    unit,
    label,
    markKind,
    dartId,
    markId,
    piece,
    def.steps.length,
  ]);

  useEffect(() => {
    if (op && "snap" in op && op.snap.outline !== piece.outline) {
      alterUi.setPreview({ outline: op.snap.outline, marks: op.snap.marks });
    } else alterUi.setPreview(null);
    return () => alterUi.setPreview(null);
  }, [op, piece.outline]);

  function apply() {
    if (!op || !("op" in op)) return;
    const r = a.commit(piece, op.op);
    if (!r.ok) return setError(r.error);
    setError(null);
    setSummary(r.summary);
    if (def.steps.length > 0) session.restart();
  }

  return (
    <div className="flex flex-col gap-1.5">
      <Field label={t("alter.tools.choose")}>
        <select
          className={inputClass}
          value={toolId}
          onChange={(e) => setToolId(e.target.value as ToolId)}
        >
          {TOOLS.map((x) => (
            <option key={x.id} value={x.id}>
              {t(`alter.tools.${x.id}.title`)}
            </option>
          ))}
        </select>
      </Field>
      <p className={hintClass}>{t(`alter.tools.${def.id}.help`)}</p>
      {def.steps.length > 0 && (
        <>
          <ol className="list-decimal pl-5 text-xs">
            {def.steps.map((s, i) => (
              <li
                key={s.id}
                className={
                  session.picks.length === i && session.active
                    ? "font-bold"
                    : ""
                }
              >
                {t(`alter.pick.${s.id}`)}
                {i < session.picks.length ? " ✓" : ""}
              </li>
            ))}
          </ol>
          <div className="flex gap-1 flex-wrap">
            <button
              type="button"
              className={buttonClass}
              onClick={session.restart}
            >
              {session.picks.length === 0
                ? t("alter.startPicking")
                : t("alter.repick")}
            </button>
            <button
              type="button"
              className={buttonClass}
              onClick={session.undoPick}
              disabled={session.picks.length === 0}
            >
              {t("alter.undoPick")}
            </button>
            {session.active && (
              <button
                type="button"
                className={buttonClass}
                onClick={session.cancel}
              >
                {t("alter.cancelPicking")}
              </button>
            )}
          </div>
        </>
      )}
      {def.needsDart && (
        <Field label={t("alter.tools.whichDart")}>
          <select
            className={inputClass}
            value={dartId}
            onChange={(e) => setDartId(e.target.value)}
          >
            {darts.length === 0 && (
              <option value="">{t("alter.tools.noDarts")}</option>
            )}
            {darts.map((d) => (
              <option key={d.id} value={d.id}>
                {markName(t, d)}
              </option>
            ))}
          </select>
        </Field>
      )}
      {def.amount && (
        <div className="flex gap-2 items-end">
          <NumberInput
            label={t(`alter.tools.${def.id}.amount`, { unit })}
            value={amount}
            onChange={setAmount}
          />
          {(def.id === "slash" || def.id === "pivot") && (
            <label className="flex items-center gap-1 text-xs whitespace-nowrap pb-2">
              <input
                type="checkbox"
                checked={negative}
                onChange={(e) => setNegative(e.target.checked)}
              />
              {t("alter.overlap")}
            </label>
          )}
        </div>
      )}
      {(def.id === "slash" || def.id === "pivot") && !negative && (
        <Field label={t("alter.tools.gapMark")}>
          <select
            className={inputClass}
            value={markKind}
            onChange={(e) =>
              setMarkKind(e.target.value as "dart" | "gap" | "none")
            }
          >
            <option value="gap">{t("alter.mark.gap")}</option>
            <option value="dart">{t("alter.mark.dart")}</option>
            <option value="none">{t("alter.tools.noMark")}</option>
          </select>
        </Field>
      )}
      {def.label && (
        <Field label={t("alter.tools.label")}>
          <input
            className={inputClass}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
          />
        </Field>
      )}
      {def.id === "removeMark" && (
        <Field label={t("alter.tools.whichMark")}>
          <select
            className={inputClass}
            value={markId}
            onChange={(e) => setMarkId(e.target.value)}
          >
            {marks.length === 0 && (
              <option value="">{t("alter.tools.noMarks")}</option>
            )}
            {marks.map((m) => (
              <option key={m.id} value={m.id}>
                {markName(t, m)}
              </option>
            ))}
          </select>
        </Field>
      )}
      {op &&
        "notes" in op &&
        op.notes.map((n) => (
          <p key={n} className="text-xs font-bold">
            ⚠ {t(`alter.note.${n}`)}
          </p>
        ))}
      {((op && "error" in op) || error) && (
        <p className="text-xs font-bold text-red-700 dark:text-red-400">
          {t(`alter.error.${op && "error" in op ? op.error : error}`)}
        </p>
      )}
      <button
        type="button"
        className={primaryClass}
        disabled={!op || !("op" in op)}
        onClick={apply}
      >
        {t("alter.apply")}
      </button>
      {summary && <SummaryView t={t} summary={summary} unit={unit} />}
    </div>
  );
}

export type { Pt };
