import { useTranslations } from "next-intl";
import { calibrationContextKey } from "@/_lib/multi-projector";
import React, {
  Dispatch,
  SetStateAction,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  CanvasState,
  drawPolygon,
  drawGrid,
  drawPolyline,
  projectPolygon,
} from "@/_lib/drawing";
import { rectCorners } from "@/_lib/geometry";
import useProgArrowKeyHandler from "@/_hooks/use-prog-arrow-key-handler";
import {
  MeshWarp,
  ResidualReport,
  formatError,
  isCornerIndex,
  makeProjection,
  screenPointsFromOffsets,
} from "@/_lib/warp";
import {
  getPerspectiveTransformFromPoints,
  transformPoint,
} from "@/_lib/geometry";
import { minIndex, sqrDist, sqrDistToLine } from "@/_lib/geometry";
import { Point } from "@/_lib/point";
import {
  accentColor,
  DisplaySettings,
  fillColor,
  strokeColor,
} from "@/_lib/display-settings";
import useProgArrowKeyPoints from "@/_hooks/use-prog-arrow-key-points";
import { useKeyDown } from "@/_hooks/use-key-down";
import { KeyCode } from "@/_lib/key-code";
import { PointAction } from "@/_reducers/pointsReducer";
import { FullScreenHandle } from "react-full-screen";
import Matrix from "ml-matrix";
import { getCalibrationContextUpdatedWithEvent } from "@/_lib/calibration-context";
import {
  getDefaultUnitPreferences,
  UnitPreferences,
} from "@/_lib/measure-units";

const maxPoints = 4; // One point per vertex in rectangle
const cornerMargin = 96;
const controlPointMargin = 48;

/** Editing state for the refined (multi-point) calibration. */
export interface RefineProps {
  gridSize: number;
  /** Offsets in mat px, row-major. */
  offsets: Point[];
  /** Moves a control point by a screen-space delta. */
  moveControlPoint: (index: number, delta: Point) => void;
  selected: number;
  setSelected: (index: number) => void;
  /** The warp built from the offsets; null when it can't be built. */
  warp: MeshWarp | null;
  /** False when the control points fold the warp over itself. */
  valid: boolean;
  report: ResidualReport | null;
  ptDensity: number;
}

/** Next (or previous) non-corner control point. */
export function nextControlPoint(
  index: number,
  gridSize: number,
  step: 1 | -1,
): number {
  const count = gridSize * gridSize;
  let i = index;
  for (let n = 0; n < count; n++) {
    i = (i + step + count) % count;
    if (!isCornerIndex(i, gridSize)) return i;
  }
  return index;
}

