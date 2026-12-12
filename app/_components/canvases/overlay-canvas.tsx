import React, { useEffect, useRef } from "react";
import { CanvasState, drawOverlays, drawReachZone } from "@/_lib/drawing";
import { Rect } from "@/_lib/reach-zone";
import { Point } from "@/_lib/point";
import { DisplaySettings, strokeColor } from "@/_lib/display-settings";
import {
  RestoreTransforms,
  getPerspectiveTransformFromPoints,
  isFlipped,
} from "@/_lib/geometry";
import { useTransformContext } from "@/_hooks/use-transform-context";
import Matrix from "ml-matrix";
import { useTranslations } from "next-intl";
import { Projection } from "@/_lib/warp";
import { getPtDensity } from "@/_lib/unit";

export default function OverlayCanvas({
  className,
  points,
  width,
  height,
  unitOfMeasure,
  displaySettings,
  calibrationTransform,
  zoomedOut,
  magnifying,
  restoreTransforms,
  patternScale,
  projection = null,
  correction,
  reachZone = null,
}: {
  className: string | undefined;
  points: Point[];
  width: number;
  height: number;
  unitOfMeasure: string;
  displaySettings: DisplaySettings;
  calibrationTransform: Matrix;
  zoomedOut: boolean;
  magnifying: boolean;
  restoreTransforms: RestoreTransforms | null;
  patternScale: string;
  /** Refined (multi-point) projection, when it applies. */
  projection?: Projection | null;
  /** Optional correction in calibration units (e.g. material thickness). */
  correction?: Matrix;
  /** Reachable zone in grid units, drawn as a faint guide (ACC-03) */
  reachZone?: Rect | null;
}) {
  const flipped = isFlipped(useTransformContext());
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const t = useTranslations("OverlayCanvas");

  useEffect(() => {
    if (canvasRef !== null && canvasRef.current !== null) {
      const canvas = canvasRef.current;
      const ctx = canvas.getContext("2d");
      if (ctx !== null && points.length == 4) {
        let perspectiveMatrix = getPerspectiveTransformFromPoints(
          points,
          width,
          height,
          1.0,
          false,
        );
        if (correction) {
          perspectiveMatrix = perspectiveMatrix.mmul(correction);
        }
        ctx.canvas.width = window.innerWidth;
        ctx.canvas.height = window.innerHeight;
        const cs = new CanvasState(
          ctx,
          { x: 0, y: 0 },
          points,
          width,
          height,
          perspectiveMatrix,
          false,
          new Set<number>(),
          new Set<number>(),
          unitOfMeasure,
          strokeColor(displaySettings),
          displaySettings,
          flipped,
          calibrationTransform,
          zoomedOut,
          magnifying,
          restoreTransforms,
          t,
          patternScale,
        );
        if (projection?.warp) {
          const ptDensity = getPtDensity(unitOfMeasure);
          // The projection's calibration transform already includes the
          // thickness correction, so it is not applied again here.
          cs.warpToScreen = (p) =>
            projection.toScreen({ x: p.x * ptDensity, y: p.y * ptDensity });
        }
        drawOverlays(cs);
        if (
          reachZone &&
          !displaySettings.overlay.disabled &&
          !zoomedOut &&
          !(magnifying && restoreTransforms !== null)
        ) {
          drawReachZone(
            ctx,
            perspectiveMatrix,
            reachZone,
            strokeColor(displaySettings.theme),
          );
        }
      }
    }
  }, [
    points,
    width,
    height,
    unitOfMeasure,
    displaySettings,
    flipped,
    calibrationTransform,
    zoomedOut,
    magnifying,
    restoreTransforms,
    t,
    patternScale,
    projection,
    correction,
    reachZone,
  ]);
  return (
    <canvas
      aria-hidden="true"
      ref={canvasRef}
      className={`${className} pointer-events-none`}
    />
  );
}
