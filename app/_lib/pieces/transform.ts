/**
 * Piece placement maths: piece → layout matrices, table-relative nudge,
 * rotate (with grain lock) and flip, and the focus-mode "bring to centre"
 * transform. Pure functions.
 *
 * Coordinate spaces (see docs/piece-model.md):
 *  - piece-local pt: the piece's outline coordinates (source frame).
 *  - pattern pt:     after the piece's placement.
 *  - layout px:      CSS px of the stitched layout = pattern pt · k · scale
 *                    (k = 96/72). This is the existing "pattern space" of
 *                    the line tool and the input of the whole-page transform.
 *  - table px:       the calibrated mat (96 px per inch), after the
 *                    whole-page transform (`localTransform`).
 */
import Matrix from "ml-matrix";
import {
  Affine,
  IDENTITY,
  apply,
  compose,
  determinant,
  invert,
  isMirrored,
  rotation,
  scaling,
  translation,
  normalizeDeg,
  centroid,
  area,
  poleOfInaccessibility,
} from "./geometry";
import { Nap, Piece, Placement, Pt, PtLine } from "./model";

/** CSS px per pt. */
export const PT_TO_PX = 96 / 72;

/** Whether the piece's size follows the pattern scale (raster pieces do). */
export function scalesWithPattern(piece: Piece): boolean {
  return piece.source.kind === "raster";
}

/** piece-local pt → pattern pt. */
export function pieceToPattern(
  piece: Pick<Piece, "placement" | "anchor">,
): Affine {
  const { x, y, rotation: r, mirrored } = piece.placement;
  return compose(
    translation(x, y),
    rotation(r),
    mirrored ? scaling(-1, 1) : IDENTITY,
    translation(-piece.anchor.x, -piece.anchor.y),
  );
}

/**
 * piece-local pt → layout px. Positions always follow the pattern scale;
 * the size of dimension-only pieces never does (they are true measurements).
 */
export function pieceMatrix(piece: Piece, patternScale: number): Affine {
  const s = patternScale > 0 ? patternScale : 1;
  const sizeScale = scalesWithPattern(piece) ? s : 1;
  const { x, y, rotation: r, mirrored } = piece.placement;
  return compose(
    scaling(PT_TO_PX),
    translation(x * s, y * s),
    rotation(r),
    scaling(sizeScale),
    mirrored ? scaling(-1, 1) : IDENTITY,
    translation(-piece.anchor.x, -piece.anchor.y),
  );
}

/** layout px → pattern pt (for positions). */
export function layoutToPattern(p: Pt, patternScale: number): Pt {
  const f = PT_TO_PX * (patternScale > 0 ? patternScale : 1);
  return { x: p.x / f, y: p.y / f };
}

export function patternToLayout(p: Pt, patternScale: number): Pt {
  const f = PT_TO_PX * (patternScale > 0 ? patternScale : 1);
  return { x: p.x * f, y: p.y * f };
}

/** ml-matrix 3×3 (affine) → Affine. */
export function affineFromMatrix(m: Matrix): Affine {
  return [
    m.get(0, 0),
    m.get(1, 0),
    m.get(0, 1),
    m.get(1, 1),
    m.get(0, 2),
    m.get(1, 2),
  ];
}

export function matrixFromAffine(a: Affine): Matrix {
  return new Matrix([
    [a[0], a[2], a[4]],
    [a[1], a[3], a[5]],
    [0, 0, 1],
  ]);
}

/** Linear part only. */
function linear(m: Affine): Affine {
  return [m[0], m[1], m[2], m[3], 0, 0];
}

/** Split a rotation(+mirror) linear map into placement rotation/mirrored. */
export function decomposeLinear(l: Affine): {
  rotation: number;
  mirrored: boolean;
} {
  const mirrored = determinant(l) < 0;
  // l = R(θ)·M  →  R(θ) = l·M (M is its own inverse)
  const r = mirrored ? compose(l, scaling(-1, 1)) : l;
  return {
    rotation: normalizeDeg((Math.atan2(r[1], r[0]) * 180) / Math.PI),
    mirrored,
  };
}

/**
 * Apply a table-space linear operation (rotation or flip, about the piece's
 * anchor) to a placement, given the whole-page transform `global`
 * (layout px → table px).
 */
export function applyTableLinear(
  placement: Placement,
  op: Affine,
  global: Affine,
): Placement {
  const g = linear(global);
  const current = compose(
    rotation(placement.rotation),
    placement.mirrored ? scaling(-1, 1) : IDENTITY,
  );
  const next = compose(invert(g), op, g, current);
  const { rotation: r, mirrored } = decomposeLinear(next);
  return { ...placement, rotation: roundAngle(r), mirrored };
}

function roundAngle(a: number): number {
  const r = Math.round(a * 1e6) / 1e6;
  return normalizeDeg(r);
}

