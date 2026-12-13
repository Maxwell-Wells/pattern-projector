// Pure voice command matching (CTRL-03).
//
// Speech recognition returns free text with a confidence score. This module
// turns it into one of a small set of commands, or refuses. It is pure (no
// DOM, no React) so it can be unit tested.
//
// Safety (expert anti-feature D#16, "never move the projection without my
// action"): a command that moves the projection runs only on a clear match.
// A near miss, or a tie between two commands, is reported as "ambiguous" and
// nothing happens.

import { Point } from "@/_lib/point";
import { CSS_PIXELS_PER_INCH } from "@/_lib/pixels-per-inch";
import { CM } from "@/_lib/unit";

export const simpleCommandIds = [
  "next",
  "previous",
  "markCut",
  "rotate",
  "flipHorizontal",
  "flipVertical",
  "flipAlongLine",
  "recenter",
  "invert",
  "linesWhite",
  "linesGreen",
  "linesBlack",
  "gridOn",
  "gridOff",
  "magnify",
  "zoomOut",
  "stopListening",
] as const;

export type SimpleCommandId = (typeof simpleCommandIds)[number];
export type VoiceCommandId = SimpleCommandId | "nudge";
export type NudgeDirection = "left" | "right" | "up" | "down";
export const nudgeDirections: NudgeDirection[] = [
  "left",
  "right",
  "up",
  "down",
];

export interface VoiceCommand {
  id: VoiceCommandId;
  direction?: NudgeDirection;
  steps?: number;
}

/** Commands that move or zoom the projected pattern. */
const movingCommands = new Set<VoiceCommandId>([
  "next",
  "previous",
  "nudge",
  "rotate",
  "flipHorizontal",
  "flipVertical",
  "flipAlongLine",
  "recenter",
  "magnify",
  "zoomOut",
]);

/** Commands that delete something. */
const destructiveCommands = new Set<VoiceCommandId>(["markCut"]);

export function movesProjection(id: VoiceCommandId): boolean {
  return movingCommands.has(id);
}

/** Commands that make sense only while projecting a pattern. */
export function needsProjection(id: VoiceCommandId): boolean {
  return movingCommands.has(id) || destructiveCommands.has(id);
}

/** Commands that are refused while magnifying or zoomed out, like the header buttons. */
export function blockedWhileZoomed(id: VoiceCommandId): boolean {
  return (
    movingCommands.has(id) &&
    id !== "magnify" &&
    id !== "zoomOut" &&
    id !== "next" &&
    id !== "previous"
  );
}

/**
 * Commands refused in lock mode (POS-08). Like the table controls, stepping
 * to the next/previous line and the view toggles still work while locked.
 */
export function blockedWhileLocked(id: VoiceCommandId): boolean {
  return blockedWhileZoomed(id);
}

// Vocabulary ---------------------------------------------------------------

/** Phrase lists as stored in messages/<locale>.json: alternatives split by "|". */
export interface RawVocabulary {
  phrases: Record<string, string>;
  nudgeVerbs: string;
  directions: Record<string, string>;
  /** "|"-separated groups for 0, 1, 2, ...; synonyms inside a group are split by ",". */
  numberWords: string;
  fillers: string;
}

export interface VoiceVocabulary {
  phrases: Record<SimpleCommandId, string[]>;
  nudgeVerbs: string[];
  directions: Record<NudgeDirection, string[]>;
  numberWords: Map<string, number>;
  fillers: Set<string>;
}

function splitList(s: string | undefined, sep = "|"): string[] {
  return (s ?? "")
    .split(sep)
    .map((p) => normalise(p))
    .filter((p) => p.length > 0);
}

export function parseVocabulary(raw: RawVocabulary): VoiceVocabulary {
  const fillers = new Set(splitList(raw.fillers));
  const withoutFillers = (p: string) => stripFillers(p.split(" "), fillers);
  const phrases = {} as Record<SimpleCommandId, string[]>;
  for (const id of simpleCommandIds) {
    phrases[id] = splitList(raw.phrases?.[id]).map(withoutFillers);
  }
  const directions = {} as Record<NudgeDirection, string[]>;
  for (const d of nudgeDirections) {
    directions[d] = splitList(raw.directions?.[d]);
  }
  const numberWords = new Map<string, number>();
  (raw.numberWords ?? "").split("|").forEach((group, value) => {
    for (const w of splitList(group, ",")) {
      numberWords.set(w, value);
    }
  });
  return {
    phrases,
    nudgeVerbs: splitList(raw.nudgeVerbs),
    directions,
    numberWords,
    fillers,
  };
}

