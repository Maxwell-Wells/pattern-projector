import { Point } from "@/_lib/point";
import { CM, getPtDensity } from "@/_lib/unit";

/**
 * Seated / limited-reach mode (ACC-03).
 *
 * The reach zone is a band along one edge of the calibration grid (the table
 * edge the user works from). "Centre" actions put things in the middle of
 * that band instead of the middle of the table.
 *
 * Edges are named in calibration-grid space: "bottom" is the edge between the
 * grid's bottom-left and bottom-right calibration corners.
 */
export type ReachEdge = "bottom" | "top" | "left" | "right";

export const REACH_EDGES: ReachEdge[] = ["bottom", "top", "left", "right"];

export interface ReachZoneSettings {
  enabled: boolean;
  edge: ReachEdge;
  /** Depth of the reachable band measured from the near edge, in cm. */
  depthCm: number;
  /** Draw a faint outline of the zone on the projection. */
  showGuide: boolean;
}

export const MIN_REACH_DEPTH_CM = 5;
export const MAX_REACH_DEPTH_CM = 500;

export function getDefaultReachZoneSettings(): ReachZoneSettings {
  return { enabled: false, edge: "bottom", depthCm: 60, showGuide: true };
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * The reachable band inside a grid of the given size. All values share one
 * unit (grid units or CSS px). The depth is clamped to [0, grid size], so a
 * zone deeper than the table is the whole table.
 */
export function getReachZoneRect(
  gridWidth: number,
  gridHeight: number,
  edge: ReachEdge,
  depth: number,
): Rect {
  const w = Math.max(0, gridWidth);
  const h = Math.max(0, gridHeight);
  const d = Math.max(0, depth);
  switch (edge) {
    case "top": {
      const dh = Math.min(d, h);
      return { x: 0, y: 0, width: w, height: dh };
    }
    case "left": {
      const dw = Math.min(d, w);
      return { x: 0, y: 0, width: dw, height: h };
    }
    case "right": {
      const dw = Math.min(d, w);
      return { x: w - dw, y: 0, width: dw, height: h };
    }
    case "bottom":
    default: {
      const dh = Math.min(d, h);
      return { x: 0, y: h - dh, width: w, height: dh };
    }
  }
}

export function rectCenter(r: Rect): Point {
  return { x: r.x + r.width * 0.5, y: r.y + r.height * 0.5 };
}

/** Converts a depth in cm to the calibration unit (inches or cm). */
export function cmToUnit(cm: number, unitOfMeasure: string): number {
  return unitOfMeasure === CM ? cm : cm / 2.54;
}

/** Converts a value in the calibration unit (inches or cm) to cm. */
export function unitToCm(value: number, unitOfMeasure: string): number {
  return unitOfMeasure === CM ? value : value * 2.54;
}

/** The reach zone in calibration-grid units (inches or cm), or null if off. */
export function getReachZoneGridRect(
  width: number,
  height: number,
  unitOfMeasure: string,
  reach: ReachZoneSettings,
): Rect | null {
  if (!reach.enabled) {
    return null;
  }
  return getReachZoneRect(
    width,
    height,
    reach.edge,
    cmToUnit(reach.depthCm, unitOfMeasure),
  );
}

/**
 * The point that "centre" actions (recentre, align line to centre,
 * previous/next line) use, in pattern-space CSS px. This is the centre of
 * the calibration grid, or the centre of the reach zone when it is enabled.
 */
export function getWorkingCenter(
  width: number,
  height: number,
  unitOfMeasure: string,
  reach: ReachZoneSettings,
): Point {
  const density = getPtDensity(unitOfMeasure);
  const zone = getReachZoneGridRect(width, height, unitOfMeasure, reach);
  const c = zone ? rectCenter(zone) : { x: width * 0.5, y: height * 0.5 };
  return { x: c.x * density, y: c.y * density };
}

/** Validates reach settings loaded from storage, filling in defaults. */
export function parseReachZoneSettings(value: unknown): ReachZoneSettings {
  const d = getDefaultReachZoneSettings();
  if (typeof value !== "object" || value === null) {
    return d;
  }
  const v = value as Partial<Record<keyof ReachZoneSettings, unknown>>;
  const depth = Number(v.depthCm);
  return {
    enabled: typeof v.enabled === "boolean" ? v.enabled : d.enabled,
    edge: REACH_EDGES.includes(v.edge as ReachEdge)
      ? (v.edge as ReachEdge)
      : d.edge,
    depthCm:
      Number.isFinite(depth) && depth > 0
        ? Math.min(MAX_REACH_DEPTH_CM, Math.max(MIN_REACH_DEPTH_CM, depth))
        : d.depthCm,
    showGuide: typeof v.showGuide === "boolean" ? v.showGuide : d.showGuide,
  };
}
