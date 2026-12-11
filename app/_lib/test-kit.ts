/**
 * Geometry for the calibration verification test kit (CAL-04).
 *
 * Everything here is in calibration units (inches or centimetres, matching
 * the calibration's unit of measure), with (0, 0) at the first calibration
 * corner and (width, height) at the opposite one. The calibration homography
 * maps straight lines to straight lines, so drawing each line segment between
 * transformed end points (and each tick at its transformed position) is exact
 * under the calibration transform. Nothing here is drawn as a curve.
 */
import { Point } from "@/_lib/point";
import { Line } from "@/_lib/interfaces/line";
import { CM } from "@/_lib/unit";

export interface TestKitSettings {
  /** Unit the positions and sizes below are in. */
  unit: string;
  /** Side of the test square, or null for the default (10 cm or 4 in). */
  customSquareSize: number | null;
  /** Centres of the test squares. */
  squares: Point[];
  /** Show a horizontal ruler across the full width and a vertical one across the full height. */
  rulers: boolean;
  /** y of the horizontal ruler. */
  rulerY: number;
  /** x of the vertical ruler. */
  rulerX: number;
  /** Show a check grid over the whole calibrated area. */
  grid: boolean;
  gridSpacing: number;
}

export enum KitCorner {
  TopLeft = "topLeft",
  TopRight = "topRight",
  BottomLeft = "bottomLeft",
  BottomRight = "bottomRight",
  Center = "center",
}

export function defaultSquareSize(unit: string): number {
  return unit === CM ? 10 : 4;
}

export function defaultGridSpacing(unit: string): number {
  return unit === CM ? 10 : 4;
}

/** Distance between the finest ruler ticks: 1 mm or 1/8 in. */
export function tickStep(unit: string): number {
  return unit === CM ? 0.1 : 0.125;
}

/** Drag positions snap to this step: 5 mm or 1/4 in. */
export function snapStep(unit: string): number {
  return unit === CM ? 0.5 : 0.25;
}

export function getSquareSize(settings: TestKitSettings): number {
  const s = settings.customSquareSize;
  return s !== null && isFinite(s) && s > 0
    ? s
    : defaultSquareSize(settings.unit);
}

export function snap(value: number, step: number): number {
  return Math.round(value / step) * step;
}

function clamp(v: number, min: number, max: number): number {
  if (max < min) return (min + max) / 2;
  return Math.min(Math.max(v, min), max);
}

/**
 * Keeps a square of the given size inside the calibrated area. If the square
 * is larger than the area along an axis, it is centred on that axis.
 */
export function clampSquareCenter(
  p: Point,
  size: number,
  width: number,
  height: number,
): Point {
  const h = size / 2;
  return {
    x: width < size ? width / 2 : clamp(p.x, h, width - h),
    y: height < size ? height / 2 : clamp(p.y, h, height - h),
  };
}

/** The centre of a square of the given size placed in a corner, or the middle. */
export function cornerSquareCenter(
  corner: KitCorner,
  size: number,
  width: number,
  height: number,
): Point {
  const h = size / 2;
  const left = h;
  const right = width - h;
  const top = h;
  const bottom = height - h;
  let p: Point;
  switch (corner) {
    case KitCorner.TopLeft:
      p = { x: left, y: top };
      break;
    case KitCorner.TopRight:
      p = { x: right, y: top };
      break;
    case KitCorner.BottomLeft:
      p = { x: left, y: bottom };
      break;
    case KitCorner.BottomRight:
      p = { x: right, y: bottom };
      break;
    case KitCorner.Center:
      p = { x: width / 2, y: height / 2 };
      break;
  }
  return clampSquareCenter(p, size, width, height);
}

/** "Edge check" preset: one square in each corner and one in the centre. */
export function edgeCheckCenters(
  size: number,
  width: number,
  height: number,
): Point[] {
  return [
    KitCorner.TopLeft,
    KitCorner.TopRight,
    KitCorner.BottomRight,
    KitCorner.BottomLeft,
    KitCorner.Center,
  ].map((c) => cornerSquareCenter(c, size, width, height));
}

export function getDefaultTestKitSettings(
  unit: string,
  width: number,
  height: number,
): TestKitSettings {
  const size = defaultSquareSize(unit);
  return {
    unit,
    customSquareSize: null,
    squares: [cornerSquareCenter(KitCorner.Center, size, width, height)],
    rulers: true,
    rulerY: clamp(height / 2 + size, 0, height),
    rulerX: clamp(width / 2 + size, 0, width),
    grid: false,
    gridSpacing: defaultGridSpacing(unit),
  };
}

function isNum(n: unknown): n is number {
  return typeof n === "number" && isFinite(n);
}

