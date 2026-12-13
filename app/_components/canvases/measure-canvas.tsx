import {
  angleDeg,
  constrained,
  dist,
  distToLine,
  transformLine,
  transformPoint,
  transformPoints,
} from "@/_lib/geometry";
import { CSS_PIXELS_PER_INCH } from "@/_lib/pixels-per-inch";
import { Point } from "@/_lib/point";
import Matrix, { inverse } from "ml-matrix";
import React, {
  Dispatch,
  MutableRefObject,
  SetStateAction,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  drawLine,
  drawArrow,
  drawCircle,
  drawPolyline,
  drawPolylineArrow,
} from "@/_lib/drawing";
import { MeshWarp, projectSegment } from "@/_lib/warp";
import {
  useLinesContext,
  useTransformContext,
  useTransformerContext,
} from "@/_hooks/use-transform-context";
import { useReportLines } from "@/_hooks/use-fabric-context";
import { Line } from "@/_lib/interfaces/line";
import { nextIndex, previousIndex } from "@/_lib/table-controls";

import { KeyCode } from "@/_lib/key-code";
import LineMenu from "@/_components/menus/line-menu";
import { useKeyDown } from "@/_hooks/use-key-down";
import { useKeyUp } from "@/_hooks/use-key-up";
import { MenuStates } from "@/_lib/menu-states";
import {
  displayUnit,
  formatLength,
  getDefaultUnitPreferences,
  parseInches,
  parseLengthList,
  UnitPreferences,
} from "@/_lib/measure-units";
import {
  biasGuideLines,
  boundsOf,
  extendLine,
  netLength,
  NetLength,
  pathLength,
  polylineLength,
  smoothCurve,
  TallyItem,
} from "@/_lib/measure-geometry";
import {
  accentColor,
  DisplaySettings,
  fillColor,
  getDefaultDisplaySettings,
  overlayTextScale,
  strokeColor,
} from "@/_lib/display-settings";
import MeasureToolsPanel, {
  BiasSettings,
  CurveOptions,
  defaultBiasSpacing,
  getDefaultBiasSettings,
  getDefaultCurveOptions,
  MeasureMode,
  MEASURE_MODES,
} from "@/_components/menus/measure-tools-panel";

/** Per-file pattern measurements, saved as `measureTools:${fileName}`. */
interface SavedPatternMeasurements {
  curve: Point[];
  curveOptions: CurveOptions;
  tally: TallyItem[];
}

/** Table (mat space) measurements and helpers, independent of the file. */
interface SavedTableMeasurements {
  mode: MeasureMode;
  trace: Point[];
  distance: Point[];
  reference: Line | null;
  bias: BiasSettings;
}

const TABLE_MEASUREMENTS_KEY = "tableMeasurements";

function readJSON<T>(key: string): Partial<T> | null {
  try {
    const s = localStorage.getItem(key);
    return s ? (JSON.parse(s) as Partial<T>) : null;
  } catch (e) {
    return null;
  }
}

function isPointArray(v: unknown): v is Point[] {
  return (
    Array.isArray(v) &&
    v.every(
      (p) =>
        p &&
        Number.isFinite(p.x) &&
        Number.isFinite(p.y) &&
        "x" in p &&
        "y" in p,
    )
  );
}

/** Line actions that remote controls can trigger. Each returns false if there was nothing to act on. */
export interface LineActions {
  next: () => boolean;
  previous: () => boolean;
  markCut: () => boolean;
  restoreCut: () => boolean;
  flipAlong: () => boolean;
}

export interface LineStatus {
  /** Zero-based selected line, or -1. */
  selected: number;
  total: number;
  cut: number;
}

import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import { useAnnounce } from "@/_hooks/use-announcer";
import { useOptionalPieces } from "@/_hooks/use-pieces";
import { LineControls, LineSummary } from "@/_lib/line-controls";