function unique(a: string[]): string[] {
  return Array.from(new Set(a));
}

/** Combine vocabularies, e.g. English plus the current locale. */
export function mergeVocabularies(
  ...vocabularies: VoiceVocabulary[]
): VoiceVocabulary {
  const [first, ...rest] = vocabularies;
  const merged: VoiceVocabulary = {
    phrases: { ...first.phrases },
    nudgeVerbs: [...first.nudgeVerbs],
    directions: { ...first.directions },
    numberWords: new Map(first.numberWords),
    fillers: new Set(first.fillers),
  };
  for (const v of rest) {
    for (const id of simpleCommandIds) {
      merged.phrases[id] = unique([...merged.phrases[id], ...v.phrases[id]]);
    }
    merged.nudgeVerbs = unique([...merged.nudgeVerbs, ...v.nudgeVerbs]);
    for (const d of nudgeDirections) {
      merged.directions[d] = unique([
        ...merged.directions[d],
        ...v.directions[d],
      ]);
    }
    v.numberWords.forEach((n, w) => {
      if (!merged.numberWords.has(w)) merged.numberWords.set(w, n);
    });
    v.fillers.forEach((f) => merged.fillers.add(f));
  }
  return merged;
}

// Text helpers ---------------------------------------------------------------

/** Lower case, strip accents and punctuation, collapse white space. */
export function normalise(text: string): string {
  return text
    .toLocaleLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/(\d)[.,](\d)/g, "$1.$2")
    .replace(/[^\p{L}\p{N}.]+/gu, " ")
    .replace(/(^|\s)\.+|\.+(\s|$)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function stripFillers(tokens: string[], fillers: Set<string>): string {
  const kept = tokens.filter((t) => !fillers.has(t));
  return (kept.length > 0 ? kept : tokens).join(" ");
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const curr = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    prev = curr;
  }
  return prev[b.length];
}

/** 1 for identical strings, 0 for completely different ones. */
export function similarity(a: string, b: string): number {
  const len = Math.max(a.length, b.length);
  return len === 0 ? 1 : 1 - levenshtein(a, b) / len;
}

function bestSimilarity(heard: string, options: string[]): number {
  let best = 0;
  for (const o of options) {
    best = Math.max(best, similarity(heard, o));
  }
  return best;
}

/**
 * Parse a number from tokens: digits ("5"), number words ("five") or a simple
 * compound ("twenty one"). Returns null if the tokens are not one number.
 */
export function parseNumber(
  tokens: string[],
  numberWords: Map<string, number>,
): number | null {
  if (tokens.length === 0) return null;
  const values: number[] = [];
  for (const t of tokens) {
    if (/^\d+(\.\d+)?$/.test(t)) {
      values.push(Number(t));
    } else if (numberWords.has(t)) {
      values.push(numberWords.get(t) as number);
    } else {
      return null;
    }
  }
  if (values.length === 1) return values[0];
  if (
    values.length === 2 &&
    values[0] >= 20 &&
    values[0] % 10 === 0 &&
    values[1] > 0 &&
    values[1] < 10
  ) {
    return values[0] + values[1];
  }
  return null;
}

// Matching -------------------------------------------------------------------

export interface SpeechAlternative {
  transcript: string;
  /** 0 to 1. Some browsers always report 0, which is treated as unknown. */
  confidence: number;
}

export interface MatchOptions {
  vocabulary: VoiceVocabulary;
  /** If set, an utterance must start with this word unless `armed`. */
  wakeWord?: string | null;
  /** The wake word was said on its own a moment ago. */
  armed?: boolean;
  /** Recogniser confidence below this is refused. */
  minConfidence?: number;
  /** Largest accepted N in "nudge left N". */
  maxNudgeSteps?: number;
}

export type MatchResult =
  | { kind: "command"; command: VoiceCommand; score: number; heard: string }
  | { kind: "ambiguous"; candidates: VoiceCommandId[]; heard: string }
  | { kind: "invalid-amount"; heard: string }
  | { kind: "low-confidence"; heard: string }
  | { kind: "wake"; heard: string }
  | { kind: "none"; heard: string; addressed: boolean };

