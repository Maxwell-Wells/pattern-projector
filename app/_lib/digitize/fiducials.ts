import { Point } from "@/_lib/point";
import { Correspondence } from "./calibration";
import {
  connectedComponents,
  darkMask,
  otsuThreshold,
  Component,
} from "./image-ops";
import { RgbaImage, downscale, toGray } from "./raster";

/**
 * The printable calibration sheet.
 *
 * Six fiducials: four corners and the midpoints of the two long edges. Each is
 * a black square holding a white square holding a black dot (side ratios
 * 1 : 0.6 : 0.3). The top-left corner one is larger, which fixes the sheet's
 * orientation, so the sheet can lie in any rotation under the camera. Six
 * points rather than four allow a leave-one-out accuracy estimate.
 *
 * Sheet coordinates: millimetres, origin at the sheet's top-left, x right,
 * y down. The fiducial centre is the reference point.
 */
export interface SheetSpec {
  widthMm: number;
  heightMm: number;
  /** Distance of fiducial centres from the sheet edge. */
  insetMm: number;
  markMm: number;
  /** Side of the larger, orientation-giving marker. */
  bigMarkMm: number;
}

export interface SheetMarker {
  id: "TL" | "TR" | "RM" | "BR" | "BL" | "LM";
  centre: Point;
  sizeMm: number;
}

export const SHEET_PAPERS: Record<string, { widthMm: number; heightMm: number }> =
  {
    A4: { widthMm: 210, heightMm: 297 },
    Letter: { widthMm: 215.9, heightMm: 279.4 },
    A3: { widthMm: 297, heightMm: 420 },
    Tabloid: { widthMm: 279.4, heightMm: 431.8 },
  };

export function sheetSpec(paper: keyof typeof SHEET_PAPERS): SheetSpec {
  const { widthMm, heightMm } = SHEET_PAPERS[paper];
  const small = Math.min(widthMm, heightMm);
  const markMm = Math.round(small * 0.07);
  return {
    widthMm,
    heightMm,
    insetMm: Math.round(small * 0.09),
    markMm,
    bigMarkMm: Math.round(markMm * 1.6),
  };
}

/** Markers in clockwise order starting from the large one. */
export function sheetMarkers(spec: SheetSpec): SheetMarker[] {
  const { widthMm: w, heightMm: h, insetMm: i, markMm: m, bigMarkMm: b } = spec;
  return [
    { id: "TL", centre: { x: i, y: i }, sizeMm: b },
    { id: "TR", centre: { x: w - i, y: i }, sizeMm: m },
    { id: "RM", centre: { x: w - i, y: h / 2 }, sizeMm: m },
    { id: "BR", centre: { x: w - i, y: h - i }, sizeMm: m },
    { id: "BL", centre: { x: i, y: h - i }, sizeMm: m },
    { id: "LM", centre: { x: i, y: h / 2 }, sizeMm: m },
  ];
}

export interface DetectedMarker {
  centre: Point;
  /** sqrt(area) of the marker in photo pixels, a size measure. */
  size: number;
}

const DOT_RATIO = 0.09 / 0.64; // dot area / (outer ring area)

/**
 * Finds marker candidates: a dark ring blob with a small dark blob at its
 * centroid, whose area is the expected fraction of the ring's. Rotation- and
 * perspective-tolerant because it uses only areas and centroids.
 */
export function findMarkerCandidates(image: RgbaImage): DetectedMarker[] {
  const { image: small, scale } = downscale(image, 1600);
  const gray = toGray(small);
  const mask = darkMask(gray, otsuThreshold(gray));
  const { components } = connectedComponents(mask, false);
  const minSide = 5;
  const rings: Component[] = components.filter((c) => {
    const w = c.maxX - c.minX + 1;
    const h = c.maxY - c.minY + 1;
    if (w < minSide || h < minSide) return false;
    const aspect = w / h;
    if (aspect < 0.55 || aspect > 1.8) return false;
    const fill = c.area / (w * h);
    return fill > 0.3 && fill < 0.95;
  });
  const found: DetectedMarker[] = [];
  for (const ring of rings) {
    const side = Math.sqrt(ring.area);
    const dot = components.find((d) => {
      if (d === ring) return false;
      const ratio = d.area / ring.area;
      if (ratio < DOT_RATIO * 0.5 || ratio > DOT_RATIO * 2) return false;
      return Math.hypot(d.cx - ring.cx, d.cy - ring.cy) < 0.12 * side;
    });
    if (!dot) continue;
    const total = ring.area + dot.area;
    found.push({
      centre: {
        x: (ring.cx * ring.area + dot.cx * dot.area) / total / scale,
        y: (ring.cy * ring.area + dot.cy * dot.area) / total / scale,
      },
      size: side / scale,
    });
  }
  return found;
}

/**
 * Picks the six sheet markers out of the candidates and matches them to the
 * sheet's known positions. Returns null unless the photo shows a clear set of
 * markers (one large, five normal); the user then marks the points by hand.
 */
export function matchSheet(
  candidates: DetectedMarker[],
  spec: SheetSpec,
  offsetMm: Point = { x: 0, y: 0 },
): Correspondence[] | null {
  if (candidates.length < 6) return null;
  const sorted = [...candidates].sort((a, b) => b.size - a.size);
  // The large marker must stand out clearly from the rest.
  const wanted = spec.bigMarkMm / spec.markMm;
  const sixth = sorted.slice(1, 6);
  const typical = sixth.reduce((s, c) => s + c.size, 0) / 5;
  const ratio = sorted[0].size / typical;
  if (ratio < 1 + (wanted - 1) * 0.5) return null;
  // Next five must be similar to each other (reject a stray big blob).
  if (sixth.some((c) => c.size < typical * 0.6 || c.size > typical * 1.6)) {
    return null;
  }
  const six = [sorted[0], ...sixth];
  const cx = six.reduce((s, c) => s + c.centre.x, 0) / 6;
  const cy = six.reduce((s, c) => s + c.centre.y, 0) / 6;
  const big = six[0];
  const angleOf = (c: DetectedMarker) =>
    Math.atan2(c.centre.y - cy, c.centre.x - cx);
  const a0 = angleOf(big);
  const rest = six
    .slice(1)
    .map((c) => ({
      c,
      a: (((angleOf(c) - a0) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI),
    }))
    .sort((p, q) => p.a - q.a)
    .map((p) => p.c);
  const ordered = [big, ...rest]; // clockwise on screen: image y points down
  const markers = sheetMarkers(spec);
  return ordered.map((d, i) => ({
    image: d.centre,
    world: {
      x: markers[i].centre.x + offsetMm.x,
      y: markers[i].centre.y + offsetMm.y,
    },
  }));
}

export function detectSheet(
  image: RgbaImage,
  spec: SheetSpec,
  offsetMm: Point = { x: 0, y: 0 },
): Correspondence[] | null {
  return matchSheet(findMarkerCandidates(image), spec, offsetMm);
}