export default function MeasureCanvas({
  perspective,
  calibrationTransform,
  unitOfMeasure,
  unitPreferences = getDefaultUnitPreferences(),
  displaySettings = getDefaultDisplaySettings(),
  measureToolsOpen = false,
  setMeasureToolsOpen = () => {},
  className,
  measuring,
  setMeasuring,
  gridCenter,
  zoomedOut,
  magnifying,
  menusHidden,
  menuStates,
  file = null,
  lineActionsRef,
  onLineStatus,
  lineMenuContainer,
  lineMenuHidden = false,
  onSelectedLineChange,
  lineControlsRef,
  onLinesChange,
  children,
  warp = null,
}: {
  perspective: Matrix;
  calibrationTransform: Matrix;
  unitOfMeasure: string;
  unitPreferences?: UnitPreferences;
  displaySettings?: DisplaySettings;
  measureToolsOpen?: boolean;
  setMeasureToolsOpen?: Dispatch<SetStateAction<boolean>>;
  className?: string;
  measuring: boolean;
  setMeasuring: Dispatch<SetStateAction<boolean>>;
  gridCenter: Point;
  zoomedOut: boolean;
  magnifying: boolean;
  menusHidden: boolean;
  menuStates: MenuStates;
  /** The open file, for per-file measuring-tool state. */
  file?: File | null;
  lineActionsRef?: MutableRefObject<LineActions | null>;
  onLineStatus?: (status: LineStatus) => void;
  /** Where to render the line menu, so it comes after the header in tab order. */
  lineMenuContainer?: HTMLElement | null;
  lineMenuHidden?: boolean;
  /** Reports the selected line in mat space (or null) for contextual warnings. */
  onSelectedLineChange?: (line: Line | null) => void;
  /** Filled with handles to drive the line tool from elsewhere (remote). */
  lineControlsRef?: MutableRefObject<LineControls | null>;
  /** Called when the number of lines or the selected line changes. */
  onLinesChange?: (summary: LineSummary) => void;
  children: React.ReactNode;
  /**
   * The refined (multi-point) warp, when it applies. Lines are drawn through
   * it and pointer positions are mapped back through its inverse.
   */
  warp?: MeshWarp | null;
}) {
  const a = useTranslations("Accessibility");
  const announce = useAnnounce();
  // True while the user is drawing a brand new line (not editing an end).
  const drawingNewLine = useRef(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dragOffset = useRef<Point | null>(null);

  // Lines are in pattern space coordinates. They live in the workspace so they
  // are saved per file and are part of the undo history.
  const { lines, selectedLine, setSelectedLine, setLines } = useLinesContext();
  // Every pointer gesture gets its own key so all its updates are one undo step.
  const gestureCount = useRef(0);
  const gestureKey = useRef("");
  const gesture = () => ({ key: gestureKey.current, windowMs: Infinity });
  const [axisConstrained, setAxisConstrained] = useState<boolean>(false);
  // Lines deleted ("marked cut"), most recent last, so they can be restored.
  const [cutLines, setCutLines] = useState<{ line: Line; index: number }[]>([]);

  // Measuring tools (SIZE-05, POS-04) and bias helpers (LAY-12).
  const [mode, setMode] = useState<MeasureMode>("line");
  const [curve, setCurve] = useState<Point[]>([]); // pattern space
  const [curveOptions, setCurveOptions] = useState<CurveOptions>(
    getDefaultCurveOptions(),
  );
  const [tally, setTally] = useState<TallyItem[]>([]);
  const [trace, setTrace] = useState<Point[]>([]); // mat (table) space
  const [distance, setDistance] = useState<Point[]>([]); // mat (table) space
  const [reference, setReference] = useState<Line | null>(null); // mat space
  const [bias, setBias] = useState<BiasSettings>(getDefaultBiasSettings());
  const dragVertex = useRef<{ index: number; offset: Point } | null>(null);
  const patternLoadedFor = useRef<string | null>(null);
  const tableLoaded = useRef(false);

  const transform = useTransformContext();
  const transformer = useTransformerContext();
  // Share the line tool lines so a grainline can be used by the fabric tools.
  useReportLines(lines, selectedLine);

  // Share the lines with the piece layer (e.g. "use line as grainline").
  const setPieceLineTool = useOptionalPieces()?.setLineTool;
  useEffect(() => {
    setPieceLineTool?.(lines, selectedLine);
  }, [setPieceLineTool, lines, selectedLine]);

  const toolMode = mode !== "line";
  const toolActive = measuring && toolMode;
  const disablePointer = measuring || dragOffset.current;

  // Mat ↔ client, through the warp when it is on.
  const matToClient = (m: Point) =>
    transformPoint(warp ? warp.forward(m) : m, calibrationTransform);
  const clientToMat = (c: Point) => {
    const m = transformPoint(c, perspective);
    return warp ? warp.inverse(m) : m;
  };
  /** Screen polyline for a mat-space line. */
  const matLineToClient = (line: Line): Point[] =>
    warp
      ? projectSegment(line[0], line[1], matToClient, true)
      : transformLine(line, calibrationTransform);

  const endCircleRadius = 24;
  const lineTouchRadius = 48;
  const vertexRadius = 7;

  const unit = displayUnit(unitOfMeasure, unitPreferences);
  const stroke = strokeColor(displaySettings);
  const fill = fillColor(displaySettings);

  // Points of the active tool, in mat space.
  const toolPointsMat = useCallback((): Point[] => {
    switch (mode) {
      case "curve":
        return transformPoints(curve, transform);
      case "trace":
        return trace;
      case "distance":
        return distance;
      default:
        return [];
    }
  }, [mode, curve, trace, distance, transform]);

  const setToolPointsMat = (points: Point[]) => {
    switch (mode) {
      case "curve":
        setCurve(transformPoints(points, inverse(transform)));
        break;
      case "trace":
        setTrace(points);
        break;
      case "distance":
        setDistance(points);
        break;
    }
  };

  const curveResult: NetLength | null = useMemo(() => {
    if (curve.length < 2) {
      return null;
    }
    const raw =
      pathLength(transformPoints(curve, transform), curveOptions.smooth) /
      CSS_PIXELS_PER_INCH;
    return netLength(raw, {
      seamAllowance: parseInches(curveOptions.seamAllowance, unit) ?? 0,
      seamAllowanceEnds: curveOptions.seamAllowanceEnds,
      dartIntakes: parseLengthList(curveOptions.darts, unit) ?? [],
      onFold: curveOptions.onFold,
    });
  }, [curve, transform, curveOptions, unit]);

  // Current measurement of the active mode, in inches.
  const currentValue: number | null = useMemo(() => {
    switch (mode) {
      case "curve":
        return curveResult?.net ?? null;
      case "trace":
        return trace.length >= 2
          ? polylineLength(trace) / CSS_PIXELS_PER_INCH
          : null;
      case "distance":
        return distance.length === 2
          ? dist(distance[0], distance[1]) / CSS_PIXELS_PER_INCH
          : null;
      case "line":
        return selectedLine >= 0 && lines[selectedLine]
          ? dist(...transformLine(lines[selectedLine], transform)) /
              CSS_PIXELS_PER_INCH
          : null;
    }
  }, [mode, curveResult, trace, distance, selectedLine, lines, transform]);

  const handleToolPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const client = { x: e.clientX, y: e.clientY };
    const points = toolPointsMat();
    const clientPoints = points.map(matToClient);

    // Grab an existing point to adjust it.
    let nearest = -1;
    let nearestDist = lineTouchRadius / 2;
    clientPoints.forEach((p, i) => {
      const d = dist(p, client);
      if (d < nearestDist) {
        nearest = i;
        nearestDist = d;
      }
    });
    if (nearest >= 0) {
      const p = clientPoints[nearest];
      dragVertex.current = {
        index: nearest,
        offset: { x: p.x - client.x, y: p.y - client.y },
      };
      return;
    }

    const mat = clientToMat(client);
    let newPoints: Point[];
    if (mode === "distance") {
      newPoints = points.length === 1 ? [points[0], mat] : [mat];
    } else {
      newPoints = [...points, mat];
    }
    setToolPointsMat(newPoints);
    dragVertex.current = {
      index: newPoints.length - 1,
      offset: { x: 0, y: 0 },
    };
  };

  const handleToolPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const drag = dragVertex.current;
    if (!drag) {
      return;
    }
    if (e.buttons === 0) {
      dragVertex.current = null;
      return;
    }
    const mat = clientToMat({
      x: e.clientX + drag.offset.x,
      y: e.clientY + drag.offset.y,
    });
    const points = toolPointsMat().slice();
    if (drag.index < points.length) {
      points[drag.index] = mat;
      setToolPointsMat(points);
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (toolActive) {
      handleToolPointerDown(e);
      return;
    }
    e.preventDefault();
    const client = { x: e.clientX, y: e.clientY };
    const patternToClient = calibrationTransform.mmul(transform);

    // Possibly select a line.
    for (let i = 0; i < lines.length; i++) {
      const patternLine = lines[i];
      const clientLine: Line = warp
        ? [
            matToClient(transformPoint(patternLine[0], transform)),
            matToClient(transformPoint(patternLine[1], transform)),
          ]
        : transformLine(patternLine, patternToClient);
      // Start dragging one end of the selected line?
      if (selectedLine == i) {
        let minDist = lineTouchRadius;
        let minEnd = -1;
        for (const end of [0, 1]) {
          const clientEnd = clientLine[end];
          const d = dist(clientEnd, client);
          if (d < minDist) {
            minDist = d;
            dragOffset.current = {
              x: clientEnd.x - client.x,
              y: clientEnd.y - client.y,
            };
            minEnd = end;
          }
        }
        if (minEnd >= 0) {
          gestureKey.current = `line-${++gestureCount.current}`;
          if (minEnd == 0) {
            // Swap to always drag the end.
            setLines(lines.toSpliced(i, 1, [patternLine[1], patternLine[0]]), {
              key: gestureKey.current,
              windowMs: Infinity,
            });
          }
          e.stopPropagation();
          return;
        }
      }

      if (distToLine(clientLine, client) < endCircleRadius) {
        // select/deselect the line.
        setSelectedLine(i == selectedLine ? -1 : i);
        e.stopPropagation();
        return;
      }
    }

    // Nothing selected.
    setSelectedLine(-1);
    dragOffset.current = null;

    if (!measuring) {
      return;
    }

    // Create a new line and start dragging its end.
    const pattern = warp
      ? transformPoint(clientToMat(client), inverse(transform))
      : transformPoint(client, inverse(patternToClient));
    gestureKey.current = `line-${++gestureCount.current}`;
    setLines([...lines, [pattern, pattern]], {
      key: gestureKey.current,
      windowMs: Infinity,
      selectedLine: lines.length,
    });
    drawingNewLine.current = true;
    dragOffset.current = {
      x: 0,
      y: 0,
    };
    e.stopPropagation();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragVertex.current) {
      handleToolPointerMove(e);
      return;
    }
    e.preventDefault();
    if (e.buttons === 0 && dragOffset.current) {
      e.stopPropagation();
      // If the mouse button is released, end the drag.
      dragOffset.current = null;
      return;
    }

    // Dragging an end of a line?
    if (selectedLine >= 0 && dragOffset.current) {
      e.stopPropagation();
      const client = { x: e.clientX, y: e.clientY };
      const clientDestination = {
        x: client.x + dragOffset.current.x,
        y: client.y + dragOffset.current.y,
      };
      const clientToPattern = inverse(transform).mmul(perspective);
      const patternDestination = warp
        ? transformPoint(clientToMat(clientDestination), inverse(transform))
        : transformPoint(clientDestination, clientToPattern);
      // Never mutate a line in place: earlier versions are kept for undo.
      const patternLine: Line = [lines[selectedLine][0], patternDestination];
      setLines(lines.toSpliced(selectedLine, 1, patternLine), gesture());
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragVertex.current) {
      e.preventDefault();
      e.stopPropagation();
      dragVertex.current = null;
      return;
    }
    e.preventDefault();
    if (!dragOffset.current) {
      return;
    }

    const client = {
      x: e.clientX + dragOffset.current.x,
      y: e.clientY + dragOffset.current.y,
    };

    dragOffset.current = null;

    e.stopPropagation();
    // finish the line.
    if (selectedLine < 0 || selectedLine >= lines.length) {
      return;
    }
    const patternAnchor = lines[selectedLine][0];
    const matAnchor = transformPoint(patternAnchor, transform);
    const destMat = clientToMat(client);
    let matFinal = destMat;
    if (axisConstrained) {
      matFinal = constrained(destMat, matAnchor);
    }
    // If it's too small, drop a reasonable size line instead.
    if (dist(matFinal, matAnchor) < CSS_PIXELS_PER_INCH / 16) {
      matFinal = { x: matAnchor.x + CSS_PIXELS_PER_INCH, y: matAnchor.y };
    }
    const patternFinal = transformPoint(matFinal, inverse(transform));
    if (!zoomedOut) {
      setMeasuring(false);
    }
    const finalLine: Line = [patternAnchor, patternFinal];
    setLines(lines.toSpliced(selectedLine, 1, finalLine), gesture());
    if (drawingNewLine.current) {
      drawingNewLine.current = false;
      announce(
        a("lineAdded", {
          measurement: measurementsString(
            transformLine(finalLine, transform),
            unitOfMeasure,
            unitPreferences,
          ),
          count: lines.length,
        }),
      );
    }
  };

  function handleDeleteLine() {
    if (selectedLine >= 0) {
      setCutLines([
        ...cutLines,
        { line: lines[selectedLine], index: selectedLine },
      ]);
      setLines(lines.toSpliced(selectedLine, 1), {
        selectedLine: selectedLine == 0 ? lines.length - 2 : selectedLine - 1,
      });
      announce(a("lineDeleted", { count: lines.length - 1 }));
    }
  }

  function handleUndoPoint() {
    const points = toolPointsMat();
    if (points.length > 0) {
      setToolPointsMat(points.slice(0, -1));
    }
  }

  function handleClearPoints() {
    setToolPointsMat([]);
  }

  function handleSetReference(matLine?: Line) {
    const line =
      matLine ??
      (selectedLine >= 0 && lines[selectedLine]
        ? transformLine(lines[selectedLine], transform)
        : null);
    if (line) {
      // Stored in table space, so it stays on the fabric (e.g. a selvage)
      // while the pattern is moved or rotated.
      setReference([{ ...line[0] }, { ...line[1] }]);
    }
  }

  useEffect(() => {
    if (measuring && !toolMode && selectedLine < 0 && lines.length > 0) {
      setSelectedLine(0);
    }
  }, [measuring, toolMode, lines.length, selectedLine, setSelectedLine]);

  useKeyDown(() => {
    setAxisConstrained(true);
  }, [KeyCode.Shift]);

  useKeyUp(() => {
    setAxisConstrained(false);
  }, [KeyCode.Shift]);

  // While tapping points: Backspace removes the last point, Enter finishes.
  useEffect(() => {
    if (!toolActive) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        (target &&
          ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName ?? ""))
      ) {
        return;
      }
      if (e.key === KeyCode.Backspace) {
        e.preventDefault();
        handleUndoPoint();
      } else if (e.key === KeyCode.Enter) {
        e.preventDefault();
        setMeasuring(false);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.canvas.width = window.innerWidth;
        ctx.canvas.height = window.innerHeight;
        ctx.strokeStyle = displaySettings
          ? accentColor(displaySettings, "#9333ea")
          : "#9333ea";

        ctx.lineWidth = 4;
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        const screenDiagonal = Math.hypot(canvas.width, canvas.height);
        const screenMatBounds = boundsOf(
          transformPoints(
            [
              { x: 0, y: 0 },
              { x: canvas.width, y: 0 },
              { x: canvas.width, y: canvas.height },
              { x: 0, y: canvas.height },
            ],
            perspective,
          ),
        );

        // Reference line (grainline or selvage) and 45° bias guides.
        if (reference) {
          const matLength = Math.max(
            screenMatBounds.maxX - screenMatBounds.minX,
            screenMatBounds.maxY - screenMatBounds.minY,
          );
          if (bias.show) {
            const spacing =
              (parseInches(bias.spacing, unit) ??
                defaultBiasSpacing(unitOfMeasure)) * CSS_PIXELS_PER_INCH;
            const guides = biasGuideLines(
              reference,
              spacing,
              screenMatBounds,
              bias.direction,
            );
            ctx.save();
            ctx.strokeStyle = stroke;
            ctx.lineWidth = 1.5;
            ctx.setLineDash([12, 8]);
            for (const g of guides) {
              drawPolyline(ctx, matLineToClient(g));
            }
            ctx.restore();
          }
          ctx.save();
          ctx.strokeStyle = stroke;
          ctx.lineWidth = 3;
          ctx.setLineDash([24, 6, 4, 6]);
          drawPolyline(
            ctx,
            matLineToClient(
              extendLine(reference, matLength * 3 + screenDiagonal),
            ),
          );
          ctx.restore();
        }

        const patternToClient = calibrationTransform.mmul(transform);
        // Unselected lines are dashed and the selected one is an arrow with
        // end marks, so they differ by shape and not only by colour.
        ctx.save();
        ctx.setLineDash([12, 6]);
        for (let i = 0; i < lines.length; i++) {
          if (i !== selectedLine) {
            if (warp) {
              drawPolyline(
                ctx,
                matLineToClient(transformLine(lines[i], transform)),
              );
            } else {
              drawLine(ctx, transformLine(lines[i], patternToClient));
            }
          }
        }
        ctx.restore();
        if (lines.length > 0 && selectedLine >= 0) {
          const patternLine = lines[selectedLine];
          const matLine = transformLine(patternLine, transform);
          if (axisConstrained && dragOffset.current) {
            matLine[1] = constrained(matLine[1], matLine[0]);
          }
          if (warp) {
            const clientPolyline = matLineToClient(matLine);
            drawPolylineArrow(ctx, clientPolyline);
            drawMeasurementsAt(
              ctx,
              matLine,
              clientPolyline[clientPolyline.length - 1],
            );
          } else {
            const clientLine = transformLine(matLine, calibrationTransform);
            drawArrow(ctx, clientLine);
            drawMeasurementsAt(ctx, matLine, clientLine[1]);
          }
        }

        // Curve, trace and distance measurements: only the active one, and
        // only while measuring or while the tools panel is open.
        if (toolMode && (measuring || measureToolsOpen)) {
          drawToolMeasurement(ctx);
        }
      }
    }

    function drawToolMeasurement(ctx: CanvasRenderingContext2D) {
      const matPoints = toolPointsMat();
      if (matPoints.length === 0) {
        return;
      }
      const smooth = mode === "curve" && curveOptions.smooth;
      const path = (smooth ? smoothCurve(matPoints) : matPoints).map(
        matToClient,
      );
      const clientPoints = matPoints.map(matToClient);
      ctx.save();
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      // Halo first so the line reads on any fabric.
      for (const [color, width] of [
        [fill, 7],
        [stroke, 3],
      ] as [string, number][]) {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        if (mode === "distance" && clientPoints.length === 2) {
          drawArrow(ctx, [clientPoints[0], clientPoints[1]]);
          drawArrow(ctx, [clientPoints[1], clientPoints[0]]);
        } else {
          ctx.beginPath();
          path.forEach((p, i) =>
            i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y),
          );
          ctx.stroke();
        }
      }
      ctx.lineWidth = 2;
      ctx.strokeStyle = stroke;
      ctx.fillStyle = fill;
      for (const p of clientPoints) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, vertexRadius, 0, 2 * Math.PI);
        ctx.fill();
        drawCircle(ctx, p, vertexRadius);
      }
      ctx.restore();

      if (currentValue === null) {
        return;
      }
      const anchor =
        mode === "distance"
          ? {
              x: (clientPoints[0].x + clientPoints[1].x) / 2,
              y: (clientPoints[0].y + clientPoints[1].y) / 2,
            }
          : clientPoints[clientPoints.length - 1];
      const lines = [
        formatLength(currentValue, unitOfMeasure, unitPreferences),
      ];
      if (
        mode === "curve" &&
        curveResult &&
        (curveResult.seamAllowance > 0 ||
          curveResult.darts > 0 ||
          curveResult.multiplier !== 1)
      ) {
        lines.push(
          `${formatLength(curveResult.raw, unitOfMeasure, unitPreferences)}` +
            (curveResult.seamAllowance > 0
              ? ` − ${formatLength(curveResult.seamAllowance, unitOfMeasure, unitPreferences)}`
              : "") +
            (curveResult.darts > 0
              ? ` − ${formatLength(curveResult.darts, unitOfMeasure, unitPreferences)}`
              : "") +
            (curveResult.multiplier !== 1 ? ` ×${curveResult.multiplier}` : ""),
        );
      }
      drawLargeLabel(ctx, lines, anchor);
    }

    function drawLargeLabel(
      ctx: CanvasRenderingContext2D,
      text: string[],
      at: Point,
    ) {
      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.lineJoin = "round";
      ctx.strokeStyle = fill;
      ctx.fillStyle = stroke;
      const big = 64;
      const small = 28;
      // Keep the label on screen.
      ctx.font = `bold ${big}px sans-serif`;
      const w = ctx.measureText(text[0]).width;
      const x = Math.min(
        Math.max(at.x, w / 2 + 8),
        ctx.canvas.width - w / 2 - 8,
      );
      let y = at.y - 36;
      const totalHeight = big + (text.length > 1 ? small + 8 : 0);
      if (y - totalHeight < 8) {
        y = at.y + 36 + totalHeight;
      }
      if (text.length > 1) {
        ctx.font = `${small}px sans-serif`;
        ctx.lineWidth = 6;
        ctx.strokeText(text[1], x, y);
        ctx.fillText(text[1], x, y);
        y -= small + 8;
      }
      ctx.font = `bold ${big}px sans-serif`;
      ctx.lineWidth = 10;
      ctx.strokeText(text[0], x, y);
      ctx.fillText(text[0], x, y);
      ctx.restore();
    }

    function drawMeasurementsAt(
      ctx: CanvasRenderingContext2D,
      line: Line,
      p1: Point,
    ) {
      ctx.save();
      const textScale = displaySettings ? overlayTextScale(displaySettings) : 1;
      ctx.font = `${24 * textScale}px sans-serif`;
      ctx.strokeStyle = "#fff";
      ctx.fillStyle = "#000";
      const text = measurementsString(line, unitOfMeasure, unitPreferences);
      ctx.lineWidth = 4;
      const location = {
        x: p1.x,
        y: p1.y - endCircleRadius - 8 * textScale,
      };
      ctx.strokeText(text, location.x, location.y);
      ctx.fillText(text, location.x, location.y);
      ctx.restore();
    }
    // matLineToClient only depends on warp and calibrationTransform.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    perspective,
    unitOfMeasure,
    unitPreferences,
    axisConstrained,
    calibrationTransform,
    lines,
    transform,
    selectedLine,
    measuring,
    measureToolsOpen,
    mode,
    toolMode,
    toolPointsMat,
    curveOptions.smooth,
    curveResult,
    currentValue,
    reference,
    bias,
    unit,
    stroke,
    fill,
    displaySettings,
    warp,
  ]);

  // Load and save per-file pattern measurements (curve, options, tally).
  const fileKey = `measureTools:${file?.name ?? "default"}`;
  // Cut (deleted) lines that can be restored belong to the open file.
  useEffect(() => {
    setCutLines([]);
  }, [fileKey]);
  useEffect(() => {
    const saved = readJSON<SavedPatternMeasurements>(fileKey);
    setCurve(isPointArray(saved?.curve) ? saved.curve : []);
    setCurveOptions({ ...getDefaultCurveOptions(), ...saved?.curveOptions });
    setTally(Array.isArray(saved?.tally) ? saved.tally : []);
    patternLoadedFor.current = fileKey;
  }, [fileKey]);
  useEffect(() => {
    if (patternLoadedFor.current !== fileKey) {
      return;
    }
    const value: SavedPatternMeasurements = { curve, curveOptions, tally };
    localStorage.setItem(fileKey, JSON.stringify(value));
  }, [fileKey, curve, curveOptions, tally]);

  // Load and save table measurements and helpers.
  useEffect(() => {
    const saved = readJSON<SavedTableMeasurements>(TABLE_MEASUREMENTS_KEY);
    if (saved) {
      if (saved.mode && MEASURE_MODES.includes(saved.mode)) {
        setMode(saved.mode);
      }
      if (isPointArray(saved.trace)) setTrace(saved.trace);
      if (isPointArray(saved.distance)) setDistance(saved.distance.slice(0, 2));
      if (isPointArray(saved.reference) && saved.reference.length === 2) {
        setReference([saved.reference[0], saved.reference[1]]);
      }
      setBias({ ...getDefaultBiasSettings(), ...saved.bias });
    }
    tableLoaded.current = true;
  }, []);
  useEffect(() => {
    if (!tableLoaded.current) {
      return;
    }
    const value: SavedTableMeasurements = {
      mode,
      trace,
      distance,
      reference,
      bias,
    };
    localStorage.setItem(TABLE_MEASUREMENTS_KEY, JSON.stringify(value));
  }, [mode, trace, distance, reference, bias]);

  // Bring line i to the centre and rotate it horizontal, as the line menu's
  // previous/next buttons do.
  function alignLine(i: number) {
    const matLine = transformLine(lines[i], transform);
    transformer.align(matLine, [
      gridCenter,
      { x: gridCenter.x + 1, y: gridCenter.y },
    ]);
  }

  // One set of line actions serves the table controls (lineActionsRef) and the
  // companion controller (lineControlsRef). Rebuilt every render so they
  // always see the latest state.
  const lineActions: LineActions = {
    next: () => {
      const i = nextIndex(selectedLine, lines.length);
      if (i < 0) return false;
      setSelectedLine(i);
      alignLine(i);
      return true;
    },
    previous: () => {
      const i = previousIndex(selectedLine, lines.length);
      if (i < 0) return false;
      setSelectedLine(i);
      alignLine(i);
      return true;
    },
    markCut: () => {
      if (selectedLine < 0 || selectedLine >= lines.length) return false;
      handleDeleteLine();
      return true;
    },
    restoreCut: () => {
      const last = cutLines[cutLines.length - 1];
      if (!last) return false;
      const index = Math.min(last.index, lines.length);
      setLines(lines.toSpliced(index, 0, last.line), {
        selectedLine: index,
      });
      setCutLines(cutLines.slice(0, -1));
      return true;
    },
    flipAlong: () => {
      if (selectedLine < 0 || selectedLine >= lines.length) return false;
      transformer.flipAlong(transformLine(lines[selectedLine], transform));
      return true;
    },
  };
  if (lineActionsRef) {
    lineActionsRef.current = lineActions;
  }
  if (lineControlsRef) {
    lineControlsRef.current = {
      next: lineActions.next,
      prev: lineActions.previous,
      // "Cut" from the phone marks the line cut, so it can be restored (U).
      cut: lineActions.markCut,
      snapshot: () => ({ lines, selected: selectedLine }),
    };
  }

  useEffect(() => {
    onLinesChange?.({ count: lines.length, selected: selectedLine });
  }, [lines.length, selectedLine, onLinesChange]);

  useEffect(() => {
    onLineStatus?.({
      selected: selectedLine,
      total: lines.length,
      cut: cutLines.length,
    });
  }, [onLineStatus, selectedLine, lines.length, cutLines.length]);

  useEffect(() => {
    if (!onSelectedLineChange) return;
    const patternLine = selectedLine >= 0 ? lines[selectedLine] : undefined;
    onSelectedLineChange(
      patternLine ? transformLine(patternLine, transform) : null,
    );
  }, [lines, selectedLine, transform, onSelectedLineChange]);

  useEffect(() => {
    if (zoomedOut || magnifying) {
      setMeasuring(false);
      setSelectedLine(-1);
    }
  }, [zoomedOut, magnifying, setMeasuring, setSelectedLine]);

  const pointCount =
    mode === "curve"
      ? curve.length
      : mode === "trace"
        ? trace.length
        : mode === "distance"
          ? distance.length
          : 0;

  return (
    <div className={className}>
      <div
        onPointerDownCapture={handlePointerDown}
        onPointerMoveCapture={handlePointerMove}
        onPointerUpCapture={handlePointerUp}
        className={`${measuring ? "cursor-crosshair" : ""} h-screen w-screen`}
      >
        <div className={`${disablePointer ? "pointer-events-none" : ""}`}>
          {children}
        </div>
        <canvas
          ref={canvasRef}
          className={`absolute top-0 inset-0 w-full h-full pointer-events-none`}
        ></canvas>
      </div>
      {renderLineMenu(
        <LineMenu
          hidden={lineMenuHidden}
          handleDeleteLine={handleDeleteLine}
          gridCenter={gridCenter}
          setMeasuring={setMeasuring}
          menusHidden={menusHidden}
          menuStates={menuStates}
          reference={reference}
          onBiasFromLine={(matLine) => {
            handleSetReference(matLine);
            setBias({ ...bias, show: true });
          }}
        />,
      )}
      <MeasureToolsPanel
        open={measureToolsOpen && !menusHidden}
        onClose={() => setMeasureToolsOpen(false)}
        mode={mode}
        setMode={(m) => {
          setMode(m);
          if (m !== "line") {
            setSelectedLine(-1);
          }
        }}
        measuring={measuring}
        setMeasuring={setMeasuring}
        unitOfMeasure={unitOfMeasure}
        unitPreferences={unitPreferences}
        curveOptions={curveOptions}
        setCurveOptions={setCurveOptions}
        curveResult={curveResult}
        pointCount={pointCount}
        currentValue={currentValue}
        onUndo={handleUndoPoint}
        onClear={handleClearPoints}
        tally={tally}
        setTally={setTally}
        bias={bias}
        setBias={setBias}
        hasReference={reference !== null}
        onClearReference={() => {
          setReference(null);
          setBias({ ...bias, show: false });
        }}
        canSetReference={selectedLine >= 0}
        onSetReference={() => handleSetReference()}
      />
    </div>
  );

  function renderLineMenu(menu: React.ReactElement) {
    return lineMenuContainer
      ? createPortal(menu as React.ReactNode as never, lineMenuContainer)
      : menu;
  }
}

function measurementsString(
  line: Line,
  unitOfMeasure: string,
  unitPreferences: UnitPreferences,
): string {
  let a = -angleDeg(line);
  if (a < 0) {
    a += 360;
  }
  let label = a.toFixed(0);
  if (label == "360") {
    label = "0";
  }
  const d = formatLength(
    dist(...line) / CSS_PIXELS_PER_INCH,
    unitOfMeasure,
    unitPreferences,
  );
  return `${d} ${label}°`;
}
