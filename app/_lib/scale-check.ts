/**
 * Scale check on import: find the test square in a pattern file, measure it in
 * file units, and compare with its stated size. Never applies a correction by
 * itself; it only computes the factor for the user to apply.
 */

import type { Subpath } from "@/_lib/line-styles";

export type LengthUnit = "in" | "cm" | "mm";

export const MM_PER_UNIT: Record<LengthUnit, number> = {
  in: 25.4,
  cm: 10,
  mm: 1,
};

/** Relative error up to which a file counts as true scale (0.5%). */
export const TRUE_SCALE_TOLERANCE = 0.005;

/** A measurement read from text, e.g. "10 cm". */
export interface Measurement {
  value: number;
  unit: LengthUnit;
  mm: number;
}

export interface Square {
  /** Centre and size in file units. */
  cx: number;
  cy: number;
  width: number;
  height: number;
}

export interface TextItem {
  str: string;
  /** Position (centre) in file units, same space as the squares. */
  x: number;
  y: number;
}

export interface ScaleCheckResult {
  source: "auto" | "manual";
  /** How the nominal size was found: from text near the square, a standard
   * size near a "test square" label, or typed in by the user. */
  nominalSource: "text" | "standard" | "user";
  nominal: Measurement;
  /** Measured width and height of the square in mm. */
  measuredWidthMm: number;
  measuredHeightMm: number;
  /** Signed relative error of the worse axis, e.g. -0.03 for 3% too small. */
  error: number;
  /** 1-based page number where the square was found (PDF). */
  page?: number;
  /** ISO date of the check. */
  date: string;
}

const NUMBER = String.raw`(\d+(?:[.,]\d+)?)`;
const UNIT = String.raw`(mm|cm|inch(?:es)?|in\b|"|”|″|'')`;
const MEASUREMENT_RE = new RegExp(
  String.raw`${NUMBER}\s*(?:(?:x|×|by)\s*${NUMBER}\s*)?${UNIT}`,
  "gi",
);

const KEYWORD_RE =
  /test|square|scale|check|verif|measure|carr[ée]|quadrat|cuadrado|prüf|controllo|kontrol|toets/i;

function toUnit(raw: string): LengthUnit {
  const u = raw.toLowerCase();
  if (u === "mm") return "mm";
  if (u === "cm") return "cm";
  return "in";
}

export function measurement(value: number, unit: LengthUnit): Measurement {
  return { value, unit, mm: value * MM_PER_UNIT[unit] };
}

/** Reads lengths like "10 cm", "1 inch", '1"', "4 x 4 cm" from text. */
export function parseMeasurements(text: string): Measurement[] {
  const result: Measurement[] = [];
  for (const m of Array.from(text.matchAll(MEASUREMENT_RE))) {
    const unit = toUnit(m[3]);
    for (const raw of [m[1], m[2]]) {
      if (raw === undefined) continue;
      const value = Number(raw.replace(",", "."));
      if (value > 0) result.push(measurement(value, unit));
    }
  }
  return result;
}

/** Signed relative error of measured vs. nominal. */
export function relativeError(measured: number, nominal: number): number {
  return measured / nominal - 1;
}

export function worstError(
  widthMm: number,
  heightMm: number,
  nominalMm: number,
): number {
  const ew = relativeError(widthMm, nominalMm);
  const eh = relativeError(heightMm, nominalMm);
  return Math.abs(ew) >= Math.abs(eh) ? ew : eh;
}

export function isTrueScale(error: number): boolean {
  return Math.abs(error) <= TRUE_SCALE_TOLERANCE;
}

/**
 * Scale factor that would make the square its stated size. Uses the mean of
 * width and height so a slightly non-square manual measurement isn't skewed.
 */
export function correctionFactor(r: ScaleCheckResult): number {
  const measured = (r.measuredWidthMm + r.measuredHeightMm) / 2;
  return measured > 0 ? r.nominal.mm / measured : 1;
}

export function formatLength(mm: number, unit: LengthUnit): string {
  return `${(mm / MM_PER_UNIT[unit]).toFixed(unit === "mm" ? 1 : 2)} ${unit}`;
}

export function formatPercent(error: number): string {
  const pct = error * 100;
  return `${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%`;
}

/**
 * Finds closed four-corner subpaths with right angles and equal sides.
 * Coordinates are in file units.
 */
export function findSquares(
  subpaths: Subpath[],
  minSide: number,
  maxSide: number,
): Square[] {
  const squares: Square[] = [];
  for (const s of subpaths) {
    const corners = cornerPoints(s);
    if (!corners) continue;
    const sides: number[] = [];
    for (let i = 0; i < 4; i++) {
      const [ax, ay] = corners[i];
      const [bx, by] = corners[(i + 1) % 4];
      sides.push(Math.hypot(bx - ax, by - ay));
    }
    const mean = sides.reduce((a, b) => a + b) / 4;
    if (mean < minSide || mean > maxSide) continue;
    if (sides.some((l) => Math.abs(l - mean) / mean > 0.02)) continue;
    // Right angles: diagonals of a rhombus are equal only for a square.
    const d1 = Math.hypot(
      corners[2][0] - corners[0][0],
      corners[2][1] - corners[0][1],
    );
    const d2 = Math.hypot(
      corners[3][0] - corners[1][0],
      corners[3][1] - corners[1][1],
    );
    if (Math.abs(d1 - d2) / Math.max(d1, d2) > 0.02) continue;
    const cx = corners.reduce((a, c) => a + c[0], 0) / 4;
    const cy = corners.reduce((a, c) => a + c[1], 0) / 4;
    const duplicate = squares.some(
      (q) =>
        Math.abs(q.cx - cx) < mean * 0.02 &&
        Math.abs(q.cy - cy) < mean * 0.02 &&
        Math.abs(q.width - (sides[0] + sides[2]) / 2) < mean * 0.02,
    );
    if (duplicate) continue;
    squares.push({
      cx,
      cy,
      width: (sides[0] + sides[2]) / 2,
      height: (sides[1] + sides[3]) / 2,
    });
  }
  return squares;
}