/** Nudge by a table-space vector (table px). */
export function nudgePlacement(
  placement: Placement,
  tableDelta: Pt,
  global: Affine,
  patternScale: number,
): Placement {
  const d = apply(invert(linear(global)), tableDelta);
  const p = layoutToPattern(d, patternScale);
  return { ...placement, x: placement.x + p.x, y: placement.y + p.y };
}

export type RotateResult =
  | { ok: true; placement: Placement }
  | { ok: false; reason: "nap" };

/**
 * Rotate a piece clockwise on the table by `deg`. With grain lock the only
 * allowed rotation is 180° (grain stays parallel), and not even that for a
 * one-way nap.
 */
export function rotatePlacement(
  piece: Piece,
  deg: number,
  global: Affine,
  grainLock: boolean,
): RotateResult {
  let d = deg;
  if (grainLock) {
    if (piece.nap === Nap.OneWay) return { ok: false, reason: "nap" };
    d = 180;
  }
  return {
    ok: true,
    placement: applyTableLinear(piece.placement, rotation(d), global),
  };
}

/** Flip a piece on the table: "horizontal" mirrors left↔right. */
export function flipPlacement(
  placement: Placement,
  axis: "horizontal" | "vertical",
  global: Affine,
): Placement {
  const op = axis === "horizontal" ? scaling(-1, 1) : scaling(1, -1);
  return applyTableLinear(placement, op, global);
}

/** Total transform piece-local pt → table px. */
export function pieceToTable(
  piece: Piece,
  global: Affine,
  patternScale: number,
): Affine {
  return compose(global, pieceMatrix(piece, patternScale));
}

/** Direction of the grainline on the table, degrees in [0, 360). */
export function grainAngleOnTable(
  piece: Piece,
  global: Affine,
  patternScale: number,
): number | null {
  if (!piece.grainline) return null;
  const m = pieceToTable(piece, global, patternScale);
  const a = apply(m, piece.grainline[0]);
  const b = apply(m, piece.grainline[1]);
  if (a.x === b.x && a.y === b.y) return null;
  return normalizeDeg((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI);
}

/**
 * Deviation of the grainline from the table's grain axis, in degrees, signed,
 * in (−90, 90] for two-way pieces (either direction is fine) and (−180, 180]
 * for one-way nap (the arrow must point along +axis).
 */
export function grainDeviation(
  piece: Piece,
  global: Affine,
  patternScale: number,
  axisDeg = 0,
): number | null {
  const a = grainAngleOnTable(piece, global, patternScale);
  if (a === null) return null;
  let d = normalizeDeg(a - axisDeg);
  if (d > 180) d -= 360;
  if (piece.nap !== Nap.OneWay) {
    if (d > 90) d -= 180;
    if (d <= -90) d += 180;
  }
  return d;
}

/** Rotate the piece (about its anchor) so its grain lies on the table axis. */
export function alignGrainPlacement(
  piece: Piece,
  global: Affine,
  patternScale: number,
  axisDeg = 0,
): Placement | null {
  const d = grainDeviation(piece, global, patternScale, axisDeg);
  if (d === null) return null;
  return applyTableLinear(piece.placement, rotation(-d), global);
}

/** Good point for labels and centring: the pole of inaccessibility. */
export function pieceLabelPoint(piece: Piece): Pt {
  if (piece.outline.length < 3) return piece.anchor;
  const precision = Math.max(1, Math.sqrt(area(piece.outline)) / 100);
  return poleOfInaccessibility(piece.outline, piece.holes ?? [], precision)
    .point;
}

/**
 * Focus mode: a new whole-page transform (layout px → table px) that brings
 * the piece to `center` (table px) with its grainline along the table axis.
 * Mirrors the line tool's "align to centre" (geometry.align), but centres
 * the piece rather than the line's start. Without a grainline it only centres.
 */
export function focusTransform(
  piece: Piece,
  global: Affine,
  patternScale: number,
  center: Pt,
  axisDeg = 0,
): Affine {
  const m = pieceToTable(piece, global, patternScale);
  const c = apply(
    m,
    piece.outline.length >= 3 ? centroid(piece.outline) : piece.anchor,
  );
  const dev = grainDeviation(piece, global, patternScale, axisDeg);
  const rot = dev === null ? 0 : -dev;
  const align = compose(
    translation(center.x, center.y),
    rotation(rot),
    translation(-c.x, -c.y),
  );
  return compose(align, global);
}

export { isMirrored };

/** Convert a line in layout px (e.g. a line-tool line) to piece-local pt. */
export function layoutLineToPiece(
  line: [Pt, Pt],
  piece: Piece,
  patternScale: number,
): PtLine {
  const inv = invert(pieceMatrix(piece, patternScale));
  return [apply(inv, line[0]), apply(inv, line[1])];
}
