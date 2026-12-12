import React, { useEffect, useMemo, useRef } from "react";
import Matrix from "ml-matrix";
import { Point } from "@/_lib/point";
import { Line } from "@/_lib/interfaces/line";
import {
  getPerspectiveTransformFromPoints,
  transformPoint,
} from "@/_lib/geometry";
import { DisplaySettings, strokeColor } from "@/_lib/display-settings";
import { CM } from "@/_lib/unit";
import {
  checkGridLines,
  dragKit,
  getSquareSize,
  hitTestKit,
  KitTarget,
  rulerGeometry,
  testSquareGeometry,
  TestKitSettings,
} from "@/_lib/test-kit";

const ALERT_COLOR = "#dc2626";

/**
 * Draws the calibration verification test kit (CAL-04) and the calibration
 * status line (TRUST-01) on the projection. The kit is positioned on the
 * table (in calibration units), independent of the pattern's position and
 * scale, and its elements can be dragged.
 */
export default function VerificationCanvas({
  points,
  width,
  height,
  displaySettings,
  showKit,
  testKit,
  setTestKit,
  dragEnabled,
  statusText,
  showStatus,
  statusAlert,
}: {
  points: Point[];
  width: number;
  height: number;
  displaySettings: DisplaySettings;
  showKit: boolean;
  testKit: TestKitSettings;
  setTestKit: (settings: TestKitSettings) => void;
  dragEnabled: boolean;
  statusText: string;
  showStatus: boolean;
  statusAlert: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Calibration units to screen pixels, and back.
  const transforms = useMemo(() => {
    if (points.length !== 4) return null;
    try {
      return {
        toScreen: getPerspectiveTransformFromPoints(
          points,
          width,
          height,
          1.0,
          false,
        ),
        toUnits: getPerspectiveTransformFromPoints(
          points,
          width,
          height,
          1.0,
          true,
        ),
      };
    } catch (e) {
      return null;
    }
  }, [points, width, height]);

  // Keep the latest values for the native event listeners.
  const latest = useRef({ testKit, setTestKit, transforms, width, height });
  latest.current = { testKit, setTestKit, transforms, width, height };

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (transforms === null) return;
    const color = strokeColor(displaySettings.theme);
    if (showKit) {
      drawKit(ctx, transforms.toScreen, testKit, width, height, color);
    }
    if (showStatus && statusText) {
      drawStatus(
        ctx,
        transforms.toScreen,
        height,
        statusText,
        statusAlert ? ALERT_COLOR : color,
        statusAlert,
      );
    }
  }, [
    transforms,
    testKit,
    width,
    height,
    displaySettings.theme,
    showKit,
    showStatus,
    statusText,
    statusAlert,
  ]);

  // Dragging: listen in the capture phase so a press on a kit element moves
  // the element instead of the pattern underneath it.
  useEffect(() => {
    if (!showKit || !dragEnabled) return;
    let drag: {
      target: KitTarget;
      start: TestKitSettings;
      from: Point;
      pointerId: number;
    } | null = null;

    function toUnits(e: PointerEvent): Point | null {
      const t = latest.current.transforms;
      return t
        ? transformPoint({ x: e.clientX, y: e.clientY }, t.toUnits)
        : null;
    }

    function onDown(e: PointerEvent) {
      if (drag !== null || e.button > 0) return;
      const target = e.target as Element | null;
      if (
        target?.closest?.(
          "button, input, select, label, a, header, [role=menu], [role=dialog], [data-no-kit-drag]",
        )
      ) {
        return;
      }
      const { testKit, transforms, width, height } = latest.current;
      const p = toUnits(e);
      if (p === null || transforms === null) return;
      // 10 screen pixels of tolerance, in calibration units.
      const a = transformPoint(p, transforms.toScreen);
      const b = transformPoint({ x: p.x + 1, y: p.y }, transforms.toScreen);
      const pxPerUnit = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const hit = hitTestKit(testKit, p, width, height, 10 / pxPerUnit);
      if (hit === null) return;
      e.stopPropagation();
      e.preventDefault();
      drag = { target: hit, start: testKit, from: p, pointerId: e.pointerId };
    }

    function onMove(e: PointerEvent) {
      if (drag === null || e.pointerId !== drag.pointerId) return;
      e.stopPropagation();
      const p = toUnits(e);
      if (p === null) return;
      const { width, height, setTestKit } = latest.current;
      setTestKit(
        dragKit(
          drag.start,
          drag.target,
          { x: p.x - drag.from.x, y: p.y - drag.from.y },
          width,
          height,
        ),
      );
    }

    function onUp(e: PointerEvent) {
      if (drag === null || e.pointerId !== drag.pointerId) return;
      e.stopPropagation();
      drag = null;
    }

    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("pointermove", onMove, true);
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("pointercancel", onUp, true);
    return () => {
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointermove", onMove, true);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("pointercancel", onUp, true);
    };
  }, [showKit, dragEnabled]);

  return (
    <canvas
      ref={canvasRef}
      className="absolute top-0 left-0 pointer-events-none"
    />
  );
}

function strokeLine(ctx: CanvasRenderingContext2D, line: Line, m: Matrix) {
  const a = transformPoint(line[0], m);
  const b = transformPoint(line[1], m);
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
}

