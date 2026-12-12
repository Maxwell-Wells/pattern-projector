"use client";

import { useEffect, useMemo, useState } from "react";
import { alterUi } from "@/_hooks/use-alter-ui";
import { useLocalState } from "@/_hooks/use-local-state";
import {
  GradeRule,
  Piece,
  derivedPiece,
  gradeSnapshot,
  newId,
  proportionalSnapshot,
  snapshotOf,
  Pt,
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
import { useAlterations } from "./use-alterations";
import { usePickSession } from "./use-pick-session";

interface Rule {
  id: string;
  at: Pt;
  dx: number; // pt
  dy: number;
  label: string;
}

function parseRules(json: string | null): Rule[] {
  try {
    const raw = json ? JSON.parse(json) : [];
    return Array.isArray(raw)
      ? raw.filter(
          (r) =>
            r &&
            typeof r.id === "string" &&
            Number.isFinite(r.at?.x) &&
            Number.isFinite(r.at?.y) &&
            Number.isFinite(r.dx) &&
            Number.isFinite(r.dy),
        )
      : [];
  } catch {
    return [];
  }
}

/** Grading by grade rules per point (EDIT-09), plus a labelled proportional approximation. */
export default function GradeForm({
  t,
  piece,
}: {
  t: PiecesT;
  piece: Piece | null;
}) {
  const a = useAlterations();
  const unit = a.unit;
  const [rules, setRules] = useLocalState<Rule[]>(
    `gradeRules:${a.pieces.fileName}:${piece?.id ?? "-"}`,
    parseRules,
    (v) => JSON.stringify(v),
  );
  const session = usePickSession(piece, ["point"]);
  const [dx, setDx] = useState(NaN);
  const [dy, setDy] = useState(NaN);
  const [label, setLabel] = useState("");
  const [stepsText, setStepsText] = useState("-1, 1, 2");
  const [fx, setFx] = useState(110);
  const [fy, setFy] = useState(110);
  const [message, setMessage] = useState<string | null>(null);

  const steps = useMemo(
    () =>
      stepsText
        .split(/[,;\s]+/)
        .map((s) => parseFloat(s))
        .filter((n) => Number.isFinite(n) && n !== 0 && Math.abs(n) <= 10),
    [stepsText],
  );
  const gr: GradeRule[] = rules.map((r) => ({
    id: r.id,
    at: r.at,
    dx: r.dx,
    dy: r.dy,
    label: r.label,
  }));

  const previewStep = steps[steps.length - 1];
  useEffect(() => {
    if (piece && gr.length > 0 && previewStep !== undefined) {
      const r = gradeSnapshot(snapshotOf(piece), gr, previewStep);
      alterUi.setPreview(
        r.ok ? { outline: r.snap.outline, marks: r.snap.marks } : null,
      );
    } else alterUi.setPreview(null);
    return () => alterUi.setPreview(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [piece, rules, previewStep]);

  if (!piece)
    return <p className="text-xs font-bold">{t("alter.selectPiece")}</p>;

  function addRule() {
    if (!session.complete || !Number.isFinite(dx) || !Number.isFinite(dy))
      return;
    setRules([
      ...rules,
      {
        id: newId(),
        at: session.picks[0],
        dx: ptFrom(dx, unit),
        dy: ptFrom(dy, unit),
        label: label.trim(),
      },
    ]);
    setLabel("");
    session.restart();
  }

  function make() {
    if (!piece) return;
    const bb = piece.outline.map((p) => p.x);
    const width = Math.max(...bb) - Math.min(...bb);
    const made: Piece[] = [];
    let all = [...a.pieces.pieces];
    let k = 1;
    for (const step of steps) {
      const r = gradeSnapshot(snapshotOf(piece), gr, step);
      if (!r.ok) {
        setMessage(r.error);
        return;
      }
      const sign = step > 0 ? "+" : "";
      const np = derivedPiece(
        piece,
        all,
        r.snap,
        {
          kind: "grade",
          from: [piece.id],
          note: `${sign}${step}`,
          name: `${piece.name || t("untitled")} ${sign}${step}`,
          size: `${piece.size ? piece.size + " " : ""}${sign}${step}`,
        },
        { x: (width + 40) * k, y: 0 },
        a.pieces.fileName,
      );
      all = [...all, np];
      made.push(np);
      k++;
    }
    made.forEach((p) => a.pieces.addPiece(p, false));
    setMessage(`ok:${made.length}`);
  }

  function makeScaled() {
    if (!piece) return;
    const r = proportionalSnapshot(snapshotOf(piece), fx / 100, fy / 100);
    if (!r.ok) return setMessage(r.error);
    const width =
      Math.max(...piece.outline.map((p) => p.x)) -
      Math.min(...piece.outline.map((p) => p.x));
    const np = derivedPiece(
      piece,
      a.pieces.pieces,
      r.snap,
      {
        kind: "proportional",
        from: [piece.id],
        note: `${fx}% x ${fy}%`,
        name: `${piece.name || t("untitled")} (${t("grade.approxTag")})`,
        size: t("grade.approxSize", { fx, fy }),
      },
      { x: width + 40, y: 0 },
      a.pieces.fileName,
    );
    a.pieces.addPiece(np, false);
    setMessage("ok:1");
  }

  return (
    <div className="flex flex-col gap-1.5">
      <p className={hintClass}>{t("grade.help")}</p>
      <p className={hintClass}>{t("grade.axes")}</p>
      <div className="flex gap-1 flex-wrap">
        <button type="button" className={buttonClass} onClick={session.restart}>
          {t("grade.pickPoint")}
        </button>
        <span className="text-xs self-center">
          {session.complete ? "✓" : ""}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-1">
        <NumberInput
          label={t("grade.dx", { unit })}
          value={dx}
          onChange={setDx}
        />
        <NumberInput
          label={t("grade.dy", { unit })}
          value={dy}
          onChange={setDy}
        />
      </div>
      <Field label={t("grade.label")}>
        <input
          className={inputClass}
          value={label}
          onChange={(e) => setLabel(e.target.value)}
        />
      </Field>
      <button
        type="button"
        className={buttonClass}
        disabled={
          !session.complete || !Number.isFinite(dx) || !Number.isFinite(dy)
        }
        onClick={addRule}
      >
        {t("grade.addRule")}
      </button>
      {rules.map((r, i) => (
        <p key={r.id} className="text-xs flex justify-between gap-1">
          <span>
            {i + 1}. {r.label || t("grade.point")}: {fmt(ptTo(r.dx, unit), 2)} /{" "}
            {fmt(ptTo(r.dy, unit), 2)} {unit}
          </span>
          <button
            type="button"
            className="underline"
            onClick={() => setRules(rules.filter((x) => x.id !== r.id))}
          >
            {t("alter.remove")}
          </button>
        </p>
      ))}
      {rules.length > 0 && rules.length < 3 && (
        <p className="text-xs font-bold">{t("grade.fewRules")}</p>
      )}
      <Field label={t("grade.steps")}>
        <input
          className={inputClass}
          value={stepsText}
          onChange={(e) => setStepsText(e.target.value)}
        />
      </Field>
      <p className={hintClass}>{t("grade.stepsHelp")}</p>
      <button
        type="button"
        className={primaryClass}
        disabled={rules.length === 0 || steps.length === 0}
        onClick={make}
      >
        {t("grade.make", { n: steps.length })}
      </button>

      <div className="border border-amber-600 rounded-md p-1.5 flex flex-col gap-1">
        <h4 className="text-xs font-bold">{t("grade.approxTitle")}</h4>
        <p className="text-xs">{t("grade.approxWarn")}</p>
        <div className="grid grid-cols-2 gap-1">
          <NumberInput label={t("grade.fx")} value={fx} onChange={setFx} />
          <NumberInput label={t("grade.fy")} value={fy} onChange={setFy} />
        </div>
        <button type="button" className={buttonClass} onClick={makeScaled}>
          {t("grade.makeApprox")}
        </button>
      </div>
      {message && (
        <p className="text-xs font-bold">
          {message.startsWith("ok:")
            ? t("grade.created", { n: message.slice(3) })
            : t(`grade.error.${message}`)}
        </p>
      )}
    </div>
  );
}
