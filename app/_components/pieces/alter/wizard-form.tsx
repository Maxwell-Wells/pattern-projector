"use client";

import { useEffect, useMemo, useState } from "react";
import { alterUi } from "@/_hooks/use-alter-ui";
import {
  AlterOp,
  Piece,
  WIZARDS,
  applyOp,
  buildWizardOp,
  Snapshot,
  snapshotOf,
  wizardById,
} from "@/_lib/pieces";
import { PiecesT } from "../piece-text";
import {
  Field,
  NumberInput,
  buttonClass,
  fmt,
  hintClass,
  primaryClass,
  ptFrom,
  ptTo,
} from "./ui";
import { CommitSummary, useAlterations } from "./use-alterations";
import { usePickSession } from "./use-pick-session";
import { SummaryView } from "./summary";

/**
 * One guided alteration: pick lines on the piece, enter an amount, see the
 * preview, apply. Also used step by step by recipes.
 */
export default function WizardForm({
  t,
  piece,
  wizardId,
  onWizardChange,
  initialAmount,
  initialOpts,
  onApplied,
  locked,
}: {
  t: PiecesT;
  piece: Piece;
  wizardId: string;
  onWizardChange?: (id: string) => void;
  /** Amount in pt to prefill (recipes). */
  initialAmount?: number;
  initialOpts?: Record<string, number | boolean>;
  onApplied?: () => void;
  locked?: boolean;
}) {
  const a = useAlterations();
  const unit = a.unit;
  const wiz = wizardById(wizardId);
  const kinds = useMemo(() => (wiz ? wiz.steps.map((s) => s.kind) : []), [wiz]);
  const session = usePickSession(piece, kinds);
  const [amount, setAmount] = useState<number>(
    initialAmount !== undefined ? ptTo(Math.abs(initialAmount), unit) : NaN,
  );
  const [negative, setNegative] = useState(
    initialAmount !== undefined && initialAmount < 0,
  );
  const [opts, setOpts] = useState<Record<string, number>>({});
  const [summary, setSummary] = useState<CommitSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSummary(null);
    setError(null);
    if (initialAmount !== undefined) {
      setAmount(ptTo(Math.abs(initialAmount), unit));
      setNegative(initialAmount < 0);
    }
    const o: Record<string, number> = {};
    for (const d of wiz?.options ?? []) {
      const init = initialOpts?.[d.id];
      o[d.id] = ptTo(Number(init ?? d.default), unit);
    }
    setOpts(o);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wizardId, initialAmount]);

  const built = useMemo((): Built | null => {
    if (!wiz || !session.complete || !Number.isFinite(amount) || amount <= 0) {
      return null;
    }
    const o: Record<string, number> = {};
    for (const d of wiz.options) o[d.id] = ptFrom(opts[d.id] ?? 0, unit);
    const r = buildWizardOp(wiz.id, {
      picks: session.picks,
      amount: ptFrom(amount, unit) * (negative ? -1 : 1),
      opts: o,
      grain: piece.grainline,
    });
    if (!r.ok) return { ok: false, error: r.error };
    const applied = applyOp(snapshotOf(piece), r.op);
    return applied.ok
      ? { ok: true, op: r.op, snap: applied.snap, notes: applied.notes }
      : { ok: false, error: applied.error };
  }, [
    wiz,
    session.complete,
    session.picks,
    amount,
    negative,
    opts,
    unit,
    piece,
  ]);

  useEffect(() => {
    if (built && built.ok) {
      alterUi.setPreview({
        outline: built.snap.outline,
        marks: built.snap.marks,
      });
    } else {
      alterUi.setPreview(null);
    }
    return () => alterUi.setPreview(null);
  }, [built]);

  if (!wiz) return null;
  const err = built && !built.ok ? built.error : null;

  function apply() {
    if (!built || !built.ok) return;
    const r = a.commit(piece, built.op);
    if (!r.ok) {
      setError(r.error);
      return;
    }
    setError(null);
    setSummary(r.summary);
    session.restart();
    onApplied?.();
  }

  return (
    <div className="flex flex-col gap-1.5">
      {!locked && (
        <Field label={t("alter.wizard.choose")}>
          <select
            className="p-1.5 bg-gray-50 border border-gray-300 text-sm rounded-md dark:bg-black dark:border-gray-600 w-full"
            value={wizardId}
            onChange={(e) => onWizardChange?.(e.target.value)}
          >
            {WIZARDS.map((w) => (
              <option key={w.id} value={w.id}>
                {t(`alter.wizard.${w.id}.title`)}
              </option>
            ))}
          </select>
        </Field>
      )}
      <p className={hintClass}>{t(`alter.wizard.${wiz.id}.help`)}</p>
      <ol className="list-decimal pl-5 text-xs flex flex-col gap-0.5">
        {wiz.steps.map((s, i) => (
          <li
            key={s.id}
            className={
              session.picks.length === i && session.active ? "font-bold" : ""
            }
          >
            {t(`alter.pick.${s.id}`)}
            {i < session.picks.length ? " ✓" : ""}
          </li>
        ))}
      </ol>
      <div className="flex gap-1 flex-wrap">
        <button type="button" className={buttonClass} onClick={session.restart}>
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
      <div className="flex gap-2 items-end">
        <NumberInput
          label={t("alter.amount", { unit })}
          value={amount}
          onChange={setAmount}
        />
        <label className="flex items-center gap-1 text-xs whitespace-nowrap pb-2">
          <input
            type="checkbox"
            checked={negative}
            onChange={(e) => setNegative(e.target.checked)}
          />
          {t("alter.reverse")}
        </label>
      </div>
      <p className={hintClass}>{t(`alter.wizard.${wiz.id}.amountHelp`)}</p>
      {wiz.options.map((d) => (
        <NumberInput
          key={d.id}
          label={t(`alter.option.${d.id}`, { unit })}
          value={opts[d.id] ?? NaN}
          onChange={(v) => setOpts((o) => ({ ...o, [d.id]: v }))}
        />
      ))}
      {built && built.ok && (
        <p className="text-xs">
          {t("alter.previewInfo", {
            area: fmt(
              Math.abs(areaOf(built.snap.outline) - areaOf(piece.outline)) /
                (unit === "cm" ? (72 / 2.54) ** 2 : 72 ** 2),
              1,
            ),
            sign:
              areaOf(built.snap.outline) >= areaOf(piece.outline) ? "+" : "-",
            unit,
          })}
        </p>
      )}
      {built &&
        built.ok &&
        built.notes.map((n) => (
          <p key={n} className="text-xs font-bold">
            ⚠ {t(`alter.note.${n}`)}
          </p>
        ))}
      {(err || error) && (
        <p className="text-xs font-bold text-red-700 dark:text-red-400">
          {t(`alter.error.${err ?? error}`)}
        </p>
      )}
      <button
        type="button"
        className={primaryClass}
        disabled={!built || !built.ok}
        onClick={apply}
      >
        {t("alter.apply")}
      </button>
      <p className={hintClass}>{t(`alter.affects.${wiz.affects}`)}</p>
      {summary && <SummaryView t={t} summary={summary} unit={unit} />}
    </div>
  );
}

type Built =
  | { ok: false; error: string }
  | { ok: true; op: AlterOp; snap: Snapshot; notes: string[] };

function areaOf(poly: { x: number; y: number }[]): number {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    s += p.x * q.y - q.x * p.y;
  }
  return Math.abs(s / 2);
}
