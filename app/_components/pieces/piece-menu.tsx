"use client";

/**
 * Floating at-the-table controls for the selected piece (POS-01), focus mode
 * (DISP-07) and cut tracking (TRK-01), plus their keyboard shortcuts.
 * Large buttons, hidden with the other menus when idle.
 */
import { useCallback, useEffect } from "react";
import { usePieces } from "@/_hooks/use-pieces";
import { isEditableTarget, useKeyDown } from "@/_hooks/use-key-down";
import { KeyCode } from "@/_lib/key-code";
import { IconButton } from "@/_components/buttons/icon-button";
import Tooltip from "@/_components/tooltip/tooltip";
import { visible } from "@/_components/theme/css-functions";
import KeyboardArrowLeftIcon from "@/_icons/keyboard-arrow-left";
import KeyboardArrowRightIcon from "@/_icons/keyboard-arrow-right";
import KeyboardArrowUpIcon from "@/_icons/keyboard-arrow-up";
import KeyboardArrowDownIcon from "@/_icons/keyboard-arrow-down";
import Rotate90DegreesCWIcon from "@/_icons/rotate-90-degrees-cw-icon";
import FlipHorizontalIcon from "@/_icons/flip-horizontal-icon";
import FlipVerticalIcon from "@/_icons/flip-vertical-icon";
import RotateToHorizontalIcon from "@/_icons/rotate-to-horizontal";
import RecenterIcon from "@/_icons/recenter-icon";
import CheckIcon from "@/_icons/check-icon";
import CloseIcon from "@/_icons/close-icon";
import FocusIcon from "@/_icons/focus-icon";
import UndoIcon from "@/_icons/undo-icon";
import WarningIcon from "@/_icons/warning-icon";
import { CM } from "@/_lib/unit";
import { CSS_PIXELS_PER_INCH } from "@/_lib/pixels-per-inch";
import { grainDeviation, materialKey, cutCount, progress } from "@/_lib/pieces";
import { materialName, pieceTitle, usePiecesT } from "./piece-text";
import { closeDraftPolygon } from "./pieces-interaction";