/** Below this a phrase does not match at all. */
export const MATCH_THRESHOLD = 0.7;
/** Commands that move the projection or delete something need this much. */
export const STRICT_THRESHOLD = 0.8;
/** Two commands closer than this are a tie. */
export const AMBIGUITY_MARGIN = 0.1;
const WAKE_THRESHOLD = 0.75;

interface Candidate {
  command: VoiceCommand;
  score: number;
  invalidAmount?: boolean;
}

function matchNudge(
  tokens: string[],
  vocab: VoiceVocabulary,
  maxSteps: number,
): Candidate | null {
  if (tokens.length < 2) return null;
  // The verb may be one or two words in some languages; try both.
  for (const verbLen of [1, 2]) {
    if (tokens.length < verbLen + 1) continue;
    const verb = tokens.slice(0, verbLen).join(" ");
    const verbScore = bestSimilarity(verb, vocab.nudgeVerbs);
    if (verbScore < MATCH_THRESHOLD) continue;
    const dirToken = tokens[verbLen];
    let best: { d: NudgeDirection; s: number } | null = null;
    let second = 0;
    for (const d of nudgeDirections) {
      const s = bestSimilarity(dirToken, vocab.directions[d]);
      if (!best || s > best.s) {
        second = best?.s ?? 0;
        best = { d, s };
      } else if (s > second) {
        second = s;
      }
    }
    if (!best || best.s < MATCH_THRESHOLD) continue;
    if (best.s - second < AMBIGUITY_MARGIN) continue;
    const rest = tokens.slice(verbLen + 1);
    const n = rest.length === 0 ? 1 : parseNumber(rest, vocab.numberWords);
    const score = Math.min(verbScore, best.s);
    if (n === null) {
      // "nudge left <noise>": too risky to guess the amount.
      return {
        command: { id: "nudge", direction: best.d },
        score,
        invalidAmount: true,
      };
    }
    const invalidAmount = !Number.isInteger(n) || n < 1 || n > maxSteps;
    return {
      command: { id: "nudge", direction: best.d, steps: n },
      score,
      invalidAmount,
    };
  }
  return null;
}

function matchOne(
  alt: SpeechAlternative,
  options: Required<MatchOptions>,
): MatchResult {
  const vocab = options.vocabulary;
  const heard = normalise(alt.transcript);
  let tokens = heard.split(" ").filter((t) => t.length > 0);
  let addressed = options.armed;

  // Wake word: "projector next piece".
  const wake = options.wakeWord ? normalise(options.wakeWord) : "";
  if (wake) {
    const wakeTokens = wake.split(" ");
    const head = tokens.slice(0, wakeTokens.length).join(" ");
    if (head && similarity(head, wake) >= WAKE_THRESHOLD) {
      tokens = tokens.slice(wakeTokens.length);
      addressed = true;
      if (tokens.filter((t) => !vocab.fillers.has(t)).length === 0) {
        return { kind: "wake", heard };
      }
    } else if (!options.armed) {
      return { kind: "none", heard, addressed: false };
    }
  } else {
    addressed = true;
  }

  if (tokens.length === 0) {
    return { kind: "none", heard, addressed };
  }

  const text = stripFillers(tokens, vocab.fillers);
  const textTokens = text.split(" ");

  const candidates: Candidate[] = [];
  for (const id of simpleCommandIds) {
    const score = bestSimilarity(text, vocab.phrases[id]);
    if (score > 0) candidates.push({ command: { id }, score });
  }
  const nudge = matchNudge(textTokens, vocab, options.maxNudgeSteps);
  if (nudge) candidates.push(nudge);
  candidates.sort((a, b) => b.score - a.score);

  const [best, second] = candidates;
  if (!best || best.score < MATCH_THRESHOLD) {
    return { kind: "none", heard, addressed };
  }
  if (alt.confidence > 0 && alt.confidence < options.minConfidence) {
    return { kind: "low-confidence", heard };
  }
  if (second && second.score >= MATCH_THRESHOLD) {
    if (best.score - second.score < AMBIGUITY_MARGIN) {
      return {
        kind: "ambiguous",
        candidates: [best.command.id, second.command.id],
        heard,
      };
    }
  }
  const id = best.command.id;
  const strict = movesProjection(id) || destructiveCommands.has(id);
  if (strict && best.score < STRICT_THRESHOLD) {
    // Close, but not close enough to move the pattern.
    return { kind: "ambiguous", candidates: [id], heard };
  }
  if (best.invalidAmount) {
    return { kind: "invalid-amount", heard };
  }
  return { kind: "command", command: best.command, score: best.score, heard };
}

