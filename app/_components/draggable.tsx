import { Matrix } from "ml-matrix";
import {
  ReactNode,
  useState,
  useEffect,
  useRef,
  SetStateAction,
  Dispatch,
} from "react";

import {
  RestoreTransforms,
  toMatrix3d,
  transformPoint,
  translate,
  scale,
  scaleAboutPoint,
  transformPoints,
  getBounds,
  rectCorners,
} from "@/_lib/geometry";
import { Point } from "@/_lib/point";
import { CSS_PIXELS_PER_INCH } from "@/_lib/pixels-per-inch";
import { IN } from "@/_lib/unit";
import useProgArrowKeyToMatrix from "@/_hooks/use-prog-arrow-key-to-matrix";
import { visible } from "./theme/css-functions";
import {
  useTransformContext,
  useTransformerContext,
} from "@/_hooks/use-transform-context";
import { MenuStates } from "@/_lib/menu-states";
import { inverse } from "ml-matrix";
import { Projection } from "@/_lib/warp";
import WarpedPatternCanvas from "@/_components/canvases/warped-pattern-canvas";

/** Settings for drawing the pattern through the refined (multi-point) warp. */
export interface WarpRendering {
  projection: Projection;
  calibrationWidthPx: number;
  calibrationHeightPx: number;
  contentVersion: number;
  patternScale: number;
  filter: string;
  onUnsupported: () => void;
}

