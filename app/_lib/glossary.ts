/**
 * Glossary of sewing and projector terms (LRN-03).
 *
 * The text lives in `messages/en.json` under `Glossary.terms.<id>`, with
 * `term`, `definition` and (optionally) `aliases`, a comma-separated list of
 * other names such as regional spellings ("selvedge").
 */

/** Term ids in display order. Keep in sync with `Glossary.terms` in en.json. */
export const GLOSSARY_TERM_IDS = [
  "grain",
  "grainline",
  "crossGrain",
  "bias",
  "selvage",
  "nap",
  "directionalPrint",
  "rightSide",
  "wrongSide",
  "fold",
  "onTheFold",
  "notch",
  "dot",
  "ease",
  "seamAllowance",
  "seamLine",
  "cutLine",
  "interfacing",
  "dart",
  "pleat",
  "gathering",
  "hem",
  "facing",
  "lining",
  "staystitch",
  "press",
  "preWash",
  "shrinkage",
  "layers",
  "grading",
  "lengthenShorten",
  "cutPair",
  "singleLayer",
  "woven",
  "knit",
  "rotaryCutter",
  "patternWeights",
  "tailorsTack",
  "markingTools",
  "calibration",
  "trueScale",
] as const;

export type GlossaryTermId = (typeof GLOSSARY_TERM_IDS)[number];

/** Terms that have a hand-drawn diagram in `glossary-diagrams.tsx`. */
export const GLOSSARY_DIAGRAM_IDS: ReadonlySet<GlossaryTermId> = new Set([
  "grain",
  "grainline",
  "crossGrain",
  "bias",
  "selvage",
  "nap",
  "fold",
  "onTheFold",
  "notch",
  "dot",
  "ease",
  "seamAllowance",
  "dart",
  "rightSide",
  "cutPair",
  "trueScale",
]);

export function isGlossaryTermId(id: string): id is GlossaryTermId {
  return (GLOSSARY_TERM_IDS as readonly string[]).includes(id);
}

export interface GlossaryEntry {
  id: GlossaryTermId;
  term: string;
  definition: string;
  aliases: string[];
}

/** Lower-case and strip accents so "Sélvage" matches "selvage". */
export function normalizeSearchText(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLocaleLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/**
 * Score how well an entry matches the query. Higher is better; 0 means no
 * match. Term matches outrank alias matches, which outrank definition matches.
 */
export function scoreGlossaryEntry(entry: GlossaryEntry, query: string) {
  const q = normalizeSearchText(query);
  if (q.length === 0) {
    return 1;
  }
  const term = normalizeSearchText(entry.term);
  const aliases = entry.aliases.map(normalizeSearchText);
  const definition = normalizeSearchText(entry.definition);
  if (term === q || aliases.includes(q)) return 100;
  if (term.startsWith(q)) return 80;
  if (aliases.some((a) => a.startsWith(q))) return 70;
  if (term.split(" ").some((w) => w.startsWith(q))) return 60;
  if (term.includes(q) || aliases.some((a) => a.includes(q))) return 50;
  const words = q.split(" ");
  if (words.every((w) => definition.split(" ").some((d) => d.startsWith(w)))) {
    return 20;
  }
  if (definition.includes(q)) return 10;
  return 0;
}

/** Entries matching the query, best first; ties keep glossary order. */
export function searchGlossary(
  entries: GlossaryEntry[],
  query: string,
): GlossaryEntry[] {
  return entries
    .map((entry, index) => ({
      entry,
      index,
      score: scoreGlossaryEntry(entry, query),
    }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((r) => r.entry);
}

export function parseAliases(aliases: string | undefined): string[] {
  if (!aliases) return [];
  return aliases
    .split(",")
    .map((a) => a.trim())
    .filter((a) => a.length > 0);
}
