"use client";

import { SeamImpact } from "@/_lib/pieces";
import { statusOk } from "@/_lib/pieces";
import { PiecesT } from "../piece-text";
import { CommitSummary } from "./use-alterations";
import { fmt, ptTo } from "./ui";

export function ImpactRow({
  t,
  impact,
  unit,
}: {
  t: PiecesT;
  impact: SeamImpact;
  unit: "cm" | "in";
}) {
  const ok = statusOk(impact.after.status);
  return (
    <li className="text-xs">
      {ok ? "✓ " : "⚠ "}
      {t("alter.impact", {
        pair: impact.pair.name,
        other: impact.other.name || t("untitled"),
        before: fmt(ptTo(impact.before.diff, unit), 2),
        after: fmt(ptTo(impact.after.diff, unit), 2),
        unit,
      })}
    </li>
  );
}

/** What an alteration did, including to related pieces (D#11). */
export function SummaryView({
  t,
  summary,
  unit,
}: {
  t: PiecesT;
  summary: CommitSummary;
  unit: "cm" | "in";
}) {
  return (
    <div className="border border-green-700 rounded-md p-1.5 text-xs flex flex-col gap-1">
      <p className="font-bold">{t("alter.applied")}</p>
      {summary.notes.map((n) => (
        <p key={n}>⚠ {t(`alter.note.${n}`)}</p>
      ))}
      {summary.impacts.length > 0 ? (
        <ul className="list-none flex flex-col gap-0.5">
          {summary.impacts.map((i) => (
            <ImpactRow key={i.pair.id} t={t} impact={i} unit={unit} />
          ))}
        </ul>
      ) : (
        <p>{t("alter.noSeamPairs")}</p>
      )}
      {summary.flagged.length > 0 && (
        <p className="font-bold">
          {t("alter.flaggedPieces", {
            names: summary.flagged
              .map((f) => f.name || t("untitled"))
              .join(", "),
          })}
        </p>
      )}
    </div>
  );
}
