/**
 * On-fabric decorations of a piece, computed in layout px (DISP-05, DISP-06):
 * emphasised grainline with nap arrowheads, fold-line marks and the label
 * position. Pure; rendered by app/_components/pieces/pieces-layer.tsx.
 */
import {
  Affine,
  apply,
  applyAll,
  centroid,
  dist,
  extendAcross,
  poleOfInaccessibility,
  scaleOf,
} from "./geometry";
import { Nap, Piece, Pt, PtLine } from "./model";

export interface Arrow {
  tip: Pt;
  left: Pt;
  right: Pt;
}

export interface GrainDecoration {
  /** Extended grainline across the piece and beyond, layout px. */
  line: PtLine;
  /** The grainline as drawn on the pattern, layout px. */
  original: PtLine;
  arrows: Arrow[];
}

export interface FoldDecoration {
  line: PtLine;
  /** "Place on fold" bracket arrows pointing at the fold from inside. */
  brackets: { from: Pt; to: Pt; arrow: Arrow }[];
}

function unit(a: Pt, b: Pt): Pt {
  const d = dist(a, b) || 1;
  return { x: (b.x - a.x) / d, y: (b.y - a.y) / d };
}

export function arrowAt(
  tip: Pt,
  dir: Pt,
  length: number,
  halfWidth: number,
): Arrow {
  const back = { x: tip.x - dir.x * length, y: tip.y - dir.y * length };
  const n = { x: -dir.y, y: dir.x };
  return {
    tip,
    left: { x: back.x + n.x * halfWidth, y: back.y + n.y * halfWidth },
    right: { x: back.x - n.x * halfWidth, y: back.y - n.y * halfWidth },
  };
}

/**
 * Grainline extended across the whole piece and `beyondPx` past it. A one-way
 * nap gets one arrowhead (pointing from grainline[0] to [1]); otherwise both
 * ends get one.
 */
export function grainDecoration(
  piece: Piece,
  m: Affine,
  beyondPx: number,
  arrowPx: number,
): GrainDecoration | null {
  if (!piece.grainline) return null;
  const original = applyAll(m, piece.grainline) as PtLine;
  if (dist(original[0], original[1]) < 1e-6) return null;
  const outline = applyAll(m, piece.outline);
  const line = extendAcross(original, outline, beyondPx);
  const u = unit(line[0], line[1]);
  const arrows = [arrowAt(line[1], u, arrowPx, arrowPx * 0.45)];
  if (piece.nap !== Nap.OneWay) {
    arrows.push(
      arrowAt(line[0], { x: -u.x, y: -u.y }, arrowPx, arrowPx * 0.45),
    );
  }
  return { line, original, arrows };
}

/** Fold line with two "place on fold" brackets on the piece side. */
export function foldDecoration(
  piece: Piece,
  m: Affine,
  bracketPx: number,
): FoldDecoration | null {
  if (!piece.onFold || !piece.foldLine) return null;
  const line = applyAll(m, piece.foldLine) as PtLine;
  if (dist(line[0], line[1]) < 1e-6) return null;
  const c = apply(m, centroid(piece.outline));
  const u = unit(line[0], line[1]);
  let n = { x: -u.y, y: u.x };
  // Normal pointing into the piece.
  const mid = {
    x: (line[0].x + line[1].x) / 2,
    y: (line[0].y + line[1].y) / 2,
  };
  if ((c.x - mid.x) * n.x + (c.y - mid.y) * n.y < 0) n = { x: -n.x, y: -n.y };
  const brackets = [0.25, 0.75].map((t) => {
    const to = {
      x: line[0].x + (line[1].x - line[0].x) * t,
      y: line[0].y + (line[1].y - line[0].y) * t,
    };
    const from = { x: to.x + n.x * bracketPx, y: to.y + n.y * bracketPx };
    return {
      from,
      to,
      arrow: arrowAt(
        to,
        { x: -n.x, y: -n.y },
        bracketPx * 0.3,
        bracketPx * 0.15,
      ),
    };
  });
  return { line, brackets };
}

/** Label anchor (layout px) and the radius of free space around it. */
export function labelPlacement(
  piece: Piece,
  m: Affine,
): { point: Pt; radius: number } {
  if (piece.outline.length < 3)
    return { point: apply(m, piece.anchor), radius: 0 };
  const pole = poleOfInaccessibility(piece.outline, piece.holes ?? [], 1);
  return { point: apply(m, pole.point), radius: pole.distance * scaleOf(m) };
}

/**
 * Font size (layout px) for a label block of `lines`, at most `wanted`, small
 * enough that the block fits inside a circle of `radius`. Uses an average
 * glyph width of 0.6 em.
 */
export function fitFontSize(
  lines: string[],
  wanted: number,
  radius: number,
  min = 8,
): number {
  if (lines.length === 0 || radius <= 0)
    return Math.max(min, Math.min(wanted, 12));
  const longest = Math.max(...lines.map((l) => l.length), 1);
  const lineHeight = 1.2;
  // Block of w × h must fit in the circle: (w/2)² + (h/2)² ≤ r².
  const w = 0.6 * longest;
  const h = lineHeight * lines.length;
  const maxSize = (2 * radius * 0.92) / Math.hypot(w, h);
  return Math.max(min, Math.min(wanted, maxSize));
}
