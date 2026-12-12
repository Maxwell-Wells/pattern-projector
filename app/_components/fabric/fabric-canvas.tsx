"use client";

import { inverse } from "ml-matrix";
import { useTranslations } from "next-intl";
import React, { useEffect, useRef } from "react";
import { FabricMode, useFabricContext } from "@/_hooks/use-fabric-context";
import { useTransformContext } from "@/_hooks/use-transform-context";
import {
  DisplaySettings,
  fillColor,
  strokeColor,
} from "@/_lib/display-settings";
import { drawLine } from "@/_lib/drawing";
import {
  clipInfiniteLine,
  edgeSkewDeg,
  grainEdgeDistances,
  isParallelWithin,
} from "@/_lib/fabric-edge";
import {
  dist,
  getBounds,
  rectCorners,
  transformLine,
  transformPoint,
  transformPoints,
} from "@/_lib/geometry";
import { Line } from "@/_lib/interfaces/line";
import {
  PX_PER_MM,
  formatFineLength,
  formatLength,
} from "@/_lib/length-format";
import { Point } from "@/_lib/point";
import { GuideLine, computeGuideLines } from "@/_lib/reference-guides";

const TOUCH_RADIUS = 48;
/** Grainline ends within 1 mm of each other count as parallel. */
export const PARALLEL_TOLERANCE_MM = 1;
/** Edges whose marked points stray more than this from straight are flagged. */
export const EDGE_STRAIGHTNESS_MM = 2;

/**
 * Draws the fabric registration aids (edge, grain distances, reference
 * crosshairs) and the table reference guides on top of the projection, and
 * handles taps while a fabric tool is active.
 */
