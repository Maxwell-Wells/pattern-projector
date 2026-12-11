"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { MinimapCorner, useFabricContext } from "@/_hooks/use-fabric-context";
import { useTransformContext } from "@/_hooks/use-transform-context";
import {
  DisplaySettings,
  fillColor,
  strokeColor,
} from "@/_lib/display-settings";
import {
  completedSectionOutlines,
  matrixFromArray,
} from "@/_lib/fabric-advance";
import { rectCorners, transformPoints } from "@/_lib/geometry";
import { fitToBox } from "@/_lib/minimap";
import { Point } from "@/_lib/point";
import { drawPolygon } from "@/_lib/drawing";

const BOX_WIDTH = 240;
const BOX_HEIGHT = 180;

const cornerClasses: Record<MinimapCorner, string> = {
  [MinimapCorner.TopLeft]: "top-20 left-20",
  [MinimapCorner.TopRight]: "top-20 right-4",
  [MinimapCorner.BottomLeft]: "bottom-4 left-20",
  [MinimapCorner.BottomRight]: "bottom-4 right-4",
};

/**
 * "Where am I?" overview (POS-07): the whole layout, the calibrated table,
 * the projected area and the sections already cut, in a small inset.
 * It is a schematic, not true scale.
 */
export default function Minimap({
  displaySettings,
}: {
  displaySettings: DisplaySettings;
}) {
  const fabric = useFabricContext();
  const transform = useTransformContext();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const t = useTranslations("FabricMenu");

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || !fabric) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = BOX_WIDTH * dpr;
    canvas.height = BOX_HEIGHT * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const stroke = strokeColor(displaySettings.theme);
    const fill = fillColor(displaySettings.theme);
    ctx.clearRect(0, 0, BOX_WIDTH, BOX_HEIGHT);
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, BOX_WIDTH, BOX_HEIGHT);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = stroke;
    ctx.fillStyle = stroke;
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, BOX_WIDTH - 1, BOX_HEIGHT - 1);

    const table = rectCorners(fabric.matWidth, fabric.matHeight);
    const pattern = transformPoints(
      rectCorners(fabric.layoutWidth, fabric.layoutHeight),
      transform,
    );
    const viewport = transformPoints(
      rectCorners(window.innerWidth, window.innerHeight),
      fabric.perspective,
    );
    const done = completedSectionOutlines(
      fabric.session.history.map(matrixFromArray),
      table,
    );
    const fit = fitToBox(
      [pattern, table, ...done],
      BOX_WIDTH,
      BOX_HEIGHT - 20,
      8,
    );
    const map = (pts: Point[]) => transformPoints(pts, fit);

    function poly(pts: Point[], width: number, dash: number[] = []) {
      if (!ctx) return;
      ctx.save();
      ctx.lineWidth = width;
      ctx.setLineDash(dash);
      drawPolygon(ctx, map(pts));
      ctx.stroke();
      ctx.restore();
    }

    // Whole layout.
    poly(pattern, 1.5);
    // Completed sections, hatched and numbered.
    done.forEach((outline, i) => {
      const m = map(outline);
      ctx.save();
      drawPolygon(ctx, m);
      ctx.clip();
      ctx.lineWidth = 0.75;
      ctx.beginPath();
      for (let x = -BOX_HEIGHT; x < BOX_WIDTH; x += 8) {
        ctx.moveTo(x, BOX_HEIGHT);
        ctx.lineTo(x + BOX_HEIGHT, 0);
      }
      ctx.stroke();
      ctx.restore();
      poly(outline, 1, [3, 3]);
      const c = m.reduce(
        (a, p) => ({ x: a.x + p.x / m.length, y: a.y + p.y / m.length }),
        { x: 0, y: 0 },
      );
      ctx.font = "12px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(String(i + 1), c.x, c.y);
    });
    // Projected area and current table.
    poly(viewport, 1, [1, 3]);
    poly(table, 3);

    ctx.font = "13px sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "bottom";
    ctx.fillText(
      fabric.sections !== null
        ? t("sectionOf", {
            section: fabric.section,
            sections: Math.max(fabric.sections, fabric.section),
          })
        : t("section", { section: fabric.section }),
      8,
      BOX_HEIGHT - 4,
    );
  }, [fabric, transform, displaySettings, t]);

  if (!fabric) return null;
  return (
    <canvas
      ref={canvasRef}
      aria-label={t("minimap")}
      style={{ width: BOX_WIDTH, height: BOX_HEIGHT }}
      className={`absolute ${cornerClasses[fabric.settings.minimapCorner]} pointer-events-none rounded`}
    />
  );
}
