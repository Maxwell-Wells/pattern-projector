"use client";

import { useState } from "react";
import { alterUi, useAlterUi } from "@/_hooks/use-alter-ui";
import { canRedo, canUndo, isGeometryAltered } from "@/_lib/pieces";
import { Piece } from "@/_lib/pieces";
import { PiecesT, pieceTitle } from "../piece-text";
import { buttonClass, hintClass, activeClass, fmt, ptTo } from "./ui";
import { useAlterations } from "./use-alterations";
import WizardForm from "./wizard-form";
import ToolsForm from "./tools-form";
import MuslinForm from "./muslin-form";
import RecipesForm from "./recipes-form";
import SeamsForm from "./seams-form";

type Mode = "guided" | "tools" | "muslin" | "recipes" | "seams";

function Flags({ t, piece }: { t: PiecesT; piece: Piece }) {
  const a = useAlterations();
  const unit = a.unit;
  const flags = piece.reviewFlags ?? [];
  if (flags.length === 0) return null;
  return (
    <div className="border border-amber-600 rounded-md p-1.5 flex flex-col gap-1">
      <p className="text-xs font-bold">{t("alter.review.title")}</p>
      {flags.map((f) => (
        <div key={f.id} className="text-xs flex justify-between gap-1">
          <span>
            ⚠{" "}
            {f.kind === "seam"
              ? t("alter.review.seam", {
                  from: f.fromName || t("untitled"),
                  op: t(`alter.opName.${String(f.data.op)}`),
                  pair: String(f.data.pair),
                  before: fmt(ptTo(Number(f.data.before), unit), 2),
                  after: fmt(ptTo(Number(f.data.after), unit), 2),
                  unit,
                })
              : t("alter.review.link", {
                  from: f.fromName || t("untitled"),
                  op: t(`alter.opName.${String(f.data.op)}`),
                })}
          </span>
          <button
            type="button"
            className="underline shrink-0"
            onClick={() => a.dismiss(piece, f.id)}
          >
            {t("alter.review.dismiss")}
          </button>
        </div>
      ))}
    </div>
  );
}

function History({ t, piece }: { t: PiecesT; piece: Piece }) {
  const a = useAlterations();
  const ui = useAlterUi();
  const alt = piece.alteration;
  const others = a.pieces.pieces.filter((p) => p.id !== piece.id);
  const links = alt?.links ?? [];
  return (
    <div className="flex flex-col gap-1.5 border-t border-gray-300 dark:border-gray-700 pt-2">
      <h3 className="font-bold text-sm">{t("alter.history.title")}</h3>
      <div className="flex gap-1 flex-wrap">
        <button
          type="button"
          className={buttonClass}
          disabled={!canUndo(piece)}
          onClick={() => a.undo(piece)}
        >
          {t("alter.history.undo")}
        </button>
        <button
          type="button"
          className={buttonClass}
          disabled={!canRedo(piece)}
          onClick={() => a.redo(piece)}
        >
          {t("alter.history.redo")}
        </button>
        <button
          type="button"
          className={buttonClass}
          disabled={!canUndo(piece)}
          onClick={() => a.revert(piece)}
        >
          {t("alter.history.revert")}
        </button>
      </div>
      {alt && alt.ops.length > 0 ? (
        <ol className="list-decimal pl-5 text-xs">
          {alt.ops.map((op, i) => (
            <li
              key={op.id}
              className={i >= alt.cursor ? "opacity-50 line-through" : ""}
            >
              {t(`alter.opName.${op.label}`)}
            </li>
          ))}
        </ol>
      ) : (
        <p className={hintClass}>{t("alter.history.none")}</p>
      )}
      <p className={hintClass}>
        {isGeometryAltered(piece)
          ? t("alter.history.altered")
          : t("alter.history.original")}
      </p>
      <label className="text-xs flex items-center gap-1">
        <input
          type="checkbox"
          checked={ui.showOriginal}
          onChange={(e) => alterUi.set({ showOriginal: e.target.checked })}
        />
        {t("alter.history.showOriginal")}
      </label>
      {alt && alt.ops.length > 0 && (
        <button
          type="button"
          className={buttonClass}
          onClick={() => {
            if (window.confirm(t("alter.history.acceptConfirm")))
              a.accept(piece);
          }}
        >
          {t("alter.history.accept")}
        </button>
      )}
      {others.length > 0 && (
        <details className="text-xs">
          <summary className="cursor-pointer">
            {t("alter.links.title", { n: links.length })}
          </summary>
          <p className={hintClass}>{t("alter.links.help")}</p>
          {others.map((p) => (
            <label key={p.id} className="flex items-center gap-1">
              <input
                type="checkbox"
                checked={links.includes(p.id)}
                onChange={(e) =>
                  a.setLinks(
                    piece,
                    e.target.checked
                      ? [...links, p.id]
                      : links.filter((x) => x !== p.id),
                  )
                }
              />
              {pieceTitle(t, p)}
            </label>
          ))}
        </details>
      )}
    </div>
  );
}

export default function AlterPanel({ t }: { t: PiecesT }) {
  const a = useAlterations();
  const piece = a.pieces.selected;
  const [mode, setMode] = useState<Mode>("guided");
  const [wizard, setWizard] = useState("lengthen");
  const modes: Mode[] = ["guided", "tools", "muslin", "recipes", "seams"];

  return (
    <div className="flex flex-col gap-2">
      <p className={hintClass}>{t("alter.intro")}</p>
      {!piece && <p className="text-xs font-bold">{t("alter.selectPiece")}</p>}
      {piece &&
        piece.source.kind === "shape" &&
        piece.generated === undefined && (
          <p className="text-xs font-bold">{t("alter.shapeNotSupported")}</p>
        )}
      <div className="flex flex-wrap gap-1">
        {modes.map((m) => (
          <button
            key={m}
            type="button"
            className={`${buttonClass} ${mode === m ? activeClass : ""}`}
            onClick={() => setMode(m)}
          >
            {t(`alter.mode.${m}`)}
          </button>
        ))}
      </div>
      {piece && <Flags t={t} piece={piece} />}
      {mode === "seams" ? (
        <SeamsForm t={t} piece={piece} />
      ) : (
        piece &&
        !(piece.source.kind === "shape") && (
          <>
            {mode === "guided" && (
              <WizardForm
                t={t}
                piece={piece}
                wizardId={wizard}
                onWizardChange={setWizard}
              />
            )}
            {mode === "tools" && <ToolsForm t={t} piece={piece} />}
            {mode === "muslin" && <MuslinForm t={t} piece={piece} />}
            {mode === "recipes" && <RecipesForm t={t} piece={piece} />}
          </>
        )
      )}
      {piece && piece.source.kind !== "shape" && (
        <History t={t} piece={piece} />
      )}
    </div>
  );
}
