import { useMemo } from "react";

import { useTransformerContext } from "@/_hooks/use-transform-context";
import { getCalibrationCenterPoint } from "@/_lib/geometry";

/**
 * The pattern transforms behind the header buttons (and their keyboard
 * shortcuts). Voice commands call the same functions.
 */
export function useProjectionActions({
  width,
  height,
  unitOfMeasure,
  layoutWidth,
  layoutHeight,
}: {
  width: number;
  height: number;
  unitOfMeasure: string;
  layoutWidth: number;
  layoutHeight: number;
}) {
  const transformer = useTransformerContext();

  return useMemo(() => {
    const center = () =>
      getCalibrationCenterPoint(width, height, unitOfMeasure);
    return {
      rotate90: () => transformer.rotate(center(), 90),
      flipHorizontal: () => transformer.flipHorizontal(center()),
      flipVertical: () => transformer.flipVertical(center()),
      /** Keyboard shortcut C: center the pattern, keep its orientation. */
      recenter: () => transformer.recenter(center(), layoutWidth, layoutHeight),
      /** The header button: reset the orientation, then center. */
      resetAndRecenter: () => {
        transformer.reset();
        transformer.recenter(center(), layoutWidth, layoutHeight);
      },
    };
  }, [transformer, width, height, unitOfMeasure, layoutWidth, layoutHeight]);
}
