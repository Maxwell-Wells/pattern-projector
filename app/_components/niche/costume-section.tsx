"use client";

import { useState } from "react";
import { usePieces } from "@/_hooks/use-pieces";
import { useNiche } from "@/_hooks/use-niche";
import {
  UNASSIGNED,
  matchesPerformer,
  performerNames,
  cutAgainPiece,
} from "@/_lib/niche";
import { pieceTitle, usePiecesT } from "@/_components/pieces/piece-text";
import { useNicheT } from "./niche-text";
import { Field, Section, buttonClass, helpClass, inputClass } from "./ui";

/** Cut one piece again after an alteration: reset its cut marks, note why, bring it to the table. */
export function useCutAgain() {
  const pieces = usePieces();
  return (id: string, reason = "") => {
    pieces.updatePiece(id, (p) => cutAgainPiece(p, reason));
    pieces.select(id);
    pieces.bringToCenter(id);
  };
}

export function CostumeSection() {
  const t = useNicheT();
  const pc = usePiecesT();
  const pieces = usePieces();
  const niche = useNiche();
  const cutAgain = useCutAgain();
  const { doc } = niche;
  const [newName, setNewName] = useState("");
  const [reason, setReason] = useState("");
  const names = performerNames(pieces.pieces, doc.performers);
  const selected = pieces.selected;
  const visible = pieces.pieces.filter((p) =>
    matchesPerformer(p, doc.performerFilter),
  );

  return (
    <Section title={t("costume.title")}>
      <p className={helpClass}>{t("costume.help")}</p>
      <Field label={t("costume.filter")}>
        <select
          className={inputClass}
          value={doc.performerFilter ?? ""}
          onChange={(e) =>
            niche.updateDoc((d) => ({
              ...d,
              performerFilter: e.target.value === "" ? null : e.target.value,
            }))
          }
        >
          <option value="">{t("costume.all")}</option>
          {names.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
          <option value={UNASSIGNED}>{t("costume.unassigned")}</option>
        </select>
      </Field>
      <div className="flex items-end gap-1">
        <Field label={t("costume.addPerformer")}>
          <input
            className={inputClass}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
          />
        </Field>
        <button
          type="button"
          className={buttonClass}
          disabled={!newName.trim()}
          onClick={() => {
            const n = newName.trim();
            niche.updateDoc((d) => ({
              ...d,
              performers: [...d.performers, n],
            }));
            setNewName("");
          }}
        >
          {t("add")}
        </button>
      </div>
      {selected && (
        <div className="flex flex-col gap-1">
          <Field label={t("costume.performer")}>
            <input
              className={inputClass}
              list="niche-performers"
              value={selected.niche?.performer ?? ""}
              onChange={(e) =>
                pieces.updatePiece(selected.id, (p) => ({
                  ...p,
                  niche: { ...p.niche, performer: e.target.value || undefined },
                }))
              }
            />
          </Field>
          <datalist id="niche-performers">
            {names.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
          <Field label={t("costume.periodNote")}>
            <input
              className={inputClass}
              value={selected.niche?.periodNote ?? ""}
              placeholder={t("costume.periodPlaceholder")}
              onChange={(e) =>
                pieces.updatePiece(selected.id, (p) => ({
                  ...p,
                  niche: {
                    ...p.niche,
                    periodNote: e.target.value || undefined,
                  },
                }))
              }
            />
          </Field>
        </div>
      )}
      <Field label={t("costume.projectNote")}>
        <textarea
          className={inputClass}
          rows={2}
          value={doc.periodNote}
          placeholder={t("costume.projectNotePlaceholder")}
          onChange={(e) =>
            niche.updateDoc((d) => ({ ...d, periodNote: e.target.value }))
          }
        />
      </Field>
      <Field label={t("costume.cutAgainReason")}>
        <input
          className={inputClass}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </Field>
      <p className={helpClass}>{t("costume.cutAgainHelp")}</p>
      {visible.length === 0 ? (
        <p className={helpClass}>{t("costume.noPieces")}</p>
      ) : (
        <ul className="flex flex-col gap-0.5 text-sm">
          {visible.map((p) => (
            <li
              key={p.id}
              className={`flex items-center gap-1 rounded px-1 ${p.id === selected?.id ? "bg-purple-100 dark:bg-purple-900" : ""}`}
            >
              <button
                type="button"
                className="flex-1 text-left truncate"
                onClick={() => pieces.select(p.id)}
              >
                {pieceTitle(pc, p)}
                {p.niche?.performer && (
                  <span className="text-xs"> · {p.niche.performer}</span>
                )}
                {p.niche?.cutAgainCount ? (
                  <span
                    className="text-xs"
                    title={pc("cutAgainCount", {
                      count: p.niche.cutAgainCount,
                    })}
                  >
                    {" "}
                    · ↻{p.niche.cutAgainCount}
                  </span>
                ) : null}
              </button>
              <button
                type="button"
                className={buttonClass}
                onClick={() => cutAgain(p.id, reason)}
              >
                {t("costume.cutAgain")}
              </button>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