export default function FabricCanvas({
  displaySettings,
  zoomedOut,
  magnifying,
}: {
  displaySettings: DisplaySettings;
  zoomedOut: boolean;
  magnifying: boolean;
}) {
  const fabric = useFabricContext();
  const transform = useTransformContext();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ index: number; offset: Point } | null>(null);
  const t = useTranslations("FabricMenu");

  const mode = fabric?.mode ?? FabricMode.None;

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || !fabric) return;
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (zoomedOut || magnifying) return;

    const {
      calibrationTransform,
      perspective,
      session,
      matWidth,
      matHeight,
      settings,
      unitOfMeasure,
      lengthFormat,
    } = fabric;
    const stroke = strokeColor(displaySettings.theme);
    const halo = fillColor(displaySettings.theme);
    const toClient = (p: Point) => transformPoint(p, calibrationTransform);
    const lineToClient = (l: Line) => transformLine(l, calibrationTransform);
    ctx.strokeStyle = stroke;
    ctx.fillStyle = stroke;
    ctx.lineCap = "round";

    function label(text: string, p: Point, size = 20, align = "left") {
      if (!ctx) return;
      ctx.save();
      ctx.font = `${size}px sans-serif`;
      ctx.textAlign = align as CanvasTextAlign;
      ctx.textBaseline = "middle";
      ctx.lineWidth = 4;
      ctx.strokeStyle = halo;
      ctx.strokeText(text, p.x, p.y);
      ctx.fillStyle = stroke;
      ctx.fillText(text, p.x, p.y);
      ctx.restore();
    }

    function line(l: Line, width: number, dash: number[] = []) {
      if (!ctx) return;
      ctx.save();
      ctx.lineWidth = width;
      ctx.setLineDash(dash);
      drawLine(ctx, l);
      ctx.restore();
    }

    function crosshair(p: Point, n: number, bold: boolean) {
      if (!ctx) return;
      const arm = 28;
      ctx.save();
      ctx.lineWidth = bold ? 3 : 1.5;
      ctx.setLineDash(bold ? [] : [4, 4]);
      ctx.beginPath();
      ctx.moveTo(p.x - arm, p.y);
      ctx.lineTo(p.x - 6, p.y);
      ctx.moveTo(p.x + 6, p.y);
      ctx.lineTo(p.x + arm, p.y);
      ctx.moveTo(p.x, p.y - arm);
      ctx.lineTo(p.x, p.y - 6);
      ctx.moveTo(p.x, p.y + 6);
      ctx.lineTo(p.x, p.y + arm);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(p.x, p.y, 14, 0, 2 * Math.PI);
      ctx.stroke();
      ctx.restore();
      label(String(n), { x: p.x + 16, y: p.y - 22 }, 18);
    }

    // Reference guides (CAL-08), anchored to the table.
    const overlay = displaySettings.overlay;
    if (overlay.guides && !overlay.disabled) {
      const guides = computeGuideLines(
        settings.guides,
        matWidth,
        matHeight,
        unitOfMeasure,
        { selvage: t("selvageLabel"), fold: t("foldLabel") },
      );
      const dashes: Record<GuideLine["kind"], number[]> = {
        selvage: [],
        fold: [18, 8],
        custom: [6, 6],
        ruler: [],
        tick: [],
      };
      for (const g of guides) {
        const width =
          g.kind === "tick" ? [1, 1.5, 2.5][g.weight - 1] : g.weight;
        line(lineToClient(g.line), width, dashes[g.kind]);
        if (g.label && g.labelAt) {
          label(
            g.label,
            toClient(g.labelAt),
            g.kind === "tick" ? 16 : 20,
            g.kind === "tick" ? "center" : "left",
          );
        }
      }
    }

    // Visible area in mat space, for extending the edge line across the projection.
    const [vMin, vMax] = getBounds(
      transformPoints(
        rectCorners(window.innerWidth, window.innerHeight),
        perspective,
      ),
    );
    const visibleRect = {
      minX: vMin.x,
      minY: vMin.y,
      maxX: vMax.x,
      maxY: vMax.y,
    };

    // Fabric edge (POS-03).
    if (session.edge) {
      const extended = clipInfiniteLine(session.edge, visibleRect);
      if (extended) {
        line(lineToClient(extended), 3, [24, 6, 4, 6]);
      }
      const start = toClient(session.edge[0]);
      const skew = edgeSkewDeg(session.edge);
      label(t("edgeLabel", { skew: skew.toFixed(1) }), {
        x: start.x + 8,
        y: start.y - 18,
      });
      if (session.edgeDeviation > EDGE_STRAIGHTNESS_MM * PX_PER_MM) {
        label(
          t("edgeNotStraight", {
            deviation: formatLength(session.edgeDeviation, lengthFormat),
          }),
          { x: start.x + 8, y: start.y + 18 },
        );
      }
    }
    fabric.edgeDraft.forEach((p, i) => {
      crosshair(toClient(p), i + 1, true);
    });
    if (fabric.edgeDraft.length >= 2) {
      line(
        lineToClient([
          fabric.edgeDraft[0],
          fabric.edgeDraft[fabric.edgeDraft.length - 1],
        ]),
        1,
        [4, 4],
      );
    }

    // Grain-to-edge distances (POS-02).
    if (session.edge && fabric.grainline) {
      const grain = transformLine(fabric.grainline, transform);
      const d = grainEdgeDistances(grain, session.edge);
      const ends: [Point, Point, number][] = [
        [grain[0], d.startFoot, d.start],
        [grain[1], d.endFoot, d.end],
      ];
      for (const [end, foot, distance] of ends) {
        const c = lineToClient([end, foot]);
        line(c, 2, [8, 4]);
        line(lineToClient([end, end]), 8);
        const mid = { x: (c[0].x + c[1].x) / 2, y: (c[0].y + c[1].y) / 2 };
        label(
          formatLength(distance, lengthFormat),
          { x: mid.x + 10, y: mid.y },
          22,
        );
      }
      const gm = toClient({
        x: (grain[0].x + grain[1].x) / 2,
        y: (grain[0].y + grain[1].y) / 2,
      });
      const parallel = isParallelWithin(d, PARALLEL_TOLERANCE_MM * PX_PER_MM);
      label(
        parallel
          ? t("parallelOk")
          : d.crossesEdge
            ? t("grainCrossesEdge")
            : t("parallelOff", {
                difference: formatLength(d.difference, lengthFormat),
              }),
        { x: gm.x, y: gm.y + 30 },
        24,
        "center",
      );
    }

    // Reference marks (POS-05).
    const expected = transformPoints(session.refs, transform);
    if (mode === FabricMode.Register) {
      expected.forEach((p, i) => {
        const target = fabric.targets[i];
        if (target && dist(p, target) > 0.5) {
          crosshair(toClient(p), i + 1, false);
          line(lineToClient([p, target]), 1, [2, 6]);
        }
      });
      fabric.targets.forEach((p, i) => crosshair(toClient(p), i + 1, true));
    } else {
      expected.forEach((p, i) => crosshair(toClient(p), i + 1, true));
      if (fabric.lastRegistration && expected.length > 0) {
        const p = toClient(expected[0]);
        label(
          t("residualShort", {
            rms: formatFineLength(fabric.lastRegistration.rms, lengthFormat),
          }),
          { x: p.x + 36, y: p.y + 30 },
          18,
        );
      }
    }
  }, [fabric, transform, displaySettings, zoomedOut, magnifying, mode, t]);

  function toMat(e: React.PointerEvent): Point {
    return transformPoint({ x: e.clientX, y: e.clientY }, fabric!.perspective);
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (!fabric || mode === FabricMode.None) return;
    e.preventDefault();
    e.stopPropagation();
    const mat = toMat(e);
    if (mode === FabricMode.Edge) {
      fabric.addEdgePoint(mat);
    } else if (mode === FabricMode.Refs) {
      fabric.addRef(transformPoint(mat, inverse(transform)));
    } else if (mode === FabricMode.Register) {
      const client = { x: e.clientX, y: e.clientY };
      let best = -1;
      let bestDist = TOUCH_RADIUS;
      fabric.targets.forEach((p, i) => {
        const d = dist(transformPoint(p, fabric.calibrationTransform), client);
        if (d < bestDist) {
          bestDist = d;
          best = i;
        }
      });
      if (best >= 0) {
        const target = fabric.targets[best];
        drag.current = {
          index: best,
          offset: { x: target.x - mat.x, y: target.y - mat.y },
        };
        e.currentTarget.setPointerCapture(e.pointerId);
      }
    }
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!fabric || !drag.current) return;
    e.preventDefault();
    e.stopPropagation();
    const mat = toMat(e);
    fabric.setTarget(drag.current.index, {
      x: mat.x + drag.current.offset.x,
      y: mat.y + drag.current.offset.y,
    });
  }

  function handlePointerUp(e: React.PointerEvent<HTMLDivElement>) {
    if (drag.current) {
      e.stopPropagation();
      drag.current = null;
    }
  }

  return (
    <div
      className={`absolute inset-0 w-screen h-screen ${mode === FabricMode.None ? "pointer-events-none" : "pointer-events-auto cursor-crosshair"}`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    >
      <canvas
        ref={canvasRef}
        className="absolute inset-0 w-full h-full pointer-events-none"
      />
    </div>
  );
}
