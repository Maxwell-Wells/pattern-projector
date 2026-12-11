import { CM } from "@/_lib/unit";

/**
 * Pure helpers for parsing and formatting lengths (LRN-05).
 *
 * Lengths are stored precisely as numbers and only rounded for display.
 * Imperial lengths are displayed as fractions (1/8, 1/16 or 1/32) or decimals;
 * metric lengths in cm or mm, according to the user's preferences.
 */

export type ImperialPrecision = "8" | "16" | "32" | "decimal";
export type MetricUnit = "cm" | "mm";
export type LengthUnit = "in" | "cm" | "mm";

export interface UnitPreferences {
  imperialPrecision: ImperialPrecision;
  metricUnit: MetricUnit;
}

export const IMPERIAL_PRECISIONS: ImperialPrecision[] = [
  "8",
  "16",
  "32",
  "decimal",
];
export const METRIC_UNITS: MetricUnit[] = ["cm", "mm"];

export const UNIT_PREFERENCES_KEY = "unitPreferences";

export function getDefaultUnitPreferences(): UnitPreferences {
  return { imperialPrecision: "16", metricUnit: "cm" };
}

/** Validates (possibly untrusted, e.g. from localStorage) preferences. */
export function sanitizeUnitPreferences(value: unknown): UnitPreferences {
  const defaults = getDefaultUnitPreferences();
  if (typeof value !== "object" || value === null) {
    return defaults;
  }
  const v = value as Partial<UnitPreferences>;
  return {
    imperialPrecision: IMPERIAL_PRECISIONS.includes(
      v.imperialPrecision as ImperialPrecision,
    )
      ? (v.imperialPrecision as ImperialPrecision)
      : defaults.imperialPrecision,
    metricUnit: METRIC_UNITS.includes(v.metricUnit as MetricUnit)
      ? (v.metricUnit as MetricUnit)
      : defaults.metricUnit,
  };
}

const UNIT_TO_INCHES: Record<LengthUnit, number> = {
  in: 1,
  cm: 1 / 2.54,
  mm: 1 / 25.4,
};

/** Converts a value between length units. */
export function convertLength(
  value: number,
  from: LengthUnit,
  to: LengthUnit,
): number {
  if (from === to) {
    return value;
  }
  return (value * UNIT_TO_INCHES[from]) / UNIT_TO_INCHES[to];
}

/** The unit used for typed input and display for a calibration unit (IN/CM). */
export function displayUnit(
  unitOfMeasure: string,
  prefs: UnitPreferences,
): LengthUnit {
  return unitOfMeasure === CM ? prefs.metricUnit : "in";
}

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

function trimDecimal(value: number, digits: number): string {
  const s = value.toFixed(digits);
  if (!s.includes(".")) {
    return s;
  }
  const trimmed = s.replace(/0+$/, "").replace(/\.$/, "");
  return trimmed === "-0" ? "0" : trimmed;
}

/**
 * Formats a number as a whole number plus a reduced fraction, rounded to the
 * nearest 1/denominator. E.g. 1.375 with denominator 16 -> "1 3/8".
 */
export function formatFraction(value: number, denominator: number): string {
  const negative = value < 0;
  const units = Math.round(Math.abs(value) * denominator);
  const whole = Math.floor(units / denominator);
  let numerator = units % denominator;
  let denom = denominator;
  if (numerator !== 0) {
    const g = gcd(numerator, denom);
    numerator /= g;
    denom /= g;
  }
  let text: string;
  if (numerator === 0) {
    text = String(whole);
  } else if (whole === 0) {
    text = `${numerator}/${denom}`;
  } else {
    text = `${whole} ${numerator}/${denom}`;
  }
  return negative && units !== 0 ? `-${text}` : text;
}

/** Formats a value in inches according to the imperial precision preference. */
export function formatInches(
  inches: number,
  precision: ImperialPrecision,
  withUnit: boolean = true,
): string {
  const text =
    precision === "decimal"
      ? trimDecimal(inches, 3)
      : formatFraction(inches, Number(precision));
  return withUnit ? `${text}"` : text;
}

/** Formats a value given in `unit` without converting it. */
export function formatInUnit(
  value: number,
  unit: LengthUnit,
  prefs: UnitPreferences,
  withUnit: boolean = true,
): string {
  switch (unit) {
    case "in":
      return formatInches(value, prefs.imperialPrecision, withUnit);
    case "cm":
      return withUnit
        ? `${trimDecimal(value, 2)} cm`
        : trimDecimal(value, 2);
    case "mm":
      return withUnit
        ? `${trimDecimal(value, 1)} mm`
        : trimDecimal(value, 1);
  }
}

