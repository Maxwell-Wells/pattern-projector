/** Detect designer copyright text on the source page (D#26). Pure. */

const RE = /©|\(c\)\s*\d{4}|\bcopyright\b|\ball rights reserved\b/i;

/** Lines of `texts` that look like a copyright notice (deduplicated, max 4, 300 chars). */
export function findCopyright(texts: string[]): string[] {
  const out: string[] = [];
  for (const t of texts) {
    const s = t.replace(/\s+/g, " ").trim();
    if (!s || !RE.test(s)) continue;
    const c = s.slice(0, 300);
    if (!out.includes(c)) out.push(c);
    if (out.length >= 4) break;
  }
  return out;
}