function formatNumber(n: number): string {
  return String(Math.round(n * 100) / 100);
}

function drawKit(
  ctx: CanvasRenderingContext2D,
  m: Matrix,
  kit: TestKitSettings,
  width: number,
  height: number,
  color: string,
) {
  const unit = kit.unit === CM ? "cm" : "in";
  // Average screen pixels per calibration unit, to keep labels readable.
  const o = transformPoint({ x: 0, y: 0 }, m);
  const ex = transformPoint({ x: width, y: 0 }, m);
  const ey = transformPoint({ x: 0, y: height }, m);
  const pxPerUnit = Math.min(
    Math.hypot(ex.x - o.x, ex.y - o.y) / width,
    Math.hypot(ey.x - o.x, ey.y - o.y) / height,
  );

  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineCap = "butt";
  ctx.setLineDash([]);

  if (kit.grid) {
    ctx.save();
    ctx.lineWidth = 1;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    for (const line of checkGridLines(width, height, kit.gridSpacing)) {
      strokeLine(ctx, line, m);
    }
    ctx.stroke();
    ctx.restore();
  }

  if (kit.rulers) {
    // Label every 1, 2, 5 or 10 units so numbers never overlap.
    const labelEvery =
      [1, 2, 5, 10, 20, 50].find((k) => k * pxPerUnit >= 28) ?? 100;
    // Skip tick levels that would be closer than 3 pixels apart.
    const levelSpacing =
      kit.unit === CM ? [0.1, 0.1, 0.5, 1] : [0.125, 0.25, 0.5, 1];
    const minLevel = levelSpacing.findIndex((s) => s * pxPerUnit >= 3);
    ctx.font = "12px sans-serif";
    for (const [orientation, offset] of [
      ["horizontal", kit.rulerY],
      ["vertical", kit.rulerX],
    ] as const) {
      const ruler = rulerGeometry(orientation, offset, width, height, kit.unit);
      ctx.lineWidth = 1;
      ctx.beginPath();
      strokeLine(ctx, ruler.baseline, m);
      for (const tick of ruler.ticks) {
        if (minLevel < 0 || tick.level < minLevel) continue;
        strokeLine(ctx, tick.line, m);
      }
      ctx.stroke();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (const tick of ruler.ticks) {
        if (tick.label === null || tick.label % labelEvery !== 0) continue;
        const p = transformPoint(tick.labelAt, m);
        const text = tick.label === 0 ? `0 ${unit}` : formatNumber(tick.label);
        const pad = 6 + ctx.measureText(text).width / 2;
        // Nudge labels away from the ruler so they sit beyond the tick.
        const base = transformPoint(
          orientation === "horizontal"
            ? { x: tick.labelAt.x, y: offset }
            : { x: offset, y: tick.labelAt.y },
          m,
        );
        const dx = p.x - base.x;
        const dy = p.y - base.y;
        const d = Math.hypot(dx, dy) || 1;
        const extra = orientation === "vertical" ? pad : 6;
        ctx.fillText(text, p.x + (dx / d) * extra, p.y + (dy / d) * extra);
      }
    }
  }

  const size = getSquareSize(kit);
  ctx.font = "12px sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  for (const center of kit.squares) {
    const g = testSquareGeometry(center, size, kit.unit);
    const outline = g.outline.map((p) => transformPoint(p, m));
    ctx.lineWidth = 2;
    ctx.beginPath();
    outline.forEach((p, i) =>
      i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y),
    );
    ctx.closePath();
    ctx.stroke();
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const line of [...g.crosshairs, ...g.diagonals, ...g.ticks]) {
      strokeLine(ctx, line, m);
    }
    ctx.stroke();
    const inset = 6 / Math.max(pxPerUnit, 0.001);
    const label = transformPoint(
      { x: center.x - size / 2 + inset, y: center.y - size / 2 + inset },
      m,
    );
    ctx.fillText(`${formatNumber(size)} ${unit}`, label.x, label.y);
    const diag = transformPoint(
      { x: center.x - size / 2 + inset, y: center.y + size / 2 - inset },
      m,
    );
    ctx.textBaseline = "bottom";
    ctx.fillText(
      `↘ ${g.diagonalLength.toFixed(kit.unit === CM ? 2 : 3)} ${unit}`,
      diag.x,
      diag.y,
    );
    ctx.textBaseline = "top";
  }
  ctx.restore();
}

function drawStatus(
  ctx: CanvasRenderingContext2D,
  m: Matrix,
  height: number,
  text: string,
  color: string,
  bold: boolean,
) {
  const p = transformPoint({ x: 0, y: height }, m);
  ctx.save();
  ctx.font = `${bold ? "bold " : ""}14px sans-serif`;
  ctx.fillStyle = color;
  ctx.textAlign = "left";
  ctx.textBaseline = "bottom";
  // Just below the calibrated area (outside the test kit's reach), kept on
  // screen even if the calibration corner is near or off the screen edge.
  const x = Math.min(Math.max(p.x, 4), ctx.canvas.width - 4);
  const y = Math.min(Math.max(p.y + 22, 20), ctx.canvas.height - 4);
  ctx.fillText(text, x, y);
  ctx.restore();
}