/**
 * Validates settings loaded from storage. Positions are in calibration units,
 * so settings saved in a different unit are replaced with the defaults.
 */
export function normalizeTestKitSettings(
  raw: unknown,
  unit: string,
  width: number,
  height: number,
): TestKitSettings {
  const defaults = getDefaultTestKitSettings(unit, width, height);
  if (typeof raw !== "object" || raw === null) return defaults;
  const r = raw as Partial<TestKitSettings>;
  if (r.unit !== unit) return defaults;
  const customSquareSize =
    isNum(r.customSquareSize) && r.customSquareSize > 0
      ? r.customSquareSize
      : null;
  const settings: TestKitSettings = {
    ...defaults,
    customSquareSize,
    rulers: typeof r.rulers === "boolean" ? r.rulers : defaults.rulers,
    grid: typeof r.grid === "boolean" ? r.grid : defaults.grid,
    gridSpacing:
      isNum(r.gridSpacing) && r.gridSpacing > 0
        ? r.gridSpacing
        : defaults.gridSpacing,
    rulerX: isNum(r.rulerX) ? clamp(r.rulerX, 0, width) : defaults.rulerX,
    rulerY: isNum(r.rulerY) ? clamp(r.rulerY, 0, height) : defaults.rulerY,
  };
  const size = getSquareSize(settings);
  const squares = Array.isArray(r.squares)
    ? r.squares
        .filter((p) => p && isNum(p.x) && isNum(p.y))
        .slice(0, 9)
        .map((p) => clampSquareCenter(p, size, width, height))
    : [];
  settings.squares = squares.length > 0 ? squares : defaults.squares;
  return settings;
}

export interface TestSquareGeometry {
  /** Corners, clockwise from top left. */
  outline: Point[];
  crosshairs: Line[];
  diagonals: Line[];
  /** Short ticks along the crosshairs, every 1 cm or 1/2 in. */
  ticks: Line[];
  size: number;
  diagonalLength: number;
}

export function testSquareGeometry(
  center: Point,
  size: number,
  unit: string,
): TestSquareGeometry {
  const h = size / 2;
  const { x, y } = center;
  const tl = { x: x - h, y: y - h };
  const tr = { x: x + h, y: y - h };
  const br = { x: x + h, y: y + h };
  const bl = { x: x - h, y: y + h };
  const step = unit === CM ? 1 : 0.5;
  const tickHalf = unit === CM ? 0.2 : 0.08;
  const ticks: Line[] = [];
  // Ticks measured from the square's left/top edge so that they line up with a
  // ruler laid along the edge.
  const n = Math.floor(size / step + 1e-9);
  for (let i = 1; i <= n; i++) {
    const d = i * step;
    if (d >= size - 1e-9) break;
    const px = x - h + d;
    const py = y - h + d;
    ticks.push([
      { x: px, y: y - tickHalf },
      { x: px, y: y + tickHalf },
    ]);
    ticks.push([
      { x: x - tickHalf, y: py },
      { x: x + tickHalf, y: py },
    ]);
  }
  return {
    outline: [tl, tr, br, bl],
    crosshairs: [
      [
        { x: x - h, y },
        { x: x + h, y },
      ],
      [
        { x, y: y - h },
        { x, y: y + h },
      ],
    ],
    diagonals: [
      [tl, br],
      [tr, bl],
    ],
    ticks,
    size,
    diagonalLength: size * Math.SQRT2,
  };
}

export interface RulerTick {
  /** Distance from the start of the ruler. */
  position: number;
  /** 0 = finest (1/8 in), 1, 2, 3 = whole unit. Millimetres are level 1. */
  level: number;
  /** Whole-unit number for labelled ticks. */
  label: number | null;
}

/**
 * Ticks for a ruler of the given length starting at 0: millimetres with
 * half-centimetre and centimetre marks, or eighths of an inch with quarter,
 * half and whole-inch marks. Positions are computed from integer counts so
 * they never accumulate floating point error.
 */
export function rulerTicks(length: number, unit: string): RulerTick[] {
  const ticks: RulerTick[] = [];
  if (!(length > 0)) return ticks;
  const perUnit = unit === CM ? 10 : 8;
  const count = Math.floor(length * perUnit + 1e-6);
  for (let i = 0; i <= count; i++) {
    let level: number;
    if (i % perUnit === 0) {
      level = 3;
    } else if (unit === CM) {
      level = i % 5 === 0 ? 2 : 1;
    } else if (i % 4 === 0) {
      level = 2;
    } else if (i % 2 === 0) {
      level = 1;
    } else {
      level = 0;
    }
    ticks.push({
      position: i / perUnit,
      level,
      label: level === 3 ? i / perUnit : null,
    });
  }
  return ticks;
}