export default function PieceMenu({
  menusHidden,
  isCalibrating,
}: {
  menusHidden: boolean;
  isCalibrating: boolean;
}) {
  const pieces = usePieces();
  const t = usePiecesT();
  const { selected, state, settings, global, patternScale } = pieces;
  const active = !isCalibrating && !pieces.interactionDisabled;

  const nudgePx = (settings.nudgeMm / 25.4) * CSS_PIXELS_PER_INCH;
  const nudge = useCallback(
    (dx: number, dy: number) =>
      pieces.nudge({ x: dx * nudgePx, y: dy * nudgePx }),
    [pieces, nudgePx],
  );

  // Arrow keys nudge the selected piece (the whole page otherwise, see Draggable).
  useEffect(() => {
    if (!active || !selected) return;
    function onKey(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (isEditableTarget(e.target)) return;
      const m = e.shiftKey ? 10 : 1;
      const d: Record<string, [number, number]> = {
        ArrowLeft: [-m, 0],
        ArrowRight: [m, 0],
        ArrowUp: [0, -m],
        ArrowDown: [0, m],
      };
      const v = d[e.code];
      if (v) {
        e.preventDefault();
        nudge(v[0], v[1]);
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [active, selected, nudge]);

  const whenActive = (f: () => void) => () => {
    if (active) f();
  };
  useKeyDown(
    whenActive(() => pieces.setFocus(!state.focus)),
    [KeyCode.KeyF],
  );
  useKeyDown(
    whenActive(() => pieces.step(1)),
    [KeyCode.PageDown, KeyCode.KeyN],
  );
  useKeyDown(
    whenActive(() => pieces.step(-1)),
    [KeyCode.PageUp, KeyCode.KeyB],
  );
  useKeyDown(
    whenActive(() => pieces.markCut()),
    [KeyCode.KeyX],
  );
  useKeyDown(
    whenActive(() => pieces.unmarkCut()),
    [KeyCode.KeyU],
  );
  useKeyDown(
    whenActive(() => pieces.rotate(-settings.rotateStep)),
    [KeyCode.BracketLeft],
  );
  useKeyDown(
    whenActive(() => pieces.rotate(settings.rotateStep)),
    [KeyCode.BracketRight],
  );
  useKeyDown(
    whenActive(() => pieces.flip("horizontal")),
    [KeyCode.ShiftH],
  );
  useKeyDown(
    whenActive(() => pieces.flip("vertical")),
    [KeyCode.ShiftV],
  );
  useKeyDown(
    whenActive(() => pieces.alignGrain()),
    [KeyCode.KeyG],
  );
  useKeyDown(() => {
    if (pieces.tool !== "select") pieces.setTool("select");
    else if (state.focus) pieces.setFocus(false);
    else pieces.select(null);
  }, [KeyCode.Escape]);
  // Enter closes the polygon, Backspace removes its last point (only while a
  // creation tool is active, so Enter keeps working on focused buttons).
  const creating = pieces.tool !== "select";
  useEffect(() => {
    if (!creating) return;
    function onKey(e: KeyboardEvent) {
      if (isEditableTarget(e.target)) return;
      if (e.key === "Enter" && pieces.tool === "polygon") {
        e.preventDefault();
        closeDraftPolygon(pieces);
      } else if (e.key === "Backspace") {
        e.preventDefault();
        pieces.setDraft((d) => d.slice(0, -1));
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [creating, pieces]);

  // Clear transient messages after a while.
  const { message, setMessage } = pieces;
  useEffect(() => {
    if (!message || message === "detecting") return;
    const id = setTimeout(() => setMessage(null), 6000);
    return () => clearTimeout(id);
  }, [message, setMessage]);

  const show =
    active &&
    !menusHidden &&
    (selected !== null || state.focus || message !== null);
  if (!show) return null;

  const deviation = selected
    ? grainDeviation(selected, global, patternScale, settings.grainAxis)
    : null;
  const matKey = state.activeMaterial;
  const total = progress(pieces.pieces, matKey);
  const unit = pieces.unitOfMeasure === CM ? "mm" : "in";
  const nudgeLabel =
    unit === "mm"
      ? `${settings.nudgeMm} mm`
      : `${(settings.nudgeMm / 25.4).toFixed(3)}"`;

  function Action({
    label,
    onClick,
    children,
    activeState,
    disabled,
  }: {
    label: string;
    onClick: () => void;
    children: JSX.Element;
    activeState?: boolean;
    disabled?: boolean;
  }) {
    return (
      <Tooltip description={label} top>
        <IconButton
          border
          onClick={onClick}
          active={activeState}
          disabled={disabled}
          className="!p-3"
        >
          {children}
        </IconButton>
      </Tooltip>
    );
  }

  return (
    <menu
      className={`absolute bottom-2 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-2 p-2 rounded-lg bg-white/80 dark:bg-black/70 border border-gray-300 dark:border-gray-700 pointer-events-auto ${visible(show)}`}
    >
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-sm px-2">
        {selected && (
          <span className="font-bold text-base">{pieceTitle(t, selected)}</span>
        )}
        {selected &&
          selected.cuts
            .filter((c) => matKey === null || materialKey(c) === matKey)
            .map((c) => (
              <span key={c.id}>
                {materialName(t, c)} {cutCount(c)}/{c.quantity}
              </span>
            ))}
        <span className="text-gray-600 dark:text-gray-300">
          {t("progressAll", { cut: total.cut, total: total.total })}
        </span>
        {selected && (
          <span
            className={
              deviation !== null && Math.abs(deviation) > 0.05
                ? "font-bold"
                : ""
            }
          >
            {deviation === null ? (
              <span className="flex items-center gap-1">
                <WarningIcon ariaLabel={t("noGrainline")} /> {t("noGrainline")}
              </span>
            ) : Math.abs(deviation) <= 0.05 ? (
              t("grainOk")
            ) : (
              t("grainOff", { degrees: deviation.toFixed(1) })
            )}
          </span>
        )}
        {message && (
          <span className="font-bold">{t(`message.${message}`)}</span>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <Action label={t("previous")} onClick={() => pieces.step(-1)}>
          <KeyboardArrowLeftIcon ariaLabel={t("previous")} />
        </Action>
        <Action
          label={state.focus ? t("focusOff") : t("focusOn")}
          onClick={() => pieces.setFocus(!state.focus)}
          activeState={state.focus}
        >
          <FocusIcon ariaLabel={t("focusOn")} />
        </Action>
        <Action label={t("next")} onClick={() => pieces.step(1)}>
          <KeyboardArrowRightIcon ariaLabel={t("next")} />
        </Action>
        <span className="w-2" />
        <Action
          label={t("markCut")}
          onClick={pieces.markCut}
          disabled={!selected}
        >
          <CheckIcon ariaLabel={t("markCut")} />
        </Action>
        <Action
          label={t("unmarkCut")}
          onClick={pieces.unmarkCut}
          disabled={!selected}
        >
          <UndoIcon ariaLabel={t("unmarkCut")} />
        </Action>
        <span className="w-2" />
        <Action
          label={
            settings.grainLock
              ? t("rotateLocked")
              : t("rotateLeft", { degrees: settings.rotateStep })
          }
          onClick={() => pieces.rotate(-settings.rotateStep)}
          disabled={!selected}
        >
          <span className="block -scale-x-100">
            <Rotate90DegreesCWIcon
              ariaLabel={t("rotateLeft", { degrees: settings.rotateStep })}
            />
          </span>
        </Action>
        <Action
          label={
            settings.grainLock
              ? t("rotateLocked")
              : t("rotateRight", { degrees: settings.rotateStep })
          }
          onClick={() => pieces.rotate(settings.rotateStep)}
          disabled={!selected}
        >
          <Rotate90DegreesCWIcon
            ariaLabel={t("rotateRight", { degrees: settings.rotateStep })}
          />
        </Action>
        <Action
          label={settings.grainLock ? t("grainLockOn") : t("grainLockOff")}
          onClick={() => pieces.setSettings({ grainLock: !settings.grainLock })}
          activeState={settings.grainLock}
        >
          <span className="font-bold text-xs w-6 h-6 flex items-center justify-center">
            {settings.grainLock ? t("lockShort") : t("freeShort")}
          </span>
        </Action>
        <Action
          label={t("alignGrain")}
          onClick={pieces.alignGrain}
          disabled={!selected}
        >
          <RotateToHorizontalIcon ariaLabel={t("alignGrain")} />
        </Action>
        <Action
          label={t("flipHorizontal")}
          onClick={() => pieces.flip("horizontal")}
          disabled={!selected}
        >
          <FlipVerticalIcon ariaLabel={t("flipHorizontal")} />
        </Action>
        <Action
          label={t("flipVertical")}
          onClick={() => pieces.flip("vertical")}
          disabled={!selected}
        >
          <FlipHorizontalIcon ariaLabel={t("flipVertical")} />
        </Action>
        <Action
          label={t("bringToCenter")}
          onClick={() => pieces.bringToCenter()}
          disabled={!selected}
        >
          <RecenterIcon ariaLabel={t("bringToCenter")} />
        </Action>
        <span className="w-2" />
        <div
          className="grid grid-cols-3 gap-0.5"
          aria-label={t("nudge", { step: nudgeLabel })}
        >
          <span />
          <IconButton
            border
            className="!p-1"
            disabled={!selected}
            onClick={() => nudge(0, -1)}
          >
            <KeyboardArrowUpIcon ariaLabel={t("nudgeUp")} />
          </IconButton>
          <span />
          <IconButton
            border
            className="!p-1"
            disabled={!selected}
            onClick={() => nudge(-1, 0)}
          >
            <KeyboardArrowLeftIcon ariaLabel={t("nudgeLeft")} />
          </IconButton>
          <span className="text-[10px] leading-3 flex items-center justify-center text-center">
            {nudgeLabel}
          </span>
          <IconButton
            border
            className="!p-1"
            disabled={!selected}
            onClick={() => nudge(1, 0)}
          >
            <KeyboardArrowRightIcon ariaLabel={t("nudgeRight")} />
          </IconButton>
          <span />
          <IconButton
            border
            className="!p-1"
            disabled={!selected}
            onClick={() => nudge(0, 1)}
          >
            <KeyboardArrowDownIcon ariaLabel={t("nudgeDown")} />
          </IconButton>
          <span />
        </div>
        <Action
          label={t("deselect")}
          onClick={() =>
            state.focus ? pieces.setFocus(false) : pieces.select(null)
          }
        >
          <CloseIcon ariaLabel={t("deselect")} />
        </Action>
      </div>
    </menu>
  );
}
