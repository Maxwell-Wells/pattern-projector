"use client";

/**
 * Floating controls while marking (MARK-01/02/03/04/06): the current mark
 * with its method tip, previous / tick / next, wrong-side flip, the
 * marks / placement view and the shortcuts for them.
 */
import { useEffect } from "react";
import { useMarking } from "@/_hooks/use-marking";
import { usePieces } from "@/_hooks/use-pieces";
import { useKeyDown } from "@/_hooks/use-key-down";
import { useDrawingClaim } from "@/_hooks/use-drawing-claim";
import { shortcutKeys } from "@/_lib/shortcuts";
import { IconButton } from "@/_components/buttons/icon-button";
import Tooltip from "@/_components/tooltip/tooltip";
import { visible } from "@/_components/theme/css-functions";
import KeyboardArrowLeftIcon from "@/_icons/keyboard-arrow-left";
import KeyboardArrowRightIcon from "@/_icons/keyboard-arrow-right";
import CheckIcon from "@/_icons/check-icon";
import CloseIcon from "@/_icons/close-icon";
import FlipHorizontalIcon from "@/_icons/flip-horizontal-icon";
import { CM } from "@/_lib/unit";
import { checklistProgress, isDone, isPieceFullyCut } from "@/_lib/pieces";
import { markingLabel, methodTip, useMarkingT } from "./marking-text";
import { pieceTitle, usePiecesT } from "./piece-text";

export default function MarkingBar({ menusHidden }: { menusHidden: boolean }) {
  const pieces = usePieces();
  const m = useMarking();
  useDrawingClaim(Boolean(m.tool));
  const t = useMarkingT();
  const pt = usePiecesT();
  const { selected } = pieces;
  const enabled = !pieces.interactionDisabled;

  useKeyDown(() => {
    if (enabled) m.setActive(!m.active);
  }, shortcutKeys("marking.toggle"));
  useKeyDown(() => {
    if (enabled && m.active) m.tick();
  }, shortcutKeys("marking.tick"));
  useKeyDown(() => {
    if (enabled && m.active) m.step(-1);
  }, shortcutKeys("marking.previous"));
  useKeyDown(() => {
    if (enabled && m.active && selected) m.toggleWrongSide();
  }, shortcutKeys("marking.wrongSide"));
  // Escape cancels the marking tool (the piece menu skips it meanwhile).
  useEffect(() => {
    if (!m.tool) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") m.setTool(null);
      else if (e.key === "Backspace" && m.draft.length > 0) {
        const el = e.target as HTMLElement | null;
        if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
        e.preventDefault();
        m.undoPoint();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [m]);

  const show = enabled && m.active && !menusHidden;
  if (!show) return null;

  const metric = pieces.unitOfMeasure === CM;
  const prog = selected ? checklistProgress(selected, m.view) : null;
  const cur = m.current;
  const index = cur && selected ? (selected.markings ?? []).indexOf(cur) : -1;
  const tip = cur && m.settings.showTips ? methodTip(t, cur, m.settings) : null;
  const flipped = !!selected?.wrongSide && m.view === "marks";
  const needsCut = selected && !isPieceFullyCut(selected);

  return (
    <menu
      className={`absolute bottom-2 left-16 z-20 flex flex-col gap-1 p-1.5 rounded-lg max-w-[22rem] bg-white/85 dark:bg-black/75 border border-gray-300 dark:border-gray-700 pointer-events-auto text-sm ${visible(show)}`}
      aria-label={t("title")}
    >
      <div className="flex items-center gap-2 font-bold">
        <span>{t("modeOn")}</span>
        {selected && (
          <span className="font-normal truncate">
            {pieceTitle(pt, selected)}
          </span>
        )}
        <span className="flex-1" />
        <Tooltip description={t("exit")} top>
          <IconButton
            border
            onClick={() => m.setActive(false)}
            className="!p-1"
          >
            <CloseIcon ariaLabel={t("exit")} />
          </IconButton>
        </Tooltip>
      </div>
      {!selected && <p>{t("selectPiece")}</p>}
      {selected && (
        <>
          <div className="flex gap-1">
            <button
              type="button"
              className={`px-2 py-1 rounded-md border ${m.view === "marks" ? "bg-purple-600 text-white border-purple-600" : "border-gray-400"}`}
              onClick={() => m.setView("marks")}
            >
              {t("view.marks")}
            </button>
            <button
              type="button"
              className={`px-2 py-1 rounded-md border ${m.view === "placement" ? "bg-purple-600 text-white border-purple-600" : "border-gray-400"}`}
              onClick={() => m.setView("placement")}
            >
              {t("view.placement")}
            </button>
            {m.view === "marks" && (
              <Tooltip description={t("wrongSideHelp")} top>
                <IconButton
                  border
                  active={flipped}
                  onClick={m.toggleWrongSide}
                  className="!p-1.5"
                >
                  <FlipHorizontalIcon ariaLabel={t("wrongSide")} />
                </IconButton>
              </Tooltip>
            )}
          </div>
          {flipped && <p className="text-xs">{t("wrongSideOn")}</p>}
          {m.view === "placement" && (
            <p className="text-xs">{t("placementHelp")}</p>
          )}
          {needsCut && (
            <p className="text-xs text-gray-600 dark:text-gray-300">
              {t("notCutYet")}
            </p>
          )}
          {prog && prog.total > 0 ? (
            <>
              <div className="flex items-center gap-1">
                <Tooltip description={t("previousMark")} top>
                  <IconButton
                    border
                    onClick={() => m.step(-1)}
                    className="!p-1.5"
                  >
                    <KeyboardArrowLeftIcon ariaLabel={t("previousMark")} />
                  </IconButton>
                </Tooltip>
                <Tooltip description={t("tick")} top>
                  <IconButton
                    border
                    active={!!cur && isDone(selected, cur.id)}
                    onClick={() => m.tick()}
                    className="!p-1.5"
                    disabled={!cur}
                  >
                    <CheckIcon ariaLabel={t("tick")} />
                  </IconButton>
                </Tooltip>
                <Tooltip description={t("nextMark")} top>
                  <IconButton
                    border
                    onClick={() => m.step(1)}
                    className="!p-1.5"
                  >
                    <KeyboardArrowRightIcon ariaLabel={t("nextMark")} />
                  </IconButton>
                </Tooltip>
                <span className="ml-1 font-bold">
                  {t("progress", { done: prog.done, total: prog.total })}
                </span>
              </div>
              {cur ? (
                <p className="font-bold">
                  {markingLabel(t, cur, index, metric)}
                </p>
              ) : (
                <p className="font-bold">{t("allDone")}</p>
              )}
              {tip && (
                <p className="text-xs">
                  <b>{tip.method}.</b> {tip.tip}
                  {tip.testFirst && ` ${t("testFirst")}`}
                </p>
              )}
            </>
          ) : (
            <p className="text-xs">{t("noMarks")}</p>
          )}
        </>
      )}
    </menu>
  );
}