export default function CalibrationCanvas({
  className,
  points,
  dispatch,
  width,
  height,
  isCalibrating,
  unitOfMeasure,
  unitPreferences = getDefaultUnitPreferences(),
  displaySettings,
  corners,
  setCorners,
  fullScreenHandle,
  refine = null,
}: {
  className: string | undefined;
  points: Point[];
  dispatch: Dispatch<PointAction>;
  width: number;
  height: number;
  isCalibrating: boolean;
  unitOfMeasure: string;
  unitPreferences?: UnitPreferences;
  displaySettings: DisplaySettings;
  corners: Set<number>;
  setCorners: Dispatch<SetStateAction<Set<number>>>;
  fullScreenHandle: FullScreenHandle;
  /** When set, the user is placing refined (multi-point) control points. */
  refine?: RefineProps | null;
}) {
  const a = useTranslations("Accessibility");
  const gridTop = useTranslations("Wizard")("gridTop");
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hoverControl, setHoverControl] = useState<number>(-1);

  /** Mat px → screen homography of the 4-corner calibration. */
  function homographyPx(): Matrix | null {
    if (points.length !== maxPoints || !refine) return null;
    try {
      return getPerspectiveTransformFromPoints(
        points,
        width,
        height,
        refine.ptDensity,
        false,
      );
    } catch (e) {
      return null;
    }
  }

  function controlScreenPoints(): Point[] {
    const h = homographyPx();
    if (!h || !refine) return [];
    return screenPointsFromOffsets(
      refine.offsets,
      h,
      refine.gridSize,
      width * refine.ptDensity,
      height * refine.ptDensity,
    );
  }

  function moveControlPoint(index: number, delta: Point) {
    refine?.moveControlPoint(index, delta);
  }

  function nearestControlPoint(p: Point): number {
    if (!refine) return -1;
    const screen = controlScreenPoints();
    let best = -1;
    let bestDist = controlPointMargin ** 2;
    screen.forEach((s, i) => {
      if (isCornerIndex(i, refine.gridSize)) return;
      const d = sqrDist(s, p);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    });
    return best;
  }
  const [hoverCorners, setHoverCorners] = useState<Set<number>>(new Set());
  const [dragPoint, setDragPoint] = useState<Point | null>(null);

  useEffect(() => {
    if (
      canvasRef !== null &&
      canvasRef.current !== null &&
      points &&
      points.length === maxPoints
    ) {
      /* All drawing is done in unitsOfMeasure, ptDensity = 1.0 */
      const perspectiveMatrix = getPerspectiveTransformFromPoints(
        points,
        width,
        height,
        1.0,
        false,
      );

      const canvas = canvasRef.current;
      const ctx = canvas.getContext("2d");

      if (ctx !== null) {
        ctx.canvas.width = window.innerWidth;
        ctx.canvas.height = window.innerHeight;
        const cs = new CanvasState(
          ctx,
          { x: 0, y: 0 },
          points,
          width,
          height,
          perspectiveMatrix,
          isCalibrating,
          corners,
          hoverCorners,
          unitOfMeasure,
          strokeColor(displaySettings),
          displaySettings,
          false,
          Matrix.identity(3),
          false,
          false,
          null,
          null,
          null,
        );
        cs.unitPreferences = unitPreferences;
        cs.topLabel = gridTop;
        if (refine) {
          drawRefine(cs, refine, controlScreenPoints(), hoverControl);
        } else {
          draw(cs);
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    refine,
    hoverControl,
    points,
    width,
    height,
    isCalibrating,
    corners,
    hoverCorners,
    unitOfMeasure,
    unitPreferences,
    displaySettings,
  ]);

  function isNearCenter(p: Point): boolean {
    const sum = points.reduce(
      (acc, p) => ({ x: acc.x + p.x, y: acc.y + p.y }),
      { x: 0, y: 0 },
    );
    const center = {
      x: sum.x / points.length,
      y: sum.y / points.length,
    };
    return sqrDist(center, p) < 4 * cornerMargin ** 2;
  }

  function selectCorners(p: Point): Set<number> {
    const corner = getNearbyCorner(p);
    if (corner !== -1) {
      return new Set([corner]);
    }
    const edges = getNearbyEdge(p);
    if (edges.length) {
      return new Set(getNearbyEdge(p));
    }
    if (isNearCenter(p)) {
      return new Set([0, 1, 2, 3]);
    }
    return new Set();
  }

  function getNearbyEdge(p: Point): number[] {
    const distances = points.map((a, idx) =>
      sqrDistToLine([a, points[(idx + 1) % points.length]], p),
    );
    const edge = minIndex(distances);
    if (cornerMargin ** 2 > distances[edge]) {
      return [edge, edge === points.length - 1 ? 0 : edge + 1];
    }
    return [];
  }

  function getNearbyCorner(p: Point): number {
    const distances = points.map((a) => sqrDist(a, p));
    const corner = minIndex(distances);
    if (cornerMargin ** 2 > distances[corner]) {
      return corner;
    }
    return -1;
  }

  const handleKeyDown = useCallback(
    function (e: React.KeyboardEvent) {
      if ((e.key === "Enter" || e.key === " ") && corners.size === 0) {
        // Keyboard users: take corner control back after Escape released it.
        e.preventDefault();
        setCorners(new Set([0]));
      }
      if (e.code === "Escape") {
        if (corners.size) {
          if (e.target instanceof HTMLElement) {
            e.target.blur();
          }
          setCorners(new Set());
        }
      }
    },
    [corners, setCorners],
  );

  useKeyDown(
    (e: KeyboardEvent) => {
      if (refine) {
        refine.setSelected(
          nextControlPoint(
            refine.selected,
            refine.gridSize,
            e.shiftKey ? -1 : 1,
          ),
        );
        return;
      }
      if (corners.size === 4 || corners.size === 0) {
        setCorners(new Set([0]));
      } else {
        const inc = e.shiftKey ? 3 : 1;
        setCorners(new Set(Array.from(corners).map((c) => (c + inc) % 4)));
      }
    },
    [KeyCode.Tab],
    // Tab cycles corners only while a corner is selected and focus is on the
    // grid (or nowhere). After Escape, Tab moves through the controls as usual,
    // so keyboard users are never trapped.
    () =>
      corners.size > 0 &&
      (document.activeElement === document.body ||
        document.activeElement === canvasRef.current),
  );

  // Escape anywhere (not only on the grid) releases corner selection, so a
  // keyboard user can always Tab out to the menus.
  useKeyDown(
    () => setCorners(new Set()),
    [KeyCode.Escape],
    () => isCalibrating && corners.size > 0,
  );

  useProgArrowKeyPoints(
    dispatch,
    corners,
    isCalibrating && !refine,
    fullScreenHandle.active,
  );

  useProgArrowKeyHandler(
    (key, px) => {
      if (!refine) return;
      const offset =
        key === KeyCode.ArrowUp
          ? { x: 0, y: -px }
          : key === KeyCode.ArrowDown
            ? { x: 0, y: px }
            : key === KeyCode.ArrowLeft
              ? { x: -px, y: 0 }
              : { x: px, y: 0 };
      moveControlPoint(refine.selected, offset);
    },
    isCalibrating && refine !== null && refine.selected >= 0,
    [1, 3, 5, 10],
    fullScreenHandle.active,
  );

  function handlePointerDown(e: React.PointerEvent) {
    const p = { x: e.clientX, y: e.clientY };
    if (refine) {
      const index = nearestControlPoint(p);
      if (index >= 0) {
        refine.setSelected(index);
        setDragPoint(p);
        setHoverControl(-1);
      }
      return;
    }
    const selectedCorners = selectCorners(p);
    if (selectedCorners.size) {
      setDragPoint(p);
      setCorners(selectedCorners);
      setHoverCorners(new Set());
    }
  }

  function handlePointerMove(e: React.PointerEvent) {
    const p = { x: e.clientX, y: e.clientY };
    if (refine) {
      if (dragPoint === null) {
        setHoverControl(nearestControlPoint(p));
      } else if (refine.selected >= 0) {
        moveControlPoint(refine.selected, {
          x: p.x - dragPoint.x,
          y: p.y - dragPoint.y,
        });
        setDragPoint(p);
      }
      return;
    }
    if (dragPoint === null) {
      setHoverCorners(selectCorners(p));
    } else if (corners.size) {
      const newPoints = [...points];
      let dx = p.x - dragPoint.x;
      let dy = p.y - dragPoint.y;
      if (corners.size === 2) {
        // axis constrained edges.
        if (hasTopEdge(corners) || hasBottomEdge(corners)) {
          dx = 0;
        } else {
          dy = 0;
        }
      }
      for (const corner of corners) {
        const currentPoint = newPoints[corner];
        newPoints[corner] = {
          x: currentPoint.x + dx,
          y: currentPoint.y + dy,
        };
      }
      setDragPoint(p);
      dispatch({ type: "set", points: newPoints });
    }
  }

  function handlePointerEnd(e: React.PointerEvent) {
    /* Nothing to do. This short circuit is required to prevent setting
     * the localStorage of the points to invalid values */
    if (dragPoint === null) return;

    localStorage.setItem(
      calibrationContextKey(),
      JSON.stringify(
        getCalibrationContextUpdatedWithEvent(e, fullScreenHandle.active),
      ),
    );
    if (!refine) {
      dispatch({ type: "set", points });
    }
    setDragPoint(null);
  }

  return (
    <canvas
      tabIndex={0}
      ref={canvasRef}
      role="application"
      aria-label={a("calibrationGridLabel")}
      className={`${className} outline-none`}
      onKeyDown={handleKeyDown}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerEnd}
      onPointerOut={handlePointerEnd}
      onPointerLeave={handlePointerEnd}
      onPointerMove={handlePointerMove}
      style={{
        pointerEvents: isCalibrating ? "auto" : "none",
        cursor: dragPoint ? "none" : "grab",
      }}
    />
  );
}

function hasTopEdge(corners: Set<number>): boolean {
  return corners.has(0) && corners.has(1);
}

function hasBottomEdge(corners: Set<number>): boolean {
  return corners.has(2) && corners.has(3);
}

function hasLeftEdge(corners: Set<number>): boolean {
  return corners.has(0) && corners.has(3);
}

function hasRightEdge(corners: Set<number>): boolean {
  return corners.has(1) && corners.has(2);
}

function draw(cs: CanvasState): void {
  const { ctx, isCalibrating } = cs;
  if (isCalibrating) {
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    drawCalibration(cs);
  } else if (cs.isConcave) {
    ctx.fillStyle = cs.errorFillPattern;
    drawPolygon(ctx, cs.points);
    ctx.fill();
  }
}

function drawCalibrationPoints(cs: CanvasState) {
  const { ctx, points, corners, hoverCorners, displaySettings } = cs;
  points.forEach((point, index) => {
    ctx.beginPath();
    const oneCorner = corners.size === 1 && corners.has(index);
    const radius = oneCorner ? 20 : 10;
    ctx.strokeStyle = oneCorner
      ? accentColor(displaySettings, "rgb(147, 51, 234)")
      : strokeColor(displaySettings);
    if (hoverCorners.size === 1 && hoverCorners.has(index)) {
      ctx.setLineDash([4, 4]);
    } else {
      ctx.setLineDash([]);
    }
    ctx.arc(point.x, point.y, radius, 0, 2 * Math.PI);
    ctx.lineWidth = 2;
    ctx.stroke();
  });
}

function drawCalibration(cs: CanvasState): void {
  const {
    ctx,
    points,
    errorFillPattern,
    isConcave,
    corners,
    hoverCorners,
    width,
    height,
  } = cs;
  if (isConcave) {
    ctx.fillStyle = errorFillPattern;
    drawPolygon(ctx, points);
    ctx.fill();
  } else {
    ctx.lineWidth = 2;
    ctx.strokeStyle = strokeColor(cs.displaySettings);
    ctx.save();
    for (let i = 0; i < points.length; i++) {
      const j = (i + 1) % points.length;
      const p1 = points[i];
      const p2 = points[j];
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      const isHovered = hoverCorners.has(i) && hoverCorners.has(j);
      if (isHovered) {
        ctx.setLineDash([4, 4]);
      } else {
        ctx.setLineDash([]);
      }
      ctx.stroke();
    }
    ctx.restore();

    function drawChevron(p: Point, angle: number) {
      const ctr = transformPoint(p, cs.perspective);
      ctx.save();
      ctx.translate(ctr.x, ctr.y);
      ctx.rotate(angle);
      const t = 20;
      const s = 10;
      ctx.moveTo(t, -t);
      ctx.lineTo(s, 0);
      ctx.lineTo(t, t);
      ctx.restore();
    }

    ctx.beginPath();
    if (hasTopEdge(corners)) {
      drawChevron({ x: width * 0.5, y: 0 }, Math.PI / 2);
    }
    if (hasBottomEdge(corners)) {
      drawChevron({ x: width * 0.5, y: height }, (Math.PI * 3) / 2);
    }
    if (hasLeftEdge(corners)) {
      drawChevron({ x: 0, y: height * 0.5 }, 0);
    }
    if (hasRightEdge(corners)) {
      drawChevron({ x: width, y: height * 0.5 }, Math.PI);
    }
    ctx.stroke();
    drawGrid(cs, 0);
  }

  drawCalibrationPoints(cs);
}

/** Draws the warped calibration grid and the refined control points. */
function drawRefine(
  cs: CanvasState,
  refine: RefineProps,
  screen: Point[],
  hover: number,
): void {
  const { ctx, displaySettings, width, height } = cs;
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  const stroke = strokeColor(displaySettings.theme);
  if (cs.isConcave) {
    ctx.fillStyle = cs.errorFillPattern;
    drawPolygon(ctx, cs.points);
    ctx.fill();
    return;
  }
  if (refine.warp && refine.valid) {
    const pd = refine.ptDensity;
    const projection = makeProjection(
      getPerspectiveTransformFromPoints(cs.points, width, height, pd, false),
      refine.warp,
    );
    cs.warpToScreen = (p) => projection.toScreen({ x: p.x * pd, y: p.y * pd });
  }
  ctx.save();
  ctx.lineWidth = 2;
  ctx.strokeStyle = stroke;
  const outline = projectPolygon(cs, rectCorners(width, height));
  drawPolyline(ctx, [...outline, outline[0]]);
  ctx.restore();
  ctx.strokeStyle = stroke;
  ctx.fillStyle = stroke;
  drawGrid(cs, 0);

  const purple = "rgb(147, 51, 234)";
  const red = "rgb(220, 38, 38)";
  ctx.save();
  ctx.font = "14px sans-serif";
  ctx.textBaseline = "bottom";
  screen.forEach((p, i) => {
    const corner = isCornerIndex(i, refine.gridSize);
    const selected = i === refine.selected;
    const residual = refine.report?.points[i];
    const flagged = Boolean(residual?.flagged);
    ctx.beginPath();
    ctx.setLineDash(i === hover ? [4, 4] : []);
    ctx.lineWidth = 2;
    ctx.strokeStyle =
      !refine.valid || flagged ? red : selected ? purple : stroke;
    if (corner) {
      // Corners come from the 4-corner calibration and are fixed here.
      ctx.rect(p.x - 6, p.y - 6, 12, 12);
    } else {
      ctx.arc(p.x, p.y, selected ? 20 : 10, 0, 2 * Math.PI);
      // Crosshair to place precisely on the mat intersection.
      ctx.moveTo(p.x - 4, p.y);
      ctx.lineTo(p.x + 4, p.y);
      ctx.moveTo(p.x, p.y - 4);
      ctx.lineTo(p.x, p.y + 4);
    }
    ctx.stroke();
    if (!corner && residual) {
      const unit = cs.unitOfMeasure;
      const label =
        residual.refinedMm === null
          ? formatError(residual.fourPointMm, unit)
          : `${formatError(residual.fourPointMm, unit)} → ${formatError(residual.refinedMm, unit)}${flagged ? " !" : ""}`;
      const x = p.x + (selected ? 22 : 12);
      const y = p.y - (selected ? 14 : 8);
      ctx.lineWidth = 3;
      ctx.strokeStyle = fillColor(displaySettings.theme);
      ctx.setLineDash([]);
      ctx.strokeText(label, x, y);
      ctx.fillStyle = flagged ? red : stroke;
      ctx.fillText(label, x, y);
    }
  });
  ctx.restore();
}
