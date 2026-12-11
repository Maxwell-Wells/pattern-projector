import { describe, expect, test } from "@jest/globals";
import {
  convertLength,
  formatFraction,
  formatInches,
  formatLength,
  getDefaultUnitPreferences,
  parseInches,
  parseLength,
  parseLengthAs,
  parseLengthList,
  sanitizeLengthInput,
  sanitizeUnitPreferences,
} from "@/_lib/measure-units";
import { CM, IN } from "@/_lib/unit";

describe("formatFraction", () => {
  test.each([
    [0, 16, "0"],
    [0.625, 16, "5/8"],
    [1.375, 16, "1 3/8"],
    [24.5, 16, "24 1/2"],
    [0.0625, 16, "1/16"],
    [0.03, 16, "0"],
    [0.999, 16, "1"],
    [1.03125, 32, "1 1/32"],
    [1.03125, 8, "1"],
    [2.2, 8, "2 1/4"],
    [-1.375, 16, "-1 3/8"],
    [-0.01, 16, "0"],
  ])("%p at 1/%p -> %p", (value, denominator, expected) => {
    expect(formatFraction(value, denominator)).toBe(expected);
  });
});

describe("formatInches", () => {
  test("fractions", () => {
    expect(formatInches(0.625, "16")).toBe('5/8"');
    expect(formatInches(0.625, "8", false)).toBe("5/8");
  });
  test("decimal", () => {
    expect(formatInches(0.625, "decimal")).toBe('0.625"');
    expect(formatInches(24, "decimal")).toBe('24"');
    expect(formatInches(1.23456, "decimal")).toBe('1.235"');
  });
});

describe("formatLength", () => {
  const prefs = getDefaultUnitPreferences();
  test("imperial", () => {
    expect(formatLength(1.375, IN, prefs)).toBe('1 3/8"');
  });
  test("metric cm", () => {
    expect(formatLength(1, CM, prefs)).toBe("2.54 cm");
    expect(formatLength(10 / 2.54, CM, prefs)).toBe("10 cm");
  });
  test("metric mm", () => {
    expect(formatLength(1, CM, { ...prefs, metricUnit: "mm" })).toBe(
      "25.4 mm",
    );
    expect(formatLength(15 / 25.4, CM, { ...prefs, metricUnit: "mm" })).toBe(
      "15 mm",
    );
  });
});

describe("parseLength", () => {
  test.each([
    ["5/8", 0.625],
    ["1 3/8", 1.375],
    ["1-3/8", 1.375],
    ["24 1/2", 24.5],
    ["0.625", 0.625],
    [".5", 0.5],
    ["24", 24],
    ["  1  1/4 ", 1.25],
    ["1⅜", 1.375],
    ['5/8"', 0.625],
    ["5/8 in", 0.625],
  ])("%p -> %p in", (input, expected) => {
    expect(parseLength(input, "in")).toEqual({ value: expected, unit: "in" });
  });

  test("metric suffixes and decimal comma", () => {
    expect(parseLength("1.5cm", "in")).toEqual({ value: 1.5, unit: "cm" });
    expect(parseLength("15mm", "in")).toEqual({ value: 15, unit: "mm" });
    expect(parseLength("1,5", "cm")).toEqual({ value: 1.5, unit: "cm" });
  });

  test.each(["", "abc", "1/0", "-1", "1 2", "1/2/3", "cm", "1..2"])(
    "%p is invalid",
    (input) => {
      expect(parseLength(input, "in")).toBeNull();
    },
  );
});

describe("conversions", () => {
  test("convertLength", () => {
    expect(convertLength(1, "in", "cm")).toBeCloseTo(2.54);
    expect(convertLength(10, "mm", "cm")).toBeCloseTo(1);
    expect(convertLength(60, "cm", "cm")).toBe(60);
  });
  test("parseLengthAs keeps typed unit exactly when no conversion", () => {
    expect(parseLengthAs("60", "cm", "cm")).toBe(60);
    expect(parseLengthAs("1 in", "cm", "cm")).toBeCloseTo(2.54);
  });
  test("parseInches", () => {
    expect(parseInches("2.54", "cm")).toBeCloseTo(1);
    expect(parseInches("5/8", "in")).toBe(0.625);
  });
});

describe("parseLengthList", () => {
  test("sums various entries", () => {
    const values = parseLengthList("1/2 + 5/8; 1 1/4", "in");
    expect(values).toEqual([0.5, 0.625, 1.25]);
  });
  test("empty", () => {
    expect(parseLengthList("  ", "in")).toEqual([]);
  });
  test("invalid entry", () => {
    expect(parseLengthList("1/2 + x", "in")).toBeNull();
  });
  test("metric", () => {
    const values = parseLengthList("1 cm + 5mm", "cm");
    expect(values?.[0]).toBeCloseTo(1 / 2.54);
    expect(values?.[1]).toBeCloseTo(0.5 / 2.54);
  });
});

describe("sanitize", () => {
  test("sanitizeLengthInput", () => {
    expect(sanitizeLengthInput("24  1/2abc")).toBe("24 1/2");
    expect(sanitizeLengthInput("1.5")).toBe("1.5");
  });
  test("sanitizeUnitPreferences", () => {
    expect(sanitizeUnitPreferences(null)).toEqual(getDefaultUnitPreferences());
    expect(
      sanitizeUnitPreferences({ imperialPrecision: "32", metricUnit: "mm" }),
    ).toEqual({ imperialPrecision: "32", metricUnit: "mm" });
    expect(
      sanitizeUnitPreferences({ imperialPrecision: "7", metricUnit: "km" }),
    ).toEqual(getDefaultUnitPreferences());
  });
});
