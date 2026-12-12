/**
 * Cosplay / foam helpers (NICHE-03): bevel annotations along edges and
 * mirrored left/right copies of armour pieces. Pure.
 */
import { bounds } from "../pieces/geometry";
import type { Piece, Pt } from "../pieces/model";
import { newCutRequirement, newId } from "../pieces/model";
import { nextPieceNumber } from "../pieces/create";
import type { PieceNiche } from "./model";

export interface Bevel {
  /** Index of the outline edge (from outline[i] to outline[i+1]). */
  edge: number;
  /** Cut angle from vertical, degrees (0 = square cut). */
  deg: number;
  /** "out": the cut face leans away from the piece, "in": under it. */
  dir: "out" | "in";
}

export function bevelLabel(b: Pick<Bevel, "deg" | "dir">): string {
  const d = Math.round(b.deg * 10) / 10;
  return `${d}° ${b.dir === "out" ? "↗" : "↖"}`;
}

/** Horizontal setback of a bevelled cut through material of `thickness`. */
export function bevelSetback(thickness: number, deg: number): number {
  return thickness * Math.tan((deg * Math.PI) / 180);
}

export interface EdgePose {
  point: Pt;
  /** Rotation in degrees keeping the text upright (-90..90]. */
  angle: number;
  length: number;
}

/**
 * Where to put a text label along edge a→b: the midpoint nudged `offset` to
 * the inside of the polygon whose winding is given by `windingPositive`
 * (positive signed area, i.e. clockwise on screen). The angle never turns the
 * text upside down.
 */
export function edgeLabelPose(
  a: Pt,
  b: Pt,
  offset: number,
  windingPositive: boolean,
): EdgePose {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  const nx = length === 0 ? 0 : -dy / length;
  const ny = length === 0 ? 0 : dx / length;
  const s = windingPositive ? 1 : -1;
  let angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  if (angle > 90) angle -= 180;
  if (angle <= -90) angle += 180;
  return {
    point: {
      x: (a.x + b.x) / 2 + nx * s * offset,
      y: (a.y + b.y) / 2 + ny * s * offset,
    },
    angle,
    length,
  };
}

export function setBevel(bevels: Bevel[], b: Bevel): Bevel[] {
  const rest = bevels.filter((x) => x.edge !== b.edge);
  return b.deg === 0 ? rest : [...rest, b].sort((x, y) => x.edge - y.edge);
}

export function setAllBevels(
  edgeCount: number,
  deg: number,
  dir: "out" | "in",
): Bevel[] {
  if (deg === 0) return [];
  return Array.from({ length: edgeCount }, (_, edge) => ({ edge, deg, dir }));
}

/** Remove a trailing " L"/" R" side tag. */
export function baseName(name: string): string {
  return name.replace(/\s+[LR]$/, "").trim();
}

export function sideName(name: string, side: "L" | "R"): string {
  const base = baseName(name);
  return base ? `${base} ${side}` : side;
}

/**
 * Mirrored left/right pair of a piece. The original becomes "L" (unless it is
 * already tagged "R"), the copy is its mirror image tagged with the other
 * side, offset sideways by the piece width plus `gap` (pt). Both are single
 * copies; the copy gets a new number at the end of `pieces`.
 */
export function mirroredPair(
  piece: Piece,
  pieces: Piece[],
  gap: number,
  now = Date.now(),
): { original: Piece; copy: Piece } {
  const side: "L" | "R" = piece.niche?.side === "R" ? "R" : "L";
  const other: "L" | "R" = side === "L" ? "R" : "L";
  const pairId = piece.niche?.pairId ?? newId();
  const b = bounds(piece.outline);
  const niche: PieceNiche = { ...piece.niche, pairId };
  const original: Piece = {
    ...piece,
    name: sideName(piece.name, side),
    niche: { ...niche, side },
  };
  const copy: Piece = {
    ...piece,
    id: newId(),
    number: nextPieceNumber(pieces),
    name: sideName(piece.name, other),
    cuts: piece.cuts.map((c) =>
      newCutRequirement({ ...c, id: undefined, cutAt: [] }),
    ),
    placement: {
      ...piece.placement,
      mirrored: !piece.placement.mirrored,
      x: piece.placement.x + b.width + gap,
    },
    niche: { ...niche, side: other },
    createdAt: now,
  };
  return { original, copy };
}
