/**
 * Plaid and stripe matching (LAY-05): the fabric repeat as a grid on the
 * canvas and the phase of match points within it. Pure functions; pt.
 *
 * The vertical repeat (repeatV) runs along the length (x); the horizontal
 * repeat (repeatH) runs across the width (y). A half-drop repeat shifts every
 * other column (across the width) by half a vertical repeat. With
 * "follow print" (FAB-04) the grid is rotated by the skew angle.
 */
import { apply } from "@/_lib/pieces/geometry";
import { Pt } from "@/_lib/pieces/model";
import { FabricProfile, MatchPoint } from "./model";

export function hasRepeat(fabric: FabricProfile): boolean {
  return fabric.repeatV > 0 || fabric.repeatH > 0;
}

/** Point in the print's frame (undo skew). */
function toPrint(p: Pt, fabric: FabricProfile): Pt {
  if (!fabric.skewDeg) return p;
  const r = (-fabric.skewDeg * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return { x: p.x * c - p.y * s, y: p.x * s + p.y * c };
}

function mod(a: number, m: number): number {
  const r = a % m;
  return r < 0 ? r + m : r;
}

/** Signed smallest difference a − b on a circle of size m, in (−m/2, m/2]. */
export function wrapDelta(a: number, b: number, m: number): number {
  let d = mod(a - b, m);
  if (d > m / 2) d -= m;
  return d;
}

/** Phase of a canvas point in the repeat: x in [0, repeatV), y in [0, repeatH). */
export function repeatPhase(
  p: Pt,
  fabric: FabricProfile,
): { x: number | null; y: number | null } {
  const q = toPrint(p, fabric);
  let px: number | null = null;
  let py: number | null = null;
  if (fabric.repeatV > 0) {
    let x = q.x;
    if (fabric.repeatType === "halfDrop" && fabric.repeatH > 0) {
      const col = Math.floor(q.y / fabric.repeatH);
      if (mod(col, 2) === 1) x -= fabric.repeatV / 2;
    }
    px = mod(x, fabric.repeatV);
  }
  if (fabric.repeatH > 0) py = mod(q.y, fabric.repeatH);
  return { x: px, y: py };
}

/** Grid lines of the repeat within [0, length] × [0, width], for drawing. */
export function repeatGridLines(
  fabric: FabricProfile,
  length: number,
  width: number,
  maxLines = 400,
): { a: Pt; b: Pt; major: boolean }[] {
  const lines: { a: Pt; b: Pt; major: boolean }[] = [];
  const rot = (p: Pt) => {
    if (!fabric.skewDeg) return p;
    const r = (fabric.skewDeg * Math.PI) / 180;
    const c = Math.cos(r);
    const s = Math.sin(r);
    return { x: p.x * c - p.y * s, y: p.x * s + p.y * c };
  };
  const { repeatV: rv, repeatH: rh } = fabric;
  // Extend so skewed lines still cover the canvas.
  const pad =
    Math.abs(Math.tan((fabric.skewDeg * Math.PI) / 180)) *
    Math.max(length, width);
  if (rv > 0) {
    const cols =
      fabric.repeatType === "halfDrop" && rh > 0
        ? Math.ceil(width / rh) + 1
        : 1;
    for (let c = 0; c < cols && lines.length < maxLines; c++) {
      const y0 = cols === 1 ? -pad : c * rh;
      const y1 = cols === 1 ? width + pad : (c + 1) * rh;
      const shift = cols > 1 && c % 2 === 1 ? rv / 2 : 0;
      for (
        let x = -Math.ceil(pad / rv) * rv + shift;
        x <= length + pad;
        x += rv
      ) {
        if (lines.length >= maxLines) break;
        lines.push({
          a: rot({ x, y: y0 }),
          b: rot({ x, y: Math.min(y1, width + pad) }),
          major: true,
        });
      }
    }
  }
  if (rh > 0) {
    for (let y = -Math.ceil(pad / rh) * rh; y <= width + pad; y += rh) {
      if (lines.length >= maxLines) break;
      lines.push({
        a: rot({ x: -pad, y }),
        b: rot({ x: length + pad, y }),
        major: true,
      });
    }
  }
  return lines;
}

export interface MatchPointRef {
  instanceId: string;
  point: MatchPoint;
  /** Canvas position. */
  at: Pt;
}

export interface MatchError {
  instanceId: string;
  label: string;
  /** Phase error along the length / across the width, pt (null = not matched on that axis). */
  dx: number | null;
  dy: number | null;
}

/** Canvas positions of match points for an instance (first matrix only). */
export function matchPointsOnCanvas(
  instanceId: string,
  points: MatchPoint[],
  matrix: import("@/_lib/pieces/geometry").Affine,
): MatchPointRef[] {
  return points.map((point) => ({
    instanceId,
    point,
    at: apply(matrix, point),
  }));
}

/**
 * Reference phase per label: the phase of the first point with that label
 * (in the given order), or 0 (on a grid line) when none is placed yet.
 */
export function referencePhases(
  refs: MatchPointRef[],
  fabric: FabricProfile,
): Map<string, { x: number; y: number }> {
  const map = new Map<string, { x: number; y: number }>();
  for (const r of refs) {
    const key = r.point.label.trim().toLowerCase();
    if (map.has(key)) continue;
    const ph = repeatPhase(r.at, fabric);
    map.set(key, { x: ph.x ?? 0, y: ph.y ?? 0 });
  }
  return map;
}

/** Phase errors of all match points against their label's reference. */
export function matchErrors(
  refs: MatchPointRef[],
  fabric: FabricProfile,
): MatchError[] {
  if (!hasRepeat(fabric)) return [];
  const ref = referencePhases(refs, fabric);
  return refs.map((r) => {
    const key = r.point.label.trim().toLowerCase();
    const target = ref.get(key) ?? { x: 0, y: 0 };
    const ph = repeatPhase(r.at, fabric);
    const useX = r.point.axis !== "width" && ph.x !== null;
    const useY = r.point.axis !== "length" && ph.y !== null;
    return {
      instanceId: r.instanceId,
      label: r.point.label,
      dx: useX ? wrapDelta(target.x, ph.x as number, fabric.repeatV) : null,
      dy: useY ? wrapDelta(target.y, ph.y as number, fabric.repeatH) : null,
    };
  });
}

/**
 * Translation that brings an instance's first match point to the target
 * phase of its label (smallest move). `others` are the already-placed
 * points that define the targets.
 */
export function matchSnapDelta(
  own: MatchPointRef[],
  others: MatchPointRef[],
  fabric: FabricProfile,
): Pt {
  if (!hasRepeat(fabric) || own.length === 0) return { x: 0, y: 0 };
  const ref = referencePhases(others, fabric);
  const first = own[0];
  const key = first.point.label.trim().toLowerCase();
  const target = ref.get(key) ?? { x: 0, y: 0 };
  const ph = repeatPhase(first.at, fabric);
  let dx = 0;
  let dy = 0;
  if (first.point.axis !== "width" && ph.x !== null) {
    dx = wrapDelta(target.x, ph.x, fabric.repeatV);
  }
  if (first.point.axis !== "length" && ph.y !== null) {
    dy = wrapDelta(target.y, ph.y, fabric.repeatH);
  }
  if (!fabric.skewDeg) return { x: dx, y: dy };
  // Phase deltas are in the print frame; rotate back to the canvas.
  const r = (fabric.skewDeg * Math.PI) / 180;
  return {
    x: dx * Math.cos(r) - dy * Math.sin(r),
    y: dx * Math.sin(r) + dy * Math.cos(r),
  };
}
