import { useMemo } from "react";
import { useTransformerContext } from "@/_hooks/use-transform-context";
import { getCalibrationCenterPoint } from "@/_lib/geometry";
import { Point } from "@/_lib/point";

/**
 * The pattern-moving actions behind the header buttons (rotate, flip,
 * recentre, nudge). The header and the remote controller both call these, so
 * a command from the phone does exactly what the on-screen button does.
 */
export function useProjectionActions({
  width,
  height,
  unitOfMeasure,
  layoutWidth,
  layoutHeight,
  center: centerOverride,
}: {
  width: number;
  height: number;
  unitOfMeasure: string;
  layoutWidth: number;
  layoutHeight: number;
  /** Where to rotate, flip and centre around (the reach-zone working centre); defaults to the calibration centre. */
  center?: Point;
}) {
  const transformer = useTransformerContext();

  return useMemo(() => {
    const center = () =>
      centerOverride ?? getCalibrationCenterPoint(width, height, unitOfMeasure);
    return {
      rotate90: () => transformer.rotate(center(), 90),
      flipHorizontal: () => transformer.flipHorizontal(center()),
      flipVertical: () => transformer.flipVertical(center()),
      /** Keyboard "C": centre the pattern, keeping its orientation. */
      recenter: () => transformer.recenter(center(), layoutWidth, layoutHeight),
      /** Header button: undo rotation/flips, then centre. */
      resetAndRecenter: () =>
        transformer.resetAndRecenter(center(), layoutWidth, layoutHeight),
      /** Move the pattern by an offset in CSS px (what the arrow keys do). */
      nudge: (offset: Point) => transformer.translate(offset),
    };
  }, [
    transformer,
    width,
    height,
    unitOfMeasure,
    layoutWidth,
    layoutHeight,
    centerOverride,
  ]);
}