/**
 * Formats a length given in inches for display, in the user's preferred unit
 * for the current calibration unit of measure (IN or CM).
 */
export function formatLength(
  inches: number,
  unitOfMeasure: string,
  prefs: UnitPreferences,
): string {
  const unit = displayUnit(unitOfMeasure, prefs);
  return formatInUnit(convertLength(inches, "in", unit), unit, prefs);
}

const UNICODE_FRACTIONS: Record<string, string> = {
  "½": "1/2",
  "⅓": "1/3",
  "⅔": "2/3",
  "¼": "1/4",
  "¾": "3/4",
  "⅛": "1/8",
  "⅜": "3/8",
  "⅝": "5/8",
  "⅞": "7/8",
};

const UNIT_SUFFIX = /\s*(mm|cm|inches|inch|in|"|″|”|'')$/;

export interface ParsedLength {
  value: number;
  unit: LengthUnit;
}

/**
 * Parses a typed length. Accepts decimals ("0.625", ".5", "1,5"), fractions
 * ("5/8"), mixed numbers ("1 3/8", "1-3/8", "24 1/2", "1⅜") and an optional
 * unit suffix ("in", "\"", "cm", "mm"). Without a suffix, `defaultUnit` is
 * used. Returns null for anything that isn't a valid non-negative length.
 */
export function parseLength(
  input: string,
  defaultUnit: LengthUnit,
): ParsedLength | null {
  let s = input.trim().toLowerCase();
  for (const [glyph, fraction] of Object.entries(UNICODE_FRACTIONS)) {
    s = s.split(glyph).join(` ${fraction}`);
  }
  s = s.replace(/⁄/g, "/").replace(/(\d),(\d)/g, "$1.$2").trim();

  let unit = defaultUnit;
  const suffix = s.match(UNIT_SUFFIX);
  if (suffix) {
    const u = suffix[1];
    unit = u === "mm" ? "mm" : u === "cm" ? "cm" : "in";
    s = s.slice(0, suffix.index).trim();
  }
  if (s.length === 0) {
    return null;
  }

  let value: number | null = null;
  let m: RegExpMatchArray | null;
  if ((m = s.match(/^(\d+(?:\.\d*)?|\.\d+)$/))) {
    value = Number(m[1]);
  } else if ((m = s.match(/^(\d+)\s*\/\s*(\d+)$/))) {
    value = fraction(m[1], m[2]);
  } else if ((m = s.match(/^(\d+)(?:\s*-\s*|\s+)(\d+)\s*\/\s*(\d+)$/))) {
    const f = fraction(m[2], m[3]);
    value = f === null ? null : Number(m[1]) + f;
  }
  if (value === null || !Number.isFinite(value) || value < 0) {
    return null;
  }
  return { value, unit };
}

function fraction(numerator: string, denominator: string): number | null {
  const d = Number(denominator);
  if (d === 0) {
    return null;
  }
  return Number(numerator) / d;
}

/** Parses a typed length and converts it to `target` units. */
export function parseLengthAs(
  input: string,
  defaultUnit: LengthUnit,
  target: LengthUnit,
): number | null {
  const parsed = parseLength(input, defaultUnit);
  return parsed === null
    ? null
    : convertLength(parsed.value, parsed.unit, target);
}

/** Parses a typed length to inches. */
export function parseInches(
  input: string,
  defaultUnit: LengthUnit,
): number | null {
  return parseLengthAs(input, defaultUnit, "in");
}

/**
 * Parses a list of lengths separated by "+" or ";" (e.g. dart intakes
 * "1/2 + 5/8 + 1 cm"). Returns the values in inches, or null if any entry is
 * invalid. An empty string is an empty list.
 */
export function parseLengthList(
  input: string,
  defaultUnit: LengthUnit,
): number[] | null {
  const parts = input
    .split(/[+;]/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
  const values: number[] = [];
  for (const part of parts) {
    const v = parseInches(part, defaultUnit);
    if (v === null) {
      return null;
    }
    values.push(v);
  }
  return values;
}

/**
 * Filters keystrokes for a length text field: keeps digits, separators used
 * by decimals, fractions and mixed numbers.
 */
export function sanitizeLengthInput(s: string): string {
  return s.replace(/[^\d.,/ \-½⅓⅔¼¾⅛⅜⅝⅞]/g, "").replace(/\s{2,}/g, " ");
}
