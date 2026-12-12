import { useCallback } from "react";
import { Point } from "@/_lib/point";
import { unitsToScreen } from "@/_lib/calibration-corrections";
import {
  drawTestSquare,
  testSquareLabel,
  testSquareSide,
} from "@/_lib/calibration-patterns";
import ProjectionCanvas from "./projection-canvas";

/** Projects the true-scale verification square at the grid centre. */
export default function TestSquare({
  points,
  width,
  height,
  unitOfMeasure,
  color,
  background,
}: {
  points: Point[];
  width: number;
  height: number;
  unitOfMeasure: string;
  color: string;
  /** Fill to hide the calibration grid so the square is easy to measure. */
  background?: string;
}) {
  const draw = useCallback(
    (ctx: CanvasRenderingContext2D) => {
      if (points.length !== 4) return;
      drawTestSquare(
        ctx,
        unitsToScreen(points, width, height),
        { x: width / 2, y: height / 2 },
        testSquareSide(unitOfMeasure),
        testSquareLabel(unitOfMeasure),
        color,
      );
    },
    [points, width, height, unitOfMeasure, color],
  );
  return (
    <ProjectionCanvas draw={draw} className="z-[155]" background={background} />
  );
}
