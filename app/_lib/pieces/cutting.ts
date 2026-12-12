/**
 * Cutting list (PRJ-04), cut tracking (TRK-01) and cutting-order navigation
 * (DISP-07). Pure functions over the piece list.
 */
import {
  CutRequirement,
  MATERIALS,
  Material,
  MirrorRule,
  Piece,
  cutCount,
  materialKey,
  resizeCutAt,
} from "./model";

export interface CuttingListEntry {
  pieceId: string;
  cutId: string;
  number: string;
  name: string;
  size: string;
  quantity: number;
  mirrorRule: MirrorRule;
  onFold: boolean;
  cut: number;
  /** Dimension-only piece. */
  isShape: boolean;
  hasGrainline: boolean;
}

export interface MaterialGroup {
  key: string;
  material: Material;
  customMaterial?: string;
  entries: CuttingListEntry[];
  cut: number;
  total: number;
}

/** Group every cut requirement by material, in cutting order. */
export function buildCuttingList(pieces: Piece[]): MaterialGroup[] {
  const groups = new Map<string, MaterialGroup>();
  for (const piece of pieces) {
    for (const cut of piece.cuts) {
      const key = materialKey(cut);
      let g = groups.get(key);
      if (!g) {
        g = {
          key,
          material: cut.material,
          customMaterial:
            cut.material === Material.Custom ? cut.customMaterial : undefined,
          entries: [],
          cut: 0,
          total: 0,
        };
        groups.set(key, g);
      }
      const done = cutCount(cut);
      g.entries.push({
        pieceId: piece.id,
        cutId: cut.id,
        number: piece.number,
        name: piece.name,
        size: piece.size,
        quantity: cut.quantity,
        mirrorRule: cut.mirrorRule,
        onFold: piece.onFold,
        cut: done,
        isShape: piece.source.kind === "shape",
        hasGrainline: piece.grainline !== null,
      });
      g.cut += Math.min(done, cut.quantity);
      g.total += cut.quantity;
    }
  }
  return Array.from(groups.values()).sort((a, b) => {
    const ia = MATERIALS.indexOf(a.material);
    const ib = MATERIALS.indexOf(b.material);
    if (ia !== ib) return ia - ib;
    return (a.customMaterial ?? "").localeCompare(b.customMaterial ?? "");
  });
}

/** Overall progress, optionally for one material key. */
export function progress(
  pieces: Piece[],
  key: string | null = null,
): { cut: number; total: number } {
  let cut = 0;
  let total = 0;
  for (const p of pieces) {
    for (const c of p.cuts) {
      if (key !== null && materialKey(c) !== key) continue;
      cut += Math.min(cutCount(c), c.quantity);
      total += c.quantity;
    }
  }
  return { cut, total };
}

function cutsFor(piece: Piece, key: string | null): CutRequirement[] {
  return key === null
    ? piece.cuts
    : piece.cuts.filter((c) => materialKey(c) === key);
}

export function hasMaterial(piece: Piece, key: string | null): boolean {
  return cutsFor(piece, key).length > 0;
}

/** Pieces in cutting order that need cutting in `key` (all when null). */
export function piecesInOrder(pieces: Piece[], key: string | null): Piece[] {
  return pieces.filter((p) => hasMaterial(p, key));
}

/** Next/previous piece id in cutting order (wraps). */
export function stepPiece(
  pieces: Piece[],
  currentId: string | null,
  direction: 1 | -1,
  key: string | null = null,
): string | null {
  const list = piecesInOrder(pieces, key);
  if (list.length === 0) return null;
  const i = list.findIndex((p) => p.id === currentId);
  if (i < 0) return direction === 1 ? list[0].id : list[list.length - 1].id;
  return list[(i + direction + list.length) % list.length].id;
}

/** First piece (in order) with an uncut copy, after the current one. */
export function nextUncutPieceId(
  pieces: Piece[],
  currentId: string | null,
  key: string | null = null,
): string | null {
  const list = piecesInOrder(pieces, key);
  const start = Math.max(
    0,
    list.findIndex((p) => p.id === currentId),
  );
  for (let k = 1; k <= list.length; k++) {
    const p = list[(start + k) % list.length];
    if (nextUncutCopy(p, key)) return p.id;
  }
  return null;
}

export interface CopyRef {
  cutId: string;
  index: number;
}

export function nextUncutCopy(
  piece: Piece,
  key: string | null = null,
): CopyRef | null {
  for (const c of cutsFor(piece, key)) {
    const index = c.cutAt.findIndex((t) => t === null);
    if (index >= 0) return { cutId: c.id, index };
  }
  return null;
}

function mapCut(
  piece: Piece,
  cutId: string,
  f: (c: CutRequirement) => CutRequirement,
): Piece {
  return { ...piece, cuts: piece.cuts.map((c) => (c.id === cutId ? f(c) : c)) };
}

export function setCopyCut(
  piece: Piece,
  cutId: string,
  index: number,
  cut: boolean,
  now: number,
): Piece {
  return mapCut(piece, cutId, (c) => {
    if (index < 0 || index >= c.quantity) return c;
    const cutAt = c.cutAt.slice();
    cutAt[index] = cut ? cutAt[index] ?? now : null;
    return { ...c, cutAt };
  });
}

/** Mark the next uncut copy (in `key`, or any material) as cut. */
export function markNextCut(
  piece: Piece,
  key: string | null,
  now: number,
): Piece {
  const ref = nextUncutCopy(piece, key);
  return ref ? setCopyCut(piece, ref.cutId, ref.index, true, now) : piece;
}

/** Undo the most recently cut copy (in `key`, or any material). */
export function unmarkLastCut(piece: Piece, key: string | null): Piece {
  let best: { cutId: string; index: number; t: number } | null = null;
  for (const c of cutsFor(piece, key)) {
    c.cutAt.forEach((t, index) => {
      if (t !== null && (best === null || t >= best.t))
        best = { cutId: c.id, index, t };
    });
  }
  if (best === null) return piece;
  const b = best as { cutId: string; index: number };
  return setCopyCut(piece, b.cutId, b.index, false, 0);
}

export function setQuantity(
  piece: Piece,
  cutId: string,
  quantity: number,
): Piece {
  const q = Math.max(1, Math.min(99, Math.floor(quantity) || 1));
  return mapCut(piece, cutId, (c) => ({
    ...c,
    quantity: q,
    cutAt: resizeCutAt(c.cutAt, q),
  }));
}

/** Move a piece within the cutting order. */
export function movePiece(pieces: Piece[], id: string, delta: number): Piece[] {
  const i = pieces.findIndex((p) => p.id === id);
  if (i < 0) return pieces;
  const j = Math.max(0, Math.min(pieces.length - 1, i + delta));
  if (i === j) return pieces;
  const out = pieces.slice();
  const [p] = out.splice(i, 1);
  out.splice(j, 0, p);
  return out;
}