/** Tick length by level, in calibration units. */
export function tickLength(level: number, unit: string): number {
  const cm = [0.15, 0.25, 0.45, 0.7];
  const inch = [0.08, 0.12, 0.18, 0.3];
  return (unit === CM ? cm : inch)[Math.max(0, Math.min(3, level))];
}

export interface RulerGeometry {
  baseline: Line;
  ticks: { line: Line; level: number; label: number | null; labelAt: Point }[];
}

/**
 * A ruler along the full width (horizontal) or height (vertical) of the
 * calibrated area. Ticks point into the larger part of the area so they stay
 * visible at the edges.
 */
export function rulerGeometry(
  orientation: "horizontal" | "vertical",
  offset: number,
  width: number,
  height: number,
  unit: string,
): RulerGeometry {
  const horizontal = orientation === "horizontal";
  const length = horizontal ? width : height;
  const across = horizontal ? height : width;
  const dir = offset > across / 2 ? -1 : 1;
  const at = (along: number, off: number): Point =>
    horizontal ? { x: along, y: off } : { x: off, y: along };
  const labelGap = unit === CM ? 0.25 : 0.1;
  return {
    baseline: [at(0, offset), at(length, offset)],
    ticks: rulerTicks(length, unit).map((t) => {
      const len = tickLength(t.level, unit);
      return {
        line: [at(t.position, offset), at(t.position, offset + dir * len)],
        level: t.level,
        label: t.label,
        labelAt: at(t.position, offset + dir * (len + labelGap)),
      };
    }),
  };
}

/** Grid lines at multiples of the spacing from the calibration origin. */
export function checkGridLines(
  width: number,
  height: number,
  spacing: number,
  maxLines = 1000,
): Line[] {
  const lines: Line[] = [];
  if (!(spacing > 0)) return lines;
  const nx = Math.floor(width / spacing + 1e-9);
  const ny = Math.floor(height / spacing + 1e-9);
  if (nx + ny + 2 > maxLines) return lines;
  for (let i = 0; i <= nx; i++) {
    const x = i * spacing;
    lines.push([
      { x, y: 0 },
      { x, y: height },
    ]);
  }
  for (let j = 0; j <= ny; j++) {
    const y = j * spacing;
    lines.push([
      { x: 0, y },
      { x: width, y },
    ]);
  }
  return lines;
}

export type KitTarget =
  | { kind: "square"; index: number }
  | { kind: "horizontalRuler" }
  | { kind: "verticalRuler" };

/**
 * Finds the kit element under a point (in calibration units). Squares are
 * checked first, topmost (last drawn) first.
 */
export function hitTestKit(
  settings: TestKitSettings,
  p: Point,
  width: number,
  height: number,
  tolerance: number,
): KitTarget | null {
  const size = getSquareSize(settings);
  const h = size / 2 + tolerance;
  for (let i = settings.squares.length - 1; i >= 0; i--) {
    const c = settings.squares[i];
    if (Math.abs(p.x - c.x) <= h && Math.abs(p.y - c.y) <= h) {
      return { kind: "square", index: i };
    }
  }
  if (settings.rulers) {
    const depth = tickLength(3, settings.unit) + tolerance;
    const inX = p.x >= -tolerance && p.x <= width + tolerance;
    const inY = p.y >= -tolerance && p.y <= height + tolerance;
    if (inX && Math.abs(p.y - settings.rulerY) <= depth) {
      return { kind: "horizontalRuler" };
    }
    if (inY && Math.abs(p.x - settings.rulerX) <= depth) {
      return { kind: "verticalRuler" };
    }
  }
  return null;
}

/**
 * Moves a kit element by a delta from its position at the start of the drag,
 * snapping to 5 mm or 1/4 in and keeping it inside the calibrated area.
 */
export function dragKit(
  start: TestKitSettings,
  target: KitTarget,
  delta: Point,
  width: number,
  height: number,
): TestKitSettings {
  const step = snapStep(start.unit);
  switch (target.kind) {
    case "square": {
      const c = start.squares[target.index];
      if (!c) return start;
      const size = getSquareSize(start);
      const moved = clampSquareCenter(
        { x: snap(c.x + delta.x, step), y: snap(c.y + delta.y, step) },
        size,
        width,
        height,
      );
      const squares = start.squares.slice();
      squares[target.index] = moved;
      return { ...start, squares };
    }
    case "horizontalRuler":
      return {
        ...start,
        rulerY: clamp(snap(start.rulerY + delta.y, step), 0, height),
      };
    case "verticalRuler":
      return {
        ...start,
        rulerX: clamp(snap(start.rulerX + delta.x, step), 0, width),
      };
  }
}