export default function Draggable({
  children,
  perspective,
  isCalibrating,
  unitOfMeasure,
  calibrationTransform,
  setCalibrationTransform,
  setPerspective,
  className,
  magnifying,
  setMagnifying,
  restoreTransforms,
  setRestoreTransforms,
  zoomedOut,
  setZoomedOut,
  layoutWidth,
  layoutHeight,
  calibrationCenter,
  menuStates,
  toMat,
  warpRendering,
}: {
  children: ReactNode;
  perspective: Matrix;
  isCalibrating: boolean;
  unitOfMeasure: string;
  calibrationTransform: Matrix;
  setCalibrationTransform: Dispatch<SetStateAction<Matrix>>;
  setPerspective: Dispatch<SetStateAction<Matrix>>;
  className: string;
  magnifying: boolean;
  setMagnifying: Dispatch<SetStateAction<boolean>>;
  setRestoreTransforms: Dispatch<SetStateAction<RestoreTransforms | null>>;
  restoreTransforms: RestoreTransforms | null;
  zoomedOut: boolean;
  setZoomedOut: Dispatch<SetStateAction<boolean>>;
  layoutWidth: number;
  layoutHeight: number;
  calibrationCenter: Point;
  menuStates: MenuStates;
  /** Screen → mat. Goes through the refined warp when it is on. */
  toMat?: (p: Point) => Point;
  /** When set, the pattern is drawn through the refined warp. */
  warpRendering?: WarpRendering | null;
}) {
  const [dragStart, setDragStart] = useState<Point | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [warpStatus, setWarpStatus] = useState<
    "drawing" | "empty" | "unsupported"
  >("empty");
  const clientToMat = (p: Point) =>
    toMat ? toMat(p) : transformPoint(p, perspective);
  const warpDrawing = Boolean(warpRendering) && warpStatus === "drawing";
  const [transformStart, setTransformStart] = useState<Matrix | null>(null);

  const transform = useTransformContext();
  const transformer = useTransformerContext();
  // Each drag gets its own key so the whole drag is one undo step.
  const panCount = useRef(0);
  const panKey = useRef("");

  const quarterInchPx = CSS_PIXELS_PER_INCH / 4;
  const halfCmPx = CSS_PIXELS_PER_INCH / 2.54 / 2;

  useProgArrowKeyToMatrix(
    !isCalibrating,
    unitOfMeasure === IN ? quarterInchPx : halfCmPx,
    (matrix) => {
      // Consecutive nudges within a second are one undo step.
      transformer.setLocalTransform(matrix.mmul(transform), { key: "nudge" });
    },
  );

  function handleOnEnd(): void {
    setDragStart(null);
    setTransformStart(null);
  }

  function handleMove(e: React.PointerEvent) {
    const p = { x: e.clientX, y: e.clientY };

    if (e.pointerType === "mouse") {
      /* If we aren't currently dragging, ignore the mouse move event */
      if (dragStart === null) {
        return;
      }
      if (e.buttons === 0 && dragStart !== null) {
        // If the mouse button is released, end the drag.
        handleOnEnd();
        return;
      }
    }

    if (transformStart !== null && dragStart !== null) {
      const dest = clientToMat(p);
      const tx = dest.x - dragStart.x;
      const ty = dest.y - dragStart.y;
      const vec = { x: tx, y: ty };
      transformer.setLocalTransform(translate(vec).mmul(transformStart), {
        key: panKey.current,
        windowMs: Infinity,
      });
    }
  }

  function handleOnStart(e: React.PointerEvent): void {
    const p = { x: e.clientX, y: e.clientY };
    const pt = clientToMat(p);
    if (magnifying) {
      if (restoreTransforms === null) {
        setRestoreTransforms({
          localTransform: transform.clone(),
          calibrationTransform: calibrationTransform.clone(),
        });
        transformer.magnify(5, pt);
        setDragStart(pt);
        setTransformStart(scaleAboutPoint(5, pt).mmul(transform));
      } else {
        setMagnifying(false);
      }
    } else if (restoreTransforms !== null) {
      // zoomed out, so we need to zoom in
      const oldLocal = restoreTransforms.localTransform;
      const dest = transformPoint(transformPoint(p, perspective), oldLocal);
      const newLocal = translate({
        x: -dest.x + calibrationCenter.x,
        y: -dest.y + calibrationCenter.y,
      }).mmul(oldLocal);
      setRestoreTransforms({
        localTransform: newLocal,
        calibrationTransform: restoreTransforms.calibrationTransform.clone(),
      });
      setZoomedOut(false);
    } else {
      panKey.current = `pan-${++panCount.current}`;
      setDragStart(pt);
      setTransformStart(transform.clone());
    }
  }

  useEffect(() => {
    if (zoomedOut && restoreTransforms === null) {
      setRestoreTransforms({
        localTransform: transform.clone(),
        calibrationTransform: calibrationTransform.clone(),
      });
      const layerMenuWidth = 190;
      const stitchMenuHeight = 81;
      const navHeight = 64;
      let x = menuStates.layers ? layerMenuWidth : 0;
      const y = menuStates.stitch ? navHeight + stitchMenuHeight : navHeight;

      // get four corners layout width and height
      // transform the four corners to the perspective
      // find the min and max x and y
      const [min, max] = getBounds(
        transformPoints(rectCorners(layoutWidth, layoutHeight), transform),
      );
      const w = max.x - min.x;
      const h = max.y - min.y;
      // scale to fit below/next to the menu
      const s = Math.min(
        (window.innerWidth - x) / w,
        (window.innerHeight - y) / h,
      );
      // center the layout
      if (x + w * s < window.innerWidth) {
        x = (window.innerWidth - w * s) / 2;
      }

      const zoomOut = translate({ x, y })
        .mmul(scale(s))
        .mmul(translate({ x: -min.x, y: -min.y }))
        .mmul(transform);

      setCalibrationTransform(zoomOut.clone());
      setPerspective(inverse(zoomOut.clone()));
      transformer.setLocalTransform(Matrix.identity(3));
    }
  }, [
    zoomedOut,
    setZoomedOut,
    transform,
    transformer,
    layoutWidth,
    layoutHeight,
    restoreTransforms,
    menuStates,
    setCalibrationTransform,
    setPerspective,
    calibrationTransform,
    setRestoreTransforms,
  ]);

  useEffect(() => {
    if (!magnifying && !zoomedOut && restoreTransforms !== null) {
      transformer.setLocalTransform(restoreTransforms.localTransform);
      setCalibrationTransform(restoreTransforms.calibrationTransform);
      setPerspective(inverse(restoreTransforms.calibrationTransform));
      setRestoreTransforms(null);
    }
  }, [
    magnifying,
    zoomedOut,
    restoreTransforms,
    setRestoreTransforms,
    setCalibrationTransform,
    transformer,
    setPerspective,
  ]);

  let cursorMode = "cursor-grab";

  if (zoomedOut || magnifying) {
    cursorMode = "cursor-zoom-in";
  }
  if (magnifying && restoreTransforms !== null) {
    cursorMode = "cursor-zoom-out";
  }
  if (dragStart !== null) {
    cursorMode = "cursor-grabbing";
  }

  return (
    <div
      tabIndex={0}
      className={`${className ?? ""} ${cursorMode} ${visible(!isCalibrating)} select-none absolute top-0 bg-white dark:bg-black transition-all duration-500 w-screen h-screen`}
      onPointerMove={handleMove}
      onPointerDown={handleOnStart}
      onPointerUp={handleOnEnd}
    >
      <div
        ref={contentRef}
        className={"absolute"}
        style={{
          transform: `${toMatrix3d(calibrationTransform.mmul(transform))}`,
          transformOrigin: "0 0",
          // The warped canvas below draws the pattern; keep the DOM for layout.
          visibility: warpDrawing ? "hidden" : undefined,
        }}
      >
        {children}
      </div>
      {warpRendering && (
        <WarpedPatternCanvas
          sourceRef={contentRef}
          projection={warpRendering.projection}
          localTransform={transform}
          calibrationWidthPx={warpRendering.calibrationWidthPx}
          calibrationHeightPx={warpRendering.calibrationHeightPx}
          contentVersion={warpRendering.contentVersion}
          patternScale={warpRendering.patternScale}
          filter={warpRendering.filter}
          onStatus={(status) => {
            setWarpStatus(status);
            if (status === "unsupported") warpRendering.onUnsupported();
          }}
        />
      )}
    </div>
  );
}
