/**
 * Piece references in instruction text (AFT-06, IMP-11): find piece names
 * and numbers ("piece 7", "#7") so the viewer can highlight them. Pure.
 */
import { Piece } from "@/_lib/pieces/model";

export interface Segment {
  text: string;
  pieceId?: string;
}

function esc(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const WORD = /[\p{L}\p{N}]/u;

interface Match {
  start: number;
  end: number;
  pieceId: string;
}

export function findReferences(text: string, pieces: Piece[]): Match[] {
  const matches: Match[] = [];
  const named = pieces
    .filter((p) => !p.recutOf && p.name.trim().length >= 3)
    .sort((a, b) => b.name.trim().length - a.name.trim().length);
  const lower = text.toLowerCase();
  const taken = (s: number, e: number) =>
    matches.some((m) => s < m.end && e > m.start);
  for (const p of named) {
    const name = p.name.trim().toLowerCase();
    let from = 0;
    for (;;) {
      const i = lower.indexOf(name, from);
      if (i < 0) break;
      from = i + name.length;
      const before = i > 0 ? text[i - 1] : "";
      const after = text[i + name.length] ?? "";
      if ((before && WORD.test(before)) || (after && WORD.test(after)))
        continue;
      if (taken(i, i + name.length)) continue;
      matches.push({ start: i, end: i + name.length, pieceId: p.id });
    }
  }
  for (const p of pieces) {
    const n = p.number.trim();
    if (!n || p.recutOf) continue;
    const re = new RegExp(
      `(?:\\b(?:pieces?|parts?|pattern pieces?|nos?\\.?|number)\\s*|#)${esc(n)}(?![\\p{L}\\p{N}])`,
      "giu",
    );
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      if (!taken(m.index, m.index + m[0].length))
        matches.push({
          start: m.index,
          end: m.index + m[0].length,
          pieceId: p.id,
        });
    }
  }
  return matches.sort((a, b) => a.start - b.start);
}

export function splitReferences(text: string, pieces: Piece[]): Segment[] {
  const out: Segment[] = [];
  let at = 0;
  for (const m of findReferences(text, pieces)) {
    if (m.start > at) out.push({ text: text.slice(at, m.start) });
    out.push({ text: text.slice(m.start, m.end), pieceId: m.pieceId });
    at = m.end;
  }
  if (at < text.length) out.push({ text: text.slice(at) });
  return out;
}

function escHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** HTML for the PDF text layer, with <mark data-piece> around references. */
export function highlightHtml(text: string, pieces: Piece[]): string {
  return splitReferences(text, pieces)
    .map((s) =>
      s.pieceId
        ? `<mark data-piece="${escHtml(s.pieceId)}" style="background:rgba(147,51,234,.35);color:transparent;cursor:pointer">${escHtml(s.text)}</mark>`
        : escHtml(s.text),
    )
    .join("");
}
