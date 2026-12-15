import { CSS_PIXELS_PER_INCH } from "@/_lib/pixels-per-inch";
import { CM } from "@/_lib/unit";

/** CSS pixels (true scale on the mat) per millimetre. */
export const PX_PER_MM = CSS_PIXELS_PER_INCH / 25.4;

export enum LengthFormat {
  MM = "mm",
  CM = "cm",
  InchFraction = "inFraction",
  InchDecimal = "inDecimal",
}

export function defaultLengthFormat(unitOfMeasure: string): LengthFormat {
  return unitOfMeasure === CM ? LengthFormat.MM : LengthFormat.InchFraction;
}

export function pxToMm(px: number): number {
  return px / PX_PER_MM;
}

export function mmToPx(mm: number): number {
  return mm * PX_PER_MM;
}

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

/** Formats inches as a mixed fraction rounded to the nearest 1/denominator, e.g. 1 5/8″. */
export function formatInchFraction(inches: number, denominator = 16): string {
  const sign = inches < 0 ? "-" : "";
  const total = Math.round(Math.abs(inches) * denominator);
  const whole = Math.floor(total / denominator);
  let num = total % denominator;
  let den = denominator;
  if (num === 0) {
    return `${sign}${whole}″`;
  }
  const g = gcd(num, den);
  num /= g;
  den /= g;
  return whole === 0
    ? `${sign}${num}/${den}″`
    : `${sign}${whole} ${num}/${den}″`;
}

/** Formats a true-scale length given in CSS pixels. */
export function formatLength(px: number, format: LengthFormat): string {
  const inches = px / CSS_PIXELS_PER_INCH;
  switch (format) {
    case LengthFormat.MM:
      return `${pxToMm(px).toFixed(1)} mm`;
    case LengthFormat.CM:
      return `${(pxToMm(px) / 10).toFixed(2)} cm`;
    case LengthFormat.InchDecimal:
      return `${inches.toFixed(3)}″`;
    case LengthFormat.InchFraction:
      return formatInchFraction(inches);
  }
}

/** Formats a length in the calibration unit (cm or in) for an input field. */
export function pxToUnitString(px: number, unitOfMeasure: string): string {
  const value =
    unitOfMeasure === CM ? pxToMm(px) / 10 : px / CSS_PIXELS_PER_INCH;
  return String(Number(value.toFixed(3)));
}

/**
 * Parses a length typed by the user in the calibration unit (cm or in) into
 * CSS pixels. Accepts decimals ("50", "50.5", "50,5") and, for inches,
 * fractions ("5/8", "1 5/8", "1-5/8"). Returns null if it can't be parsed.
 */
export function parseLength(
  input: string,
  unitOfMeasure: string,
): number | null {
  const s = input.trim().replace(",", ".");
  if (s === "") {
    return null;
  }
  let value: number | null = null;
  const mixed = s.match(/^(-?\d+(?:\.\d+)?)(?:\s+|-)(\d+)\/(\d+)$/);
  const fraction = s.match(/^(-?)(\d+)\/(\d+)$/);
  if (mixed) {
    const whole = Number(mixed[1]);
    const frac = Number(mixed[2]) / Number(mixed[3]);
    value = whole < 0 ? whole - frac : whole + frac;
  } else if (fraction) {
    value = Number(fraction[2]) / Number(fraction[3]);
    if (fraction[1] === "-") value = -value;
  } else if (/^-?(\d+\.?\d*|\.\d+)$/.test(s)) {
    value = Number(s);
  }
  if (value === null || !isFinite(value)) {
    return null;
  }
  return unitOfMeasure === CM
    ? mmToPx(value * 10)
    : value * CSS_PIXELS_PER_INCH;
}

/**
 * Formats a small error (e.g. a registration residual) without rounding it
 * away: 0.1 mm precision, or 1/64″ with "< 1/64″" below that.
 */
export function formatFineLength(px: number, format: LengthFormat): string {
  const inches = px / CSS_PIXELS_PER_INCH;
  switch (format) {
    case LengthFormat.MM:
    case LengthFormat.CM:
      return `${pxToMm(px).toFixed(1)} mm`;
    case LengthFormat.InchDecimal:
      return `${inches.toFixed(3)}″`;
    case LengthFormat.InchFraction:
      return Math.round(inches * 64) === 0
        ? "< 1/64″"
        : formatInchFraction(inches, 64);
  }
}

/**
 * A PDF length in points (1/72 in) as millimetres and inches, e.g.
 * "25.4 mm · 1″", shown next to the stitch overlap fields (C7).
 */
export function formatPointsAsLengths(pt: number): string {
  const inches = pt / 72;
  const mm = Math.round(inches * 25.4 * 10) / 10;
  return `${mm} mm · ${formatInchFraction(inches, 16)}`;
}
