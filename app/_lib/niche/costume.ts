/**
 * Costume-shop helpers (NICHE-04): performer filter and "cut again" after an
 * alteration (distinct from the projects "replacement piece", AFT-03, which
 * projects a temporary copy and leaves the piece's cut marks alone)
 * for alterations. Pure.
 */
import { Piece } from "../pieces/model";

/** Value of the performer filter meaning "pieces with no performer". */
export const UNASSIGNED = "\u0000unassigned";

export function performerOf(piece: Piece): string {
  return piece.niche?.performer?.trim() ?? "";
}

/** Whether a piece passes the performer filter (null = show all). */
export function matchesPerformer(piece: Piece, filter: string | null): boolean {
  if (filter === null) return true;
  const who = performerOf(piece);
  if (filter === UNASSIGNED) return who === "";
  return who.toLowerCase() === filter.toLowerCase();
}

/** Distinct performer names (case-insensitive) from pieces plus a saved list, sorted. */
export function performerNames(
  pieces: Piece[],
  saved: string[] = [],
): string[] {
  const seen = new Map<string, string>();
  for (const name of [...saved, ...pieces.map(performerOf)]) {
    const t = name.trim();
    if (t && !seen.has(t.toLowerCase())) seen.set(t.toLowerCase(), t);
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
}

/**
 * "Cut again" after an alteration: all copies become uncut again (so the
 * piece is cut and tracked once more), the cut-again counter goes up and an
 * optional reason is appended to the notes with the date.
 */
export function cutAgainPiece(
  piece: Piece,
  reason = "",
  now = Date.now(),
): Piece {
  const count = (piece.niche?.cutAgainCount ?? 0) + 1;
  const date = new Date(now).toISOString().slice(0, 10);
  const line = `Cut again ${count} (${date})${reason.trim() ? `: ${reason.trim()}` : ""}`;
  return {
    ...piece,
    cuts: piece.cuts.map((c) => ({ ...c, cutAt: c.cutAt.map(() => null) })),
    notes: piece.notes ? `${piece.notes}\n${line}` : line,
    niche: { ...piece.niche, cutAgainCount: count },
  };
}
