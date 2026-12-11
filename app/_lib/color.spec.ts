import { describe, expect, test } from "@jest/globals";
import {
  contrastRatioHex,
  deltaE,
  hexToRgb,
  mixHex,
  adaptForPreview,
  perceivedOnFabric,
  projectedContrast,
  rgbToHex,
  simulateVision,
  suggestLineColors,
  Vision,
} from "@/_lib/color";

describe("hex parsing", () => {
  test("parses 3 and 6 digit colours", () => {
    expect(hexToRgb("#fff")).toEqual([1, 1, 1]);
    expect(rgbToHex(hexToRgb("#32cd32"))).toBe("#32cd32");
  });
  test("invalid colours become black", () => {
    expect(hexToRgb("red")).toEqual([0, 0, 0]);
  });
  test("mixes colours", () => {
    expect(mixHex("#000000", "#ffffff", 0.5)).toBe("#808080");
    expect(mixHex("#000000", "#ffffff", 2)).toBe("#ffffff");
  });
});

describe("contrast", () => {
  test("matches WCAG extremes", () => {
    expect(contrastRatioHex("#000", "#fff")).toBeCloseTo(21, 5);
    expect(contrastRatioHex("#777", "#777")).toBeCloseTo(1, 5);
  });
});

describe("colour-vision simulation", () => {
  test("keeps greys unchanged", () => {
    for (const v of [
      Vision.Protanopia,
      Vision.Deuteranopia,
      Vision.Tritanopia,
    ]) {
      const grey = simulateVision([0.5, 0.5, 0.5], v);
      grey.forEach((c) => expect(c).toBeCloseTo(0.5, 2));
    }
  });
  test("red and green collapse for deuteranopes", () => {
    const red = hexToRgb("#d62728");
    const green = hexToRgb("#2ca02c");
    const normal = deltaE(red, green);
    const deut = deltaE(
      simulateVision(red, Vision.Deuteranopia),
      simulateVision(green, Vision.Deuteranopia),
    );
    expect(deut).toBeLessThan(normal / 3);
  });
});

describe("projected light on fabric", () => {
  test("yellow light on navy is nearly invisible, white light is not", () => {
    const navy = hexToRgb("#1f2a4d");
    const yellow = perceivedOnFabric(navy, hexToRgb("#ffff00"));
    const white = perceivedOnFabric(navy, hexToRgb("#ffffff"));
    expect(rgbToHex(white)).not.toBe(rgbToHex(yellow));
    // white light reflects navy's blue; yellow light has no blue to reflect
    expect(white[2]).toBeGreaterThan(yellow[2]);
  });

  test("suggestions are sorted with the best contrast first", () => {
    const candidates = [
      { lineColor: "#ff0000", backgroundColor: "#000000" },
      { lineColor: "#ffffff", backgroundColor: "#000000" },
      { lineColor: "#000000", backgroundColor: "#000000" },
    ];
    const s = suggestLineColors("#1f2a4d", candidates);
    expect(s[0].lineColor).toBe("#ffffff");
    expect(s[s.length - 1].lineColor).toBe("#000000");
    expect(s[s.length - 1].contrast).toBeCloseTo(1, 5);
  });

  test("on red fabric, red light beats cyan light", () => {
    const s = suggestLineColors("#a31f24", [
      { lineColor: "#00ffff", backgroundColor: "#000000" },
      { lineColor: "#ff0000", backgroundColor: "#000000" },
    ]);
    expect(s[0].lineColor).toBe("#ff0000");
  });
});

describe("projection contrast and previews", () => {
  test("white light on navy gives usable contrast against black", () => {
    const navy = hexToRgb("#1f2a4d");
    const c = projectedContrast(
      perceivedOnFabric(navy, [1, 1, 1]),
      perceivedOnFabric(navy, [0, 0, 0]),
    );
    expect(c).toBeGreaterThan(2.5);
  });
  test("preview brightens dim scenes, keeping order", () => {
    const [a, b] = adaptForPreview([
      [0.3, 0.3, 0.5],
      [0.02, 0.02, 0.02],
    ]);
    expect(Math.max(...a)).toBeCloseTo(1, 5);
    expect(b[0]).toBeLessThan(a[0]);
  });
});
