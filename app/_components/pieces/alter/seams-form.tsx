"use client";

import { useEffect, useMemo, useState } from "react";
import { alterUi } from "@/_hooks/use-alter-ui";
import {
  Piece,
  Pt,
  SeamPair,
  edgeOf,
  newId,
  statusOk,
  walkPair,
  WalkResult,
} from "@/_lib/pieces";
import { PiecesT, pieceTitle } from "../piece-text";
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
import { useAlterations } from "./use-alterations";
import { usePickSession } from "./use-pick-session";

interface Slot {
  pieceId: string;
  from: Pt;
  to: Pt;
  backward: boolean;
}

function WalkTable({
  t,
  walk,
  unit,
}: {
  t: PiecesT;
  walk: WalkResult;
  unit: "cm" | "in";
}) {
  const u = (v: number) => fmt(ptTo(v, unit), 2);
  return (
    <div className="text-xs flex flex-col gap-0.5">
      <p>
        {t("alter.seams.lengths", {
          a: u(walk.lengthA),
          b: u(walk.lengthB),
          unit,
        })}
      </p>
      <p className="font-bold">
        {statusOk(walk.status) ? "✓ " : "⚠ "}
        {t(`alter.seams.status.${walk.status}`, { diff: u(walk.diff), unit })}
      </p>
      <p>{t("alter.seams.ratio", { ratio: fmt(walk.ratio, 3) })}</p>
      {walk.matchedBy === "none" ? (
        <p className={hintClass}>{t("alter.seams.noNotches")}</p>
      ) : (
        <>
          <p className={hintClass}>
            {t(`alter.seams.matched.${walk.matchedBy}`)}
            {walk.reversedB ? " " + t("alter.seams.reversed") : ""}
          </p>
          <table className="w-full text-left">
            <thead>
              <tr>
                <th>{t("alter.seams.segment")}</th>
                <th>A</th>
                <th>B</th>
                <th>{t("alter.seams.ease")}</th>
              </tr>
            </thead>
            <tbody>
              {walk.segments.map((s) => (
                <tr key={s.index}>
                  <td>{s.label ?? s.index + 1}</td>
                  <td>{u(s.lengthA)}</td>
                  <td>{u(s.lengthB)}</td>
                  <td>
                    {u(s.diff)} ({fmt(s.share * 100, 0)}%)
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}

/** Seam walking (EDIT-06). */
export default function SeamsForm({
  t,
  piece,
}: {
  t: PiecesT;
  piece: Piece | null;
}) {
  const a = useAlterations();
  const { pieces, unit, pairs, setPairs } = a;
  const session = usePickSession(piece, ["edgePoint", "edgePoint"]);
  const [slotA, setSlotA] = useState<Slot | null>(null);
  const [slotB, setSlotB] = useState<Slot | null>(null);
  const [backward, setBackward] = useState(false);
  const [name, setName] = useState("");
  const [intent, setIntent] = useState<"match" | "ease">("match");
  const [easeMin, setEaseMin] = useState(NaN);
  const [easeMax, setEaseMax] = useState(NaN);
  const [error, setError] = useState<string | null>(null);
  const [show, setShow] = useState<string | null>(null);

  const results = useMemo(
    () => pairs.map((p) => ({ pair: p, res: walkPair(p, pieces.pieces) })),
    [pairs, pieces.pieces],
  );

  useEffect(() => {
    const hl: { pieceId: string; chain: Pt[]; color?: string }[] = [];
    const p = pairs.find((x) => x.id === show);
    if (p) {
      for (const [ref, color] of [
        [p.a, "#16a34a"],
        [p.b, "#2563eb"],
      ] as const) {
        const pc = pieces.pieces.find((x) => x.id === ref.pieceId);
        if (!pc) continue;
        const e = edgeOf(pc, ref);
        if (e.ok) hl.push({ pieceId: pc.id, chain: e.edge.chain, color });
      }
    }
    alterUi.setHighlights(hl);
    return () => alterUi.setHighlights([]);
  }, [show, pairs, pieces.pieces]);

  const take = (set: (s: Slot) => void) => {
    if (!piece || !session.complete) return;
    set({
      pieceId: piece.id,
      from: session.picks[0],
      to: session.picks[1],
      backward,
    });
    session.restart();
  };

  function create() {
    if (!slotA || !slotB) return;
    if (slotA.pieceId === slotB.pieceId) return setError("samePiece");
    const pa = pieces.pieces.find((p) => p.id === slotA.pieceId);
    const pb = pieces.pieces.find((p) => p.id === slotB.pieceId);
    if (!pa || !pb) return setError("pieceMissing");
    const mk = (pc: Piece, s: Slot) => {
      const from = newId();
      const to = newId();
      const r = a.commit(pc, {
        id: newId(),
        label: "seamMarks",
        type: "compound",
        steps: [
          {
            id: newId(),
            label: "m",
            type: "addMark",
            mark: { id: from, kind: "point", at: s.from, label: "seam" },
          },
          {
            id: newId(),
            label: "m",
            type: "addMark",
            mark: { id: to, kind: "point", at: s.to, label: "seam" },
          },
        ],
      });
      return r.ok
        ? { pieceId: pc.id, fromMark: from, toMark: to, backward: s.backward }
        : null;
    };
    const ra = mk(pa, slotA);
    const rb = mk(pb, slotB);
    if (!ra || !rb) return setError("invalidOperation");
    const pair: SeamPair = {
      id: newId(),
      name: name.trim() || `${pieceTitle(t, pa)} / ${pieceTitle(t, pb)}`,
      a: ra,
      b: rb,
      reverseB: null,
      intent,
      easeMin:
        intent === "ease" && Number.isFinite(easeMin)
          ? ptFrom(easeMin, unit)
          : undefined,
      easeMax:
        intent === "ease" && Number.isFinite(easeMax)
          ? ptFrom(easeMax, unit)
          : undefined,
    };
    setPairs([...pairs, pair]);
    setSlotA(null);
    setSlotB(null);
    setName("");
    setError(null);
    setShow(pair.id);
  }

  const slotText = (s: Slot | null) => {
    if (!s) return t("alter.seams.notSet");
    const pc = pieces.pieces.find((p) => p.id === s.pieceId);
    return pc ? pieceTitle(t, pc) : "?";
  };

  return (
    <div className="flex flex-col gap-1.5">
      <p className={hintClass}>{t("alter.seams.help")}</p>
      {!piece ? (
        <p className={hintClass}>{t("alter.selectPiece")}</p>
      ) : (
        <>
          <ol className="list-decimal pl-5 text-xs">
            <li
              className={
                session.picks.length === 0 && session.active ? "font-bold" : ""
              }
            >
              {t("alter.seams.pickStart")}
            </li>
            <li
              className={
                session.picks.length === 1 && session.active ? "font-bold" : ""
              }
            >
              {t("alter.seams.pickEnd")}
            </li>
          </ol>
          <label className="flex items-center gap-1 text-xs">
            <input
              type="checkbox"
              checked={backward}
              onChange={(e) => setBackward(e.target.checked)}
            />
            {t("alter.seams.otherWay")}
          </label>
          <div className="flex gap-1 flex-wrap">
            <button
              type="button"
              className={buttonClass}
              onClick={session.restart}
            >
              {t("alter.startPicking")}
            </button>
            <button
              type="button"
              className={buttonClass}
              disabled={!session.complete}
              onClick={() => take(setSlotA)}
            >
              {t("alter.seams.useAsA")}
            </button>
            <button
              type="button"
              className={buttonClass}
              disabled={!session.complete}
              onClick={() => take(setSlotB)}
            >
              {t("alter.seams.useAsB")}
            </button>
          </div>
        </>
      )}
      <p className="text-xs">
        A: {slotText(slotA)} · B: {slotText(slotB)}
      </p>
      <Field label={t("alter.seams.name")}>
        <input
          className={inputClass}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </Field>
      <Field label={t("alter.seams.intent")}>
        <select
          className={inputClass}
          value={intent}
          onChange={(e) => setIntent(e.target.value as "match" | "ease")}
        >
          <option value="match">{t("alter.seams.intentMatch")}</option>
          <option value="ease">{t("alter.seams.intentEase")}</option>
        </select>
      </Field>
      {intent === "ease" && (
        <div className="flex gap-2">
          <NumberInput
            label={t("alter.seams.easeMin", { unit })}
            value={easeMin}
            onChange={setEaseMin}
          />
          <NumberInput
            label={t("alter.seams.easeMax", { unit })}
            value={easeMax}
            onChange={setEaseMax}
          />
        </div>
      )}
      {error && (
        <p className="text-xs font-bold text-red-700">
          {t(`alter.error.${error}`)}
        </p>
      )}
      <button
        type="button"
        className={primaryClass}
        disabled={!slotA || !slotB}
        onClick={create}
      >
        {t("alter.seams.create")}
      </button>
      {results.map(({ pair, res }) => (
        <div
          key={pair.id}
          className="border border-gray-300 dark:border-gray-600 rounded-md p-1.5 flex flex-col gap-1"
        >
          <div className="flex justify-between gap-1 text-xs font-bold">
            <span>{pair.name}</span>
            <span className="flex gap-2 font-normal">
              <button
                type="button"
                className="underline"
                onClick={() => setShow(show === pair.id ? null : pair.id)}
              >
                {show === pair.id
                  ? t("alter.seams.hide")
                  : t("alter.seams.show")}
              </button>
              <button
                type="button"
                className="underline"
                onClick={() => setPairs(pairs.filter((x) => x.id !== pair.id))}
              >
                {t("alter.remove")}
              </button>
            </span>
          </div>
          {res.ok ? (
            <WalkTable t={t} walk={res.walk} unit={unit} />
          ) : (
            <p className="text-xs font-bold text-red-700">
              {t(`alter.error.${res.error}`)}
            </p>
          )}
          <label className="text-xs flex items-center gap-1">
            {t("alter.seams.direction")}
            <select
              className="text-xs bg-transparent border border-gray-400 rounded"
              value={
                pair.reverseB === null ? "auto" : pair.reverseB ? "rev" : "same"
              }
              onChange={(e) =>
                setPairs(
                  pairs.map((x) =>
                    x.id === pair.id
                      ? {
                          ...x,
                          reverseB:
                            e.target.value === "auto"
                              ? null
                              : e.target.value === "rev",
                        }
                      : x,
                  ),
                )
              }
            >
              <option value="auto">{t("alter.seams.dirAuto")}</option>
              <option value="same">{t("alter.seams.dirSame")}</option>
              <option value="rev">{t("alter.seams.dirRev")}</option>
            </select>
          </label>
        </div>
      ))}
    </div>
  );
}
