/**
 * Costume-shop helpers (NICHE-04): performer filter and single-piece re-cut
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
 * Prepare a piece for a quick re-cut after an alteration: all copies become
 * uncut again (so it is cut and tracked once more), the re-cut counter goes
 * up and an optional reason is appended to the notes with the date.
 */
export function recutPiece(piece: Piece, reason = "", now = Date.now()): Piece {
  const count = (piece.niche?.recuts ?? 0) + 1;
  const date = new Date(now).toISOString().slice(0, 10);
  const line = `Re-cut ${count} (${date})${reason.trim() ? `: ${reason.trim()}` : ""}`;
  return {
    ...piece,
    cuts: piece.cuts.map((c) => ({ ...c, cutAt: c.cutAt.map(() => null) })),
    notes: piece.notes ? `${piece.notes}\n${line}` : line,
    niche: { ...piece.niche, recuts: count },
  };
}
