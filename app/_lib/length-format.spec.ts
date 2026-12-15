import { describe, expect, it } from "@jest/globals";
import {
  LengthFormat,
  formatFineLength,
  formatInchFraction,
  formatPointsAsLengths,
  formatLength,
  mmToPx,
  parseLength,
  pxToUnitString,
} from "./length-format";
import { CM, IN } from "./unit";

describe("formatLength", () => {
  it("formats mm and cm", () => {
    expect(formatLength(mmToPx(12.34), LengthFormat.MM)).toBe("12.3 mm");
    expect(formatLength(mmToPx(500), LengthFormat.CM)).toBe("50.00 cm");
  });
  it("formats inch fractions", () => {
    expect(formatLength(96 * 1.625, LengthFormat.InchFraction)).toBe("1 5/8″");
    expect(formatLength(96 * 0.25, LengthFormat.InchFraction)).toBe("1/4″");
    expect(formatLength(96 * 2, LengthFormat.InchFraction)).toBe("2″");
    expect(formatLength(96 * 1.5, LengthFormat.InchDecimal)).toBe("1.500″");
  });
  it("rounds fractions to the nearest 1/16", () => {
    expect(formatInchFraction(0.03)).toBe("0″");
    expect(formatInchFraction(0.97)).toBe("1″");
    expect(formatInchFraction(1.0625)).toBe("1 1/16″");
    expect(formatInchFraction(-0.5)).toBe("-1/2″");
    expect(formatInchFraction(0.5, 32)).toBe("1/2″");
  });
});

describe("parseLength", () => {
  it("parses centimetres", () => {
    expect(parseLength("50", CM)).toBeCloseTo(mmToPx(500));
    expect(parseLength("2,5", CM)).toBeCloseTo(mmToPx(25));
  });
  it("parses inches with fractions", () => {
    expect(parseLength("1 5/8", IN)).toBeCloseTo(156);
    expect(parseLength("1-5/8", IN)).toBeCloseTo(156);
    expect(parseLength("5/8", IN)).toBeCloseTo(60);
    expect(parseLength("20", IN)).toBeCloseTo(1920);
    expect(parseLength(".5", IN)).toBeCloseTo(48);
  });
  it("rejects garbage", () => {
    expect(parseLength("", IN)).toBeNull();
    expect(parseLength("abc", IN)).toBeNull();
    expect(parseLength("1/0", IN)).toBeNull();
  });
  it("round trips through pxToUnitString", () => {
    expect(pxToUnitString(mmToPx(500), CM)).toBe("50");
    expect(pxToUnitString(156, IN)).toBe("1.625");
  });
});

describe("formatFineLength", () => {
  it("doesn't round small residuals to zero", () => {
    expect(formatFineLength(mmToPx(0.04), LengthFormat.InchFraction)).toBe(
      "< 1/64″",
    );
    expect(formatFineLength(96 / 32, LengthFormat.InchFraction)).toBe("1/32″");
    expect(formatFineLength(mmToPx(0.34), LengthFormat.CM)).toBe("0.3 mm");
  });
});

describe("formatPointsAsLengths", () => {
  it("shows a stitch overlap in mm and inches", () => {
    expect(formatPointsAsLengths(72)).toBe("25.4 mm · 1″");
    expect(formatPointsAsLengths(36)).toBe("12.7 mm · 1/2″");
    expect(formatPointsAsLengths(70.87)).toBe("25 mm · 1″");
    expect(formatPointsAsLengths(0)).toBe("0 mm · 0″");
  });
});
