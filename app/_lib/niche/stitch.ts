/**
 * Hand-stitching helpers (leather): the stitch line (an inset of the piece
 * edge) and stitching holes at a fixed pitch along it. Pure; any consistent
 * unit (the caller passes table px or pt).
 */
import { dist } from "../pieces/geometry";
import type { Pt } from "../pieces/model";
import { insetPolygon } from "./polygon";

export function polylineLength(pts: Pt[], closed = false): number {
  let len = 0;
  for (let i = 0; i + 1 < pts.length; i++) len += dist(pts[i], pts[i + 1]);
  if (closed && pts.length > 2) len += dist(pts[pts.length - 1], pts[0]);
  return len;
}

/** Points at exact arc-length spacing `pitch`, starting at the first point. */
export function pointsAlongPolyline(
  pts: Pt[],
  pitch: number,
  closed = false,
): Pt[] {
  if (pts.length < 2 || !(pitch > 0)) return pts.length ? [pts[0]] : [];
  const path = closed ? [...pts, pts[0]] : pts;
  const total = polylineLength(pts, closed);
  const out: Pt[] = [];
  let seg = 0;
  let segStart = 0;
  for (let s = 0; s <= total + 1e-9; s += pitch) {
    if (closed && total - s < pitch * 0.5 && s > 0) break;
    while (
      seg < path.length - 2 &&
      s > segStart + dist(path[seg], path[seg + 1]) + 1e-12
    ) {
      segStart += dist(path[seg], path[seg + 1]);
      seg++;
    }
    const a = path[seg];
    const b = path[seg + 1];
    const l = dist(a, b);
    const t = l === 0 ? 0 : Math.min(1, Math.max(0, (s - segStart) / l));
    out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  }
  return out;
}

export interface StitchHole {
  point: Pt;
  /** Index of the polygon edge the hole belongs to. */
  edge: number;
  /** True for the hole at the start of an edge (a corner). */
  corner: boolean;
}

export interface StitchOptions {
  /** Distance between holes. */
  pitch: number;
  /**
   * "exact": every hole is exactly `pitch` from the previous along an edge and
   * the last gap is shorter; "even": the pitch is adjusted slightly on each
   * edge so that holes land on both corners (what a pricking iron user does by
   * eye). Default "even".
   */
  fit?: "even" | "exact";
}

/** Result of stitchHoles for a closed outline. */
export interface StitchLayout {
  /** The stitch line (closed polygon). */
  line: Pt[];
  holes: StitchHole[];
  /** Per-edge actual pitch (differs from the requested pitch when fit = "even"). */
  edgePitch: number[];
}

/**
 * Stitching holes along each edge of a closed outline, on a stitch line inset
 * by `inset`. Returns null if the inset collapses the outline.
 */
export function stitchHoles(
  outline: Pt[],
  inset: number,
  options: StitchOptions,
): StitchLayout | null {
  const line = inset > 0 ? insetPolygon(outline, inset) : outline;
  if (!line || line.length < 3 || !(options.pitch > 0)) return null;
  const fit = options.fit ?? "even";
  const holes: StitchHole[] = [];
  const edgePitch: number[] = [];
  for (let e = 0; e < line.length; e++) {
    const a = line[e];
    const b = line[(e + 1) % line.length];
    const len = dist(a, b);
    if (len === 0) {
      edgePitch.push(options.pitch);
      continue;
    }
    let n: number;
    let step: number;
    if (fit === "even") {
      n = Math.max(1, Math.round(len / options.pitch));
      step = len / n;
    } else {
      n = Math.max(1, Math.ceil(len / options.pitch - 1e-9));
      step = options.pitch;
    }
    edgePitch.push(step);
    // The end vertex belongs to the next edge, so only emit [0, n).
    for (let i = 0; i < n; i++) {
      const s = i * step;
      if (s >= len - 1e-9 && i > 0) break;
      const t = s / len;
      holes.push({
        point: { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t },
        edge: e,
        corner: i === 0,
      });
    }
  }
  return { line, holes, edgePitch };
}
