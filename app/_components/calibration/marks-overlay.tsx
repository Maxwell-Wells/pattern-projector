import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/_components/buttons/button";
import { ButtonStyle } from "@/_components/theme/styles";
import { Point } from "@/_lib/point";
import {
  MAX_REFERENCE_MARKS,
  ReferenceMark,
  nextMarkLabel,
  suggestMarkPosition,
} from "@/_lib/calibration-profiles";
import {
  reRegisterCalibration,
  screenToTable,
  tableToScreen,
  unitsToScreen,
} from "@/_lib/calibration-corrections";
import { drawCrosshair } from "@/_lib/calibration-patterns";
import { CM } from "@/_lib/unit";
import ProjectionCanvas from "./projection-canvas";
import DockedCard, { NumberField } from "./docked-card";

export type MarksMode = "edit" | "check" | "reregister";

const GRAB_RADIUS_PX = 48;

function fmt(n: number, digits = 2) {
  return (Math.round(n * 10 ** digits) / 10 ** digits).toFixed(digits);
}

/**
 * Reference marks (CAL-05): place them while calibrating, project them for a
 * one-glance drift check, and re-register the calibration from them.
 */
export default function MarksOverlay({
  mode,
  setMode,
  marks,
  onMarksChange,
  points,
  width,
  height,
  unitOfMeasure,
  color,
  onApplyReregister,
  onRecalibrate,
  onClose,
}: {
  mode: MarksMode;
  setMode: (m: MarksMode) => void;
  marks: ReferenceMark[];
  onMarksChange: (marks: ReferenceMark[]) => void;
  points: Point[];
  width: number;
  height: number;
  unitOfMeasure: string;
  color: string;
  onApplyReregister: (points: Point[]) => void;
  onRecalibrate: () => void;
  onClose: () => void;
}) {
  const t = useTranslations("DriftCheck");
  const r = useTranslations("ReferenceMarks");
  const c = useTranslations("CalibrationTools");
  const [selected, setSelected] = useState<string | null>(
    marks[0]?.label ?? null,
  );
  const [dragging, setDragging] = useState(false);
  // Observed positions (table units, current calibration frame) for re-registering.
  const [observed, setObserved] = useState<Record<string, Point>>({});
  const [allowScale, setAllowScale] = useState(false);
  const unit = unitOfMeasure.toLowerCase();
  const arm = unitOfMeasure === CM ? 2.5 : 1;
  const valid = points.length === 4;

  useEffect(() => {
    if (mode !== "reregister") {
      setObserved({});
    }
  }, [mode]);

  const positionOf = useCallback(
    (m: ReferenceMark): Point =>
      mode === "reregister" && observed[m.label] ? observed[m.label] : m,
    [mode, observed],
  );

  const draw = useCallback(
    (ctx: CanvasRenderingContext2D) => {
      if (!valid) return;
      const h = unitsToScreen(points, width, height);
      for (const m of marks) {
        drawCrosshair(
          ctx,
          h,
          positionOf(m),
          arm,
          m.label,
          color,
          mode !== "check" && m.label === selected,
        );
      }
    },
    [
      valid,
      points,
      width,
      height,
      marks,
      positionOf,
      arm,
      color,
      mode,
      selected,
    ],
  );

  const moveSelected = useCallback(
    (screen: Point) => {
      if (!selected || !valid) return;
      const p = screenToTable(screen, points, width, height);
      if (mode === "edit") {
        onMarksChange(
          marks.map((m) =>
            m.label === selected ? { ...m, x: p.x, y: p.y } : m,
          ),
        );
      } else if (mode === "reregister") {
        setObserved((o) => ({ ...o, [selected]: p }));
      }
    },
    [selected, valid, points, width, height, mode, marks, onMarksChange],
  );

  function handlePointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!valid) return;
    const p = { x: e.clientX, y: e.clientY };
    let best: string | null = null;
    let bestDist = GRAB_RADIUS_PX;
    for (const m of marks) {
      const s = tableToScreen(positionOf(m), points, width, height);
      const d = Math.hypot(s.x - p.x, s.y - p.y);
      if (d < bestDist) {
        best = m.label;
        bestDist = d;
      }
    }
    if (best) {
      setSelected(best);
      setDragging(true);
      e.currentTarget.setPointerCapture(e.pointerId);
    }
  }

  function handlePointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (dragging) {
      moveSelected({ x: e.clientX, y: e.clientY });
    }
  }

  // Arrow keys nudge the selected crosshair. Capture on window so the
  // calibration corner nudging doesn't also run.
  useEffect(() => {
    if (mode === "check") return;
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "SELECT"))
        return;
      const step = e.shiftKey ? 10 : 1;
      const delta: Record<string, Point> = {
        ArrowUp: { x: 0, y: -step },
        ArrowDown: { x: 0, y: step },
        ArrowLeft: { x: -step, y: 0 },
        ArrowRight: { x: step, y: 0 },
      };
      const dd = delta[e.key];
      if (!dd || !selected || !valid) return;
      const m = marks.find((mm) => mm.label === selected);
      if (!m) return;
      e.preventDefault();
      e.stopPropagation();
      const s = tableToScreen(positionOf(m), points, width, height);
      moveSelected({ x: s.x + dd.x, y: s.y + dd.y });
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [
    mode,
    selected,
    valid,
    marks,
    positionOf,
    points,
    width,
    height,
    moveSelected,
  ]);

  const reregistration = useMemo(() => {
    if (mode !== "reregister" || !valid || marks.length === 0) return null;
    const obs = marks.map((m) => observed[m.label] ?? { x: m.x, y: m.y });
    return reRegisterCalibration(points, width, height, marks, obs, allowScale);
  }, [mode, valid, marks, observed, points, width, height, allowScale]);

  const residualLimit = unitOfMeasure === CM ? 0.1 : 0.04;

  function addMark() {
    const label = nextMarkLabel(marks);
    if (!label) return;
    const p = suggestMarkPosition(label, width, height);
    onMarksChange([...marks, { label, x: p.x, y: p.y }]);
    setSelected(label);
  }

  let card;
  if (mode === "edit") {
    card = (
      <DockedCard
        wide
        title={r("title")}
        actions={<Button onClick={onClose}>{c("done")}</Button>}
      >
        <p>{r("description")}</p>
        {marks.length === 0 && (
          <p className="mt-2 text-gray-500">{r("none")}</p>
        )}
        <ul className="mt-2 flex flex-col gap-1">
          {marks.map((m) => (
            <li
              key={m.label}
              className={`flex items-center gap-3 p-1 rounded ${m.label === selected ? "bg-purple-100 dark:bg-purple-900" : ""}`}
              onClick={() => setSelected(m.label)}
            >
              <span className="font-bold w-4">{m.label}</span>
              <NumberField
                id={`mark-${m.label}-x`}
                label={r("x")}
                value={fmt(m.x)}
                suffix={unit}
                onChange={(v) =>
                  onMarksChange(
                    marks.map((mm) =>
                      mm.label === m.label ? { ...mm, x: Number(v) || 0 } : mm,
                    ),
                  )
                }
              />
              <NumberField
                id={`mark-${m.label}-y`}
                label={r("y")}
                value={fmt(m.y)}
                suffix={unit}
                onChange={(v) =>
                  onMarksChange(
                    marks.map((mm) =>
                      mm.label === m.label ? { ...mm, y: Number(v) || 0 } : mm,
                    ),
                  )
                }
              />
              <Button
                className="!py-1 !px-2 ml-auto"
                onClick={() =>
                  onMarksChange(marks.filter((mm) => mm.label !== m.label))
                }
              >
                {r("remove")}
              </Button>
            </li>
          ))}
        </ul>
        <div className="flex items-center gap-2 mt-2">
          <Button
            onClick={addMark}
            className={marks.length >= MAX_REFERENCE_MARKS ? "opacity-50" : ""}
          >
            {r("add")}
          </Button>
          <span className="text-gray-500">{r("max")}</span>
        </div>
      </DockedCard>
    );
  } else if (marks.length === 0) {
    card = (
      <DockedCard
        title={t("title")}
        actions={<Button onClick={onClose}>{c("close")}</Button>}
      >
        <p>{t("noMarks")}</p>
      </DockedCard>
    );
  } else if (mode === "check") {
    card = (
      <DockedCard
        title={t("title")}
        actions={
          <>
            <Button onClick={onRecalibrate}>{t("recalibrate")}</Button>
            <Button onClick={() => setMode("reregister")}>{t("moved")}</Button>
            <Button style={ButtonStyle.FILLED} onClick={onClose}>
              {t("aligned")}
            </Button>
          </>
        }
      >
        <p className="font-semibold">{t("question")}</p>
      </DockedCard>
    );
  } else {
    const fit = reregistration?.fit;
    card = (
      <DockedCard
        wide
        title={t("reregisterTitle")}
        actions={
          <>
            <Button onClick={onRecalibrate}>{t("recalibrate")}</Button>
            <Button onClick={() => setMode("check")}>{c("cancel")}</Button>
            <Button
              style={ButtonStyle.FILLED}
              onClick={() => {
                if (reregistration) {
                  onApplyReregister(reregistration.points);
                }
              }}
            >
              {c("apply")}
            </Button>
          </>
        }
      >
        <p>{t("reregisterText")}</p>
        {marks.length === 1 && <p className="text-gray-500">{t("onlyOne")}</p>}
        <label className="flex items-center gap-2 mt-2">
          <input
            type="checkbox"
            checked={allowScale}
            disabled={marks.length < 2}
            onChange={(e) => setAllowScale(e.target.checked)}
          />
          {t("allowScale")}
        </label>
        {fit && (
          <div className="mt-2 font-mono" role="status">
            <div>
              {t("result", {
                dx: fmt(fit.tx),
                dy: fmt(fit.ty),
                unit,
                rotation: fmt(fit.rotationDeg, 3),
                scale: fmt(fit.scale, 4),
              })}
            </div>
            {marks.length > 2 || (marks.length === 2 && !allowScale) ? (
              <div
                className={
                  fit.maxResidual > residualLimit ? "text-red-700" : ""
                }
              >
                {t("residual", { max: fmt(fit.maxResidual, 3), unit })}
                {fit.maxResidual > residualLimit && (
                  <div>{t("residualHigh")}</div>
                )}
              </div>
            ) : null}
          </div>
        )}
      </DockedCard>
    );
  }

  return (
    <>
      <ProjectionCanvas
        draw={draw}
        className="z-[155]"
        interactive={mode !== "check"}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={() => setDragging(false)}
      />
      {card}
    </>
  );
}
