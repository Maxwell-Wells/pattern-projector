import { describe, expect, it } from "@jest/globals";
import {
  cmToUnit,
  getDefaultReachZoneSettings,
  getReachZoneGridRect,
  getReachZoneRect,
  getWorkingCenter,
  parseReachZoneSettings,
  rectCenter,
  unitToCm,
} from "@/_lib/reach-zone";
import { CM, IN } from "@/_lib/unit";

describe("getReachZoneRect", () => {
  it("makes a band along the bottom edge", () => {
    expect(getReachZoneRect(100, 80, "bottom", 30)).toEqual({
      x: 0,
      y: 50,
      width: 100,
      height: 30,
    });
  });

  it("makes a band along the top edge", () => {
    expect(getReachZoneRect(100, 80, "top", 30)).toEqual({
      x: 0,
      y: 0,
      width: 100,
      height: 30,
    });
  });

  it("makes a band along the left and right edges", () => {
    expect(getReachZoneRect(100, 80, "left", 30)).toEqual({
      x: 0,
      y: 0,
      width: 30,
      height: 80,
    });
    expect(getReachZoneRect(100, 80, "right", 30)).toEqual({
      x: 70,
      y: 0,
      width: 30,
      height: 80,
    });
  });

  it("clamps a zone deeper than the table to the whole table", () => {
    expect(getReachZoneRect(100, 80, "bottom", 500)).toEqual({
      x: 0,
      y: 0,
      width: 100,
      height: 80,
    });
    expect(getReachZoneRect(100, 80, "right", 500)).toEqual({
      x: 0,
      y: 0,
      width: 100,
      height: 80,
    });
  });

  it("treats negative depth as an empty band on the edge", () => {
    expect(getReachZoneRect(100, 80, "bottom", -5)).toEqual({
      x: 0,
      y: 80,
      width: 100,
      height: 0,
    });
  });
});

describe("rectCenter", () => {
  it("returns the middle of a rectangle", () => {
    expect(rectCenter({ x: 10, y: 20, width: 40, height: 10 })).toEqual({
      x: 30,
      y: 25,
    });
  });
});

describe("unit conversion", () => {
  it("converts cm to the calibration unit and back", () => {
    expect(cmToUnit(60, CM)).toBe(60);
    expect(cmToUnit(2.54, IN)).toBeCloseTo(1);
    expect(unitToCm(10, IN)).toBeCloseTo(25.4);
    expect(unitToCm(10, CM)).toBe(10);
  });
});

describe("getWorkingCenter", () => {
  const off = getDefaultReachZoneSettings();
  const on = { ...off, enabled: true, edge: "bottom" as const, depthCm: 60 };

  it("is the calibration grid centre when the reach zone is off", () => {
    // 24 x 16 inches at 96 px/in
    expect(getWorkingCenter(24, 16, IN, off)).toEqual({ x: 1152, y: 768 });
  });

  it("is the middle of a 60 cm band nearest the bottom edge", () => {
    // 90 x 120 cm table, band covers y in [60, 120] cm, centre y = 90 cm
    const c = getWorkingCenter(120, 90, CM, on);
    const pxPerCm = 96 / 2.54;
    expect(c.x).toBeCloseTo(60 * pxPerCm);
    expect(c.y).toBeCloseTo(60 * pxPerCm);
  });

  it("works in inches", () => {
    // 36 x 24 in grid, 30 cm band at the top: 30/2.54 in deep
    const depthIn = 30 / 2.54;
    const c = getWorkingCenter(36, 24, IN, { ...on, edge: "top", depthCm: 30 });
    expect(c.x).toBeCloseTo(18 * 96);
    expect(c.y).toBeCloseTo((depthIn / 2) * 96);
  });

  it("falls back to the table centre when the band covers the table", () => {
    const c = getWorkingCenter(24, 16, IN, { ...on, depthCm: 500 });
    expect(c.x).toBeCloseTo(1152);
    expect(c.y).toBeCloseTo(768);
  });

  it("uses the near side for a left-edge zone", () => {
    const c = getWorkingCenter(100, 50, CM, {
      ...on,
      edge: "left",
      depthCm: 40,
    });
    const pxPerCm = 96 / 2.54;
    expect(c.x).toBeCloseTo(20 * pxPerCm);
    expect(c.y).toBeCloseTo(25 * pxPerCm);
  });
});

describe("getReachZoneGridRect", () => {
  it("is null when disabled", () => {
    expect(
      getReachZoneGridRect(10, 10, CM, getDefaultReachZoneSettings()),
    ).toBeNull();
  });
});

describe("parseReachZoneSettings", () => {
  it("returns defaults for garbage", () => {
    expect(parseReachZoneSettings(null)).toEqual(getDefaultReachZoneSettings());
    expect(parseReachZoneSettings("x")).toEqual(getDefaultReachZoneSettings());
  });

  it("keeps valid values and fixes invalid ones", () => {
    expect(
      parseReachZoneSettings({
        enabled: true,
        edge: "diagonal",
        depthCm: 1,
        showGuide: false,
      }),
    ).toEqual({ enabled: true, edge: "bottom", depthCm: 5, showGuide: false });
    expect(parseReachZoneSettings({ edge: "left", depthCm: 70 })).toEqual({
      ...getDefaultReachZoneSettings(),
      edge: "left",
      depthCm: 70,
    });
  });
});