function cornerPoints(s: Subpath): [number, number][] | null {
  const pts: [number, number][] = [];
  for (let i = 0; i < s.pts.length; i += 2) {
    const p: [number, number] = [s.pts[i], s.pts[i + 1]];
    const last = pts[pts.length - 1];
    if (last && Math.hypot(last[0] - p[0], last[1] - p[1]) < 1e-6) continue;
    pts.push(p);
  }
  const first = pts[0];
  const last = pts[pts.length - 1];
  const returnsToStart =
    pts.length > 1 && Math.hypot(first[0] - last[0], first[1] - last[1]) < 1e-3;
  if (returnsToStart) pts.pop();
  else if (!s.closed) return null;
  if (pts.length !== 4) return null;
  return pts;
}

/** Common test square sizes, used only when a label says "test square". */
const STANDARD_SIZES: Measurement[] = [
  measurement(1, "in"),
  measurement(2, "in"),
  measurement(3, "in"),
  measurement(4, "in"),
  measurement(3, "cm"),
  measurement(4, "cm"),
  measurement(5, "cm"),
  measurement(10, "cm"),
];

/**
 * Picks the test square among candidate squares, using nearby text for its
 * stated size. Returns null when no square can be matched with confidence.
 *
 * @param unitsPerMm - file units per millimetre (72 / 25.4 for PDF points).
 */
export function detectTestSquare(
  squares: Square[],
  texts: TextItem[],
  unitsPerMm: number,
): Omit<ScaleCheckResult, "date" | "source"> | null {
  type Candidate = {
    nominal: Measurement;
    nominalSource: "text" | "standard";
    keyword: boolean;
    error: number;
    widthMm: number;
    heightMm: number;
  };
  let best: Candidate | null = null;

  function better(a: Candidate, b: Candidate | null) {
    if (!b) return true;
    const rank = (c: Candidate) =>
      (c.nominalSource === "text" ? 2 : 0) + (c.keyword ? 1 : 0);
    if (rank(a) !== rank(b)) return rank(a) > rank(b);
    return Math.abs(a.error) < Math.abs(b.error);
  }

  for (const sq of squares) {
    const side = (sq.width + sq.height) / 2;
    const reach = Math.max(side, 25 * unitsPerMm) * 1.5;
    const near = texts.filter(
      (t) =>
        Math.abs(t.x - sq.cx) <= sq.width / 2 + reach &&
        Math.abs(t.y - sq.cy) <= sq.height / 2 + reach,
    );
    // Reading order: top to bottom (y up in PDF), then left to right.
    near.sort((a, b) => b.y - a.y || a.x - b.x);
    const text = near.map((t) => t.str).join(" ");
    const keyword = KEYWORD_RE.test(text);
    const widthMm = sq.width / unitsPerMm;
    const heightMm = sq.height / unitsPerMm;
    const sideMm = (widthMm + heightMm) / 2;

    const consider = (
      list: Measurement[],
      source: "text" | "standard",
      maxError: number,
    ) => {
      for (const nominal of list) {
        const error = worstError(widthMm, heightMm, nominal.mm);
        if (Math.abs(relativeError(sideMm, nominal.mm)) > maxError) continue;
        const c: Candidate = {
          nominal,
          nominalSource: source,
          keyword,
          error,
          widthMm,
          heightMm,
        };
        if (better(c, best)) best = c;
      }
    };

    // A stated size within 15% is the square's own label; a scaled file is
    // rarely further off than that.
    consider(parseMeasurements(text), "text", 0.15);
    if (keyword) consider(STANDARD_SIZES, "standard", 0.05);
  }

  if (!best) return null;
  const b = best as Candidate;
  return {
    nominalSource: b.nominalSource,
    nominal: b.nominal,
    measuredWidthMm: b.widthMm,
    measuredHeightMm: b.heightMm,
    error: b.error,
  };
}

/**
 * Manual check from two opposite corners clicked on the pattern. Points are
 * in pattern CSS pixels, which include the current pattern scale.
 */
export function manualScaleCheck(
  a: { x: number; y: number },
  b: { x: number; y: number },
  patternScale: number,
  nominal: Measurement,
): Omit<ScaleCheckResult, "date"> {
  const pxPerMm = (96 / 25.4) * (patternScale || 1);
  const widthMm = Math.abs(b.x - a.x) / pxPerMm;
  const heightMm = Math.abs(b.y - a.y) / pxPerMm;
  return {
    source: "manual",
    nominalSource: "user",
    nominal,
    measuredWidthMm: widthMm,
    measuredHeightMm: heightMm,
    error: worstError(widthMm, heightMm, nominal.mm),
  };
}

export function scaleCheckStorageKey(fileName: string) {
  return `scaleCheck:${fileName}`;
}

export function loadScaleCheck(fileName: string): ScaleCheckResult | null {
  try {
    const raw = localStorage.getItem(scaleCheckStorageKey(fileName));
    return raw ? (JSON.parse(raw) as ScaleCheckResult) : null;
  } catch {
    return null;
  }
}

export function saveScaleCheck(fileName: string, r: ScaleCheckResult | null) {
  if (r === null) localStorage.removeItem(scaleCheckStorageKey(fileName));
  else localStorage.setItem(scaleCheckStorageKey(fileName), JSON.stringify(r));
}
