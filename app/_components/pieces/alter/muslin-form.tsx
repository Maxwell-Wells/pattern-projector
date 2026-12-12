"use client";

import { useEffect, useMemo, useState } from "react";
import { alterUi } from "@/_hooks/use-alter-ui";
import { useLocalState } from "@/_hooks/use-local-state";
import {
  FeedbackEntry,
  Piece,
  feedbackToOps,
  newId,
  snapshotOf,
  validateEntry,
} from "@/_lib/pieces";
import { PiecesT } from "../piece-text";
import {
  Field,
  NumberInput,
  buttonClass,
  fmt,
  hintClass,
  inputClass,
  primaryClass,
  ptFrom,
  ptTo,
} from "./ui";
import { CommitSummary, useAlterations } from "./use-alterations";
import { PickKind, usePickSession } from "./use-pick-session";
import { SummaryView } from "./summary";

function parseEntries(json: string | null): FeedbackEntry[] {
  if (!json) return [];
  try {
    const raw = JSON.parse(json);
    return Array.isArray(raw)
      ? raw.filter(
          (e) =>
            e &&
            typeof e.id === "string" &&
            ["edge", "wedge", "local"].includes(e.kind) &&
            ["pinch", "add"].includes(e.mode) &&
            Number.isFinite(e.amount) &&
            Number.isFinite(e.at?.x) &&
            Number.isFinite(e.to?.x),
        )
      : [];
  } catch {
    return [];
  }
}

/** Muslin feedback (EDIT-05): enter what was pinned at the fitting. */
export default function MuslinForm({ t, piece }: { t: PiecesT; piece: Piece }) {
  const a = useAlterations();
  const unit = a.unit;
  const [entries, setEntries] = useLocalState<FeedbackEntry[]>(
    `muslin:${a.pieces.fileName}:${piece.id}`,
    parseEntries,
    (v) => JSON.stringify(v),
  );
  const [kind, setKind] = useState<FeedbackEntry["kind"]>("edge");
  const [mode, setMode] = useState<FeedbackEntry["mode"]>("pinch");
  const [amount, setAmount] = useState(NaN);
  const [length, setLength] = useState(NaN);
  const kinds: PickKind[] = useMemo(
    () =>
      kind === "local"
        ? ["edgePoint"]
        : ["edgePoint", kind === "edge" ? "edgePoint" : "point"],
    [kind],
  );
  const session = usePickSession(piece, kinds);
  const [summary, setSummary] = useState<CommitSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  const draft: FeedbackEntry | null = useMemo(() => {
    if (!session.complete || !(amount > 0)) return null;
    if (kind === "local" && !(length > 0)) return null;
    const e: FeedbackEntry = {
      id: newId(),
      kind,
      mode,
      at: session.picks[0],
      to: session.picks[1] ?? session.picks[0],
      amount: ptFrom(amount, unit),
      length: kind === "local" ? ptFrom(length, unit) : undefined,
    };
    return validateEntry(e) ? e : null;
  }, [session.complete, session.picks, amount, length, kind, mode, unit]);

  const result = useMemo(
    () => (entries.length ? feedbackToOps(snapshotOf(piece), entries) : null),
    [entries, piece],
  );
  useEffect(() => {
    if (result && result.ok) {
      alterUi.setPreview({
        outline: result.final.outline,
        marks: result.final.marks,
      });
    } else alterUi.setPreview(null);
    return () => alterUi.setPreview(null);
  }, [result]);

  function describe(e: FeedbackEntry): string {
    return t("alter.muslin.entry", {
      mode: t(`alter.muslin.${e.mode}`),
      kind: t(`alter.muslin.kind.${e.kind}`),
      amount: fmt(ptTo(e.amount, unit), 2),
      unit,
    });
  }

  function convert() {
    if (!result || !result.ok) return;
    const r = a.commit(piece, {
      id: newId(),
      label: "muslin",
      type: "compound",
      steps: result.ops,
    });
    if (!r.ok) return setError(r.error);
    setError(null);
    setSummary(r.summary);
    setEntries([]);
  }

  return (
    <div className="flex flex-col gap-1.5">
      <p className={hintClass}>{t("alter.muslin.help")}</p>
      <div className="flex gap-2">
        <Field label={t("alter.muslin.what")}>
          <select
            className={inputClass}
            value={mode}
            onChange={(e) => setMode(e.target.value as "pinch" | "add")}
          >
            <option value="pinch">{t("alter.muslin.pinch")}</option>
            <option value="add">{t("alter.muslin.add")}</option>
          </select>
        </Field>
        <Field label={t("alter.muslin.how")}>
          <select
            className={inputClass}
            value={kind}
            onChange={(e) => {
              setKind(e.target.value as FeedbackEntry["kind"]);
              alterUi.reset();
            }}
          >
            <option value="edge">{t("alter.muslin.kind.edge")}</option>
            <option value="wedge">{t("alter.muslin.kind.wedge")}</option>
            <option value="local">{t("alter.muslin.kind.local")}</option>
          </select>
        </Field>
      </div>
      <p className={hintClass}>{t(`alter.muslin.kindHelp.${kind}`)}</p>
      <NumberInput
        label={t("alter.amount", { unit })}
        value={amount}
        onChange={setAmount}
      />
      {kind === "local" && (
        <NumberInput
          label={t("alter.muslin.fade", { unit })}
          value={length}
          onChange={setLength}
        />
      )}
      <ol className="list-decimal pl-5 text-xs">
        {kinds.map((_, i) => (
          <li
            key={i}
            className={
              session.picks.length === i && session.active ? "font-bold" : ""
            }
          >
            {t(`alter.muslin.pick.${kind}.${i}`)}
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
          disabled={!draft}
          onClick={() => {
            if (!draft) return;
            setEntries([...entries, draft]);
            session.restart();
          }}
        >
          {t("alter.muslin.addEntry")}
        </button>
      </div>
      {entries.length > 0 && (
        <ul className="flex flex-col gap-0.5 text-xs">
          {entries.map((e) => (
            <li key={e.id} className="flex justify-between gap-1">
              <span>{describe(e)}</span>
              <button
                type="button"
                className="underline"
                onClick={() => setEntries(entries.filter((x) => x.id !== e.id))}
              >
                {t("alter.remove")}
              </button>
            </li>
          ))}
        </ul>
      )}
      {result && !result.ok && (
        <p className="text-xs font-bold text-red-700 dark:text-red-400">
          {t("alter.muslin.failed", {
            n: ((result as { index?: number }).index ?? 0) + 1,
          })}{" "}
          {t(`alter.error.${result.error}`)}
        </p>
      )}
      {error && (
        <p className="text-xs font-bold text-red-700">
          {t(`alter.error.${error}`)}
        </p>
      )}
      <button
        type="button"
        className={primaryClass}
        disabled={!result || !result.ok}
        onClick={convert}
      >
        {t("alter.muslin.convert")}
      </button>
      {summary && <SummaryView t={t} summary={summary} unit={unit} />}
    </div>
  );
}