/**
 * Match recogniser output (best alternative first) to a command.
 *
 * The first alternative decides, unless it matched nothing; then later
 * alternatives are tried. An ambiguous first alternative is never overridden
 * by a later one.
 */
export function matchVoiceCommand(
  alternatives: SpeechAlternative[],
  options: MatchOptions,
): MatchResult {
  const opts: Required<MatchOptions> = {
    wakeWord: null,
    armed: false,
    minConfidence: 0.5,
    maxNudgeSteps: 20,
    ...options,
  };
  let first: MatchResult | null = null;
  for (const alt of alternatives) {
    const r = matchOne(alt, opts);
    if (first === null) first = r;
    if (r.kind !== "none") {
      // Later alternatives may only supply a command if they are confident too.
      if (r !== first) {
        if (r.kind !== "command") continue;
        // A lower ranked guess may only win if it resembles what the
        // recogniser thought it heard first; never a wholly different command.
        const firstText = normalise(alternatives[0].transcript);
        const thisText = normalise(alt.transcript);
        if (
          movesProjection(r.command.id) &&
          similarity(firstText, thisText) < 0.5
        ) {
          continue;
        }
      }
      return r;
    }
  }
  return first ?? { kind: "none", heard: "", addressed: false };
}

// Nudging --------------------------------------------------------------------

/**
 * One nudge step in CSS pixels on the mat: the same small step as the arrow
 * keys when projecting (1/4 in, or 0.5 cm).
 */
export function nudgeStepPx(unitOfMeasure: string): number {
  return unitOfMeasure === CM
    ? CSS_PIXELS_PER_INCH / 2.54 / 2
    : CSS_PIXELS_PER_INCH / 4;
}

export function nudgeStepLabel(unitOfMeasure: string): string {
  return unitOfMeasure === CM ? "0.5 cm" : "1/4 in";
}

export function nudgeOffset(
  direction: NudgeDirection,
  steps: number,
  unitOfMeasure: string,
): Point {
  const d = steps * nudgeStepPx(unitOfMeasure);
  switch (direction) {
    case "left":
      return { x: -d, y: 0 };
    case "right":
      return { x: d, y: 0 };
    case "up":
      return { x: 0, y: -d };
    case "down":
      return { x: 0, y: d };
  }
}

// Settings -------------------------------------------------------------------

export const VOICE_SETTINGS_KEY = "voiceSettings";

export interface VoiceSettings {
  /** Voice control is opt-in. */
  enabled: boolean;
  /** Let the browser use its own (possibly cloud) recognition service when on-device recognition is not available. */
  allowCloud: boolean;
  useWakeWord: boolean;
  wakeWord: string;
  beep: boolean;
  /** Minimum recogniser confidence, 0 to 1. */
  minConfidence: number;
  /** "app": the page language; "en": always English. */
  language: "app" | "en";
}

export function getDefaultVoiceSettings(): VoiceSettings {
  return {
    enabled: false,
    allowCloud: false,
    useWakeWord: false,
    wakeWord: "projector",
    beep: true,
    minConfidence: 0.5,
    language: "app",
  };
}

export function parseVoiceSettings(json: string | null): VoiceSettings {
  const defaults = getDefaultVoiceSettings();
  if (!json) return defaults;
  let raw: Partial<VoiceSettings>;
  try {
    raw = JSON.parse(json);
  } catch (e) {
    return defaults;
  }
  if (typeof raw !== "object" || raw === null) return defaults;
  const bool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);
  return {
    enabled: bool(raw.enabled, defaults.enabled),
    allowCloud: bool(raw.allowCloud, defaults.allowCloud),
    useWakeWord: bool(raw.useWakeWord, defaults.useWakeWord),
    wakeWord:
      typeof raw.wakeWord === "string" && normalise(raw.wakeWord).length > 0
        ? raw.wakeWord
        : defaults.wakeWord,
    beep: bool(raw.beep, defaults.beep),
    minConfidence:
      typeof raw.minConfidence === "number" &&
      raw.minConfidence >= 0 &&
      raw.minConfidence <= 1
        ? raw.minConfidence
        : defaults.minConfidence,
    language: raw.language === "en" ? "en" : "app",
  };
}
