import { Line } from "@/_lib/interfaces/line";
import { Point } from "@/_lib/point";
import { CSS_PIXELS_PER_INCH } from "@/_lib/pixels-per-inch";
import { CM } from "@/_lib/unit";

/**
 * Persistent reference guides projected on the table (CAL-08). Positions are
 * stored in true-scale CSS pixels in mat space so they don't change meaning if
 * the unit of measure changes.
 */

export enum TableEdge {
  Top = "top",
  Bottom = "bottom",
  Left = "left",
  Right = "right",
}

export enum GuideOrientation {
  Horizontal = "horizontal",
  Vertical = "vertical",
}

export interface CustomGuide {
  orientation: GuideOrientation;
  /** Distance from the top (horizontal) or left (vertical) edge of the mat. */
  position: number;
}

export interface ReferenceGuides {
  selvage: { enabled: boolean; edge: TableEdge; offset: number };
  fold: { enabled: boolean; orientation: GuideOrientation };
  ruler: { enabled: boolean; edge: TableEdge };
  custom: CustomGuide[];
}

export function getDefaultReferenceGuides(): ReferenceGuides {
  return {
    selvage: {
      enabled: false,
      edge: TableEdge.Bottom,
      offset: CSS_PIXELS_PER_INCH,
    },
    fold: { enabled: false, orientation: GuideOrientation.Horizontal },
    ruler: { enabled: false, edge: TableEdge.Top },
    custom: [],
  };
}

export type GuideKind = "selvage" | "fold" | "custom" | "ruler" | "tick";

export interface GuideLine {
  kind: GuideKind;
  line: Line;
  /** Text label (e.g. "SELVAGE", or a ruler number). */
  label?: string;
  labelAt?: Point;
  /** Relative weight: 1 minor, 2 medium, 3 major. */
  weight: number;
}

/** A line parallel to `edge`, `offset` inside the mat. */
export function lineParallelToEdge(
  edge: TableEdge,
  offset: number,
  width: number,
  height: number,
): Line {
  switch (edge) {
    case TableEdge.Top:
      return [
        { x: 0, y: offset },
        { x: width, y: offset },
      ];
    case TableEdge.Bottom:
      return [
        { x: 0, y: height - offset },
        { x: width, y: height - offset },
      ];
    case TableEdge.Left:
      return [
        { x: offset, y: 0 },
        { x: offset, y: height },
      ];
    case TableEdge.Right:
      return [
        { x: width - offset, y: 0 },
        { x: width - offset, y: height },
      ];
  }
}

function inwardNormal(edge: TableEdge): Point {
  switch (edge) {
    case TableEdge.Top:
      return { x: 0, y: 1 };
    case TableEdge.Bottom:
      return { x: 0, y: -1 };
    case TableEdge.Left:
      return { x: 1, y: 0 };
    case TableEdge.Right:
      return { x: -1, y: 0 };
  }
}

/** Ruler ticks in true scale along one edge of the mat. */
export function rulerTicks(
  edge: TableEdge,
  width: number,
  height: number,
  unitOfMeasure: string,
): GuideLine[] {
  const metric = unitOfMeasure === CM;
  const unit = metric ? CSS_PIXELS_PER_INCH / 2.54 : CSS_PIXELS_PER_INCH;
  // Metric: a tick every cm, medium every 5, labelled every 10.
  // Imperial: a tick every 1/4", medium every 1/2", labelled every inch.
  const step = metric ? unit : unit / 4;
  const mediumEvery = metric ? 5 : 2;
  const majorEvery = metric ? 10 : 4;
  const mm = CSS_PIXELS_PER_INCH / 25.4;
  const lengths = [5 * mm, 8 * mm, 14 * mm];

  const horizontal = edge === TableEdge.Top || edge === TableEdge.Bottom;
  const length = horizontal ? width : height;
  const n = inwardNormal(edge);
  const ticks: GuideLine[] = [];
  const count = Math.floor(length / step + 1e-6);
  for (let i = 0; i <= count; i++) {
    const t = i * step;
    const major = i % majorEvery === 0;
    const medium = i % mediumEvery === 0;
    const weight = major ? 3 : medium ? 2 : 1;
    const tickLength = lengths[weight - 1];
    let start: Point;
    if (horizontal) {
      start = { x: t, y: edge === TableEdge.Top ? 0 : height };
    } else {
      start = { x: edge === TableEdge.Left ? 0 : width, y: t };
    }
    const end = {
      x: start.x + n.x * tickLength,
      y: start.y + n.y * tickLength,
    };
    const tick: GuideLine = { kind: "tick", line: [start, end], weight };
    if (major && i > 0) {
      tick.label = String(Math.round(t / unit));
      tick.labelAt = {
        x: start.x + n.x * (tickLength + 4 * mm),
        y: start.y + n.y * (tickLength + 4 * mm),
      };
    }
    ticks.push(tick);
  }
  return ticks;
}

/** All enabled guide lines in mat space. */
export function computeGuideLines(
  guides: ReferenceGuides,
  width: number,
  height: number,
  unitOfMeasure: string,
  labels: { selvage: string; fold: string } = {
    selvage: "SELVAGE",
    fold: "FOLD",
  },
): GuideLine[] {
  const result: GuideLine[] = [];
  const mm = CSS_PIXELS_PER_INCH / 25.4;
  if (guides.selvage.enabled) {
    const line = lineParallelToEdge(
      guides.selvage.edge,
      guides.selvage.offset,
      width,
      height,
    );
    result.push({
      kind: "selvage",
      line,
      weight: 3,
      label: labels.selvage,
      labelAt: labelPoint(line, 6 * mm),
    });
  }
  if (guides.fold.enabled) {
    const line: Line =
      guides.fold.orientation === GuideOrientation.Horizontal
        ? [
            { x: 0, y: height / 2 },
            { x: width, y: height / 2 },
          ]
        : [
            { x: width / 2, y: 0 },
            { x: width / 2, y: height },
          ];
    result.push({
      kind: "fold",
      line,
      weight: 3,
      label: labels.fold,
      labelAt: labelPoint(line, 6 * mm),
    });
  }
  for (const c of guides.custom) {
    const line: Line =
      c.orientation === GuideOrientation.Horizontal
        ? [
            { x: 0, y: c.position },
            { x: width, y: c.position },
          ]
        : [
            { x: c.position, y: 0 },
            { x: c.position, y: height },
          ];
    result.push({ kind: "custom", line, weight: 2 });
  }
  if (guides.ruler.enabled) {
    result.push(...rulerTicks(guides.ruler.edge, width, height, unitOfMeasure));
  }
  return result;
}

/** A point near the start of a line, nudged to one side, for its label. */
function labelPoint(line: Line, inset: number): Point {
  const [a, b] = line;
  const horizontal = Math.abs(b.x - a.x) >= Math.abs(b.y - a.y);
  return horizontal
    ? { x: a.x + inset * 4, y: a.y - inset }
    : { x: a.x + inset, y: a.y + inset * 4 };
}
