import {
  correctionInPatternPixels,
  fitSimilarity,
  getDefaultThicknessSettings,
  getThicknessCorrection,
  lensHeightFromMeasurement,
  reRegisterCalibration,
  screenToTable,
  tableToScreen,
  thicknessCompensationScale,
  thicknessShrinkFactor,
  thicknessUnitToCalibrationUnit,
  validateThickness,
} from "@/_lib/calibration-corrections";
import { transformPoint } from "@/_lib/geometry";
import { Point } from "@/_lib/point";

function close(a: Point, b: Point, digits = 6) {
  expect(a.x).toBeCloseTo(b.x, digits);
  expect(a.y).toBeCloseTo(b.y, digits);
}

describe("thickness compensation", () => {
  it("computes shrink and compensation factors", () => {
    expect(thicknessShrinkFactor(1000, 10)).toBeCloseTo(0.99);
    expect(thicknessCompensationScale(1000, 10)).toBeCloseTo(1000 / 990);
    expect(thicknessCompensationScale(1000, 0)).toBe(1);
  });

  it("validates input", () => {
    expect(validateThickness(0, 5)).toBe("lensHeightMissing");
    expect(validateThickness(1000, -1)).toBe("thicknessNegative");
    expect(validateThickness(1000, 600)).toBe("thicknessTooLarge");
    expect(validateThickness(1000, 20)).toBeNull();
    expect(thicknessShrinkFactor(0, 5)).toBe(1);
  });

  it("is identity when disabled or invalid", () => {
    const s = { ...getDefaultThicknessSettings("CM"), lensHeight: 1000 };
    const c = getThicknessCorrection(s, { x: 5, y: 5 });
    expect(c.active).toBe(false);
    expect(c.factor).toBe(1);
    const bad = getThicknessCorrection(
      { ...s, enabled: true, lensHeight: 0, materialThickness: 5 },
      { x: 5, y: 5 },
    );
    expect(bad.active).toBe(false);
    expect(bad.error).toBe("lensHeightMissing");
  });

  it("scales about the grid centre by default and keeps the centre fixed", () => {
    const s = {
      ...getDefaultThicknessSettings("CM"),
      enabled: true,
      lensHeight: 1200,
      materialThickness: 20,
    };
    const center = { x: 30, y: 20 };
    const c = getThicknessCorrection(s, center);
    expect(c.active).toBe(true);
    expect(c.factor).toBeCloseTo(1200 / 1180);
    close(transformPoint(center, c.matrix), center);
    // A point 10 units right of centre lands 10 * factor right of centre on the
    // calibration plane; on top of the material it shrinks back by (h-t)/h.
    const p = transformPoint({ x: 40, y: 20 }, c.matrix);
    expect(p.x - 30).toBeCloseTo(10 * c.factor);
    expect((p.x - 30) * thicknessShrinkFactor(1200, 20)).toBeCloseTo(10);
  });

  it("uses a user-set centre", () => {
    const s = {
      ...getDefaultThicknessSettings("CM"),
      enabled: true,
      lensHeight: 100,
      materialThickness: 10,
      center: { x: 0, y: 0 },
    };
    const c = getThicknessCorrection(s, { x: 30, y: 20 });
    close(transformPoint({ x: 9, y: 0 }, c.matrix), { x: 10, y: 0 });
  });

  it("converts the correction to pattern pixels", () => {
    const s = {
      ...getDefaultThicknessSettings("IN"),
      enabled: true,
      lensHeight: 50,
      materialThickness: 5,
    };
    const c = getThicknessCorrection(s, { x: 1, y: 1 });
    const m = correctionInPatternPixels(c.matrix, 96);
    close(transformPoint({ x: 96, y: 96 }, m), { x: 96, y: 96 });
    close(transformPoint({ x: 96 + 90, y: 96 }, m), { x: 96 + 100, y: 96 });
  });

  it("derives lens height from a two-level measurement", () => {
    // h = 1000, d = 50: a 100 mm line becomes 95 mm on top of the object.
    expect(lensHeightFromMeasurement(50, 100, 95)).toBeCloseTo(1000);
    expect(lensHeightFromMeasurement(50, 100, 100)).toBeNull();
    expect(lensHeightFromMeasurement(0, 100, 95)).toBeNull();
  });

  it("converts thickness units", () => {
    expect(thicknessUnitToCalibrationUnit(10, "MM", "CM")).toBeCloseTo(1);
    expect(thicknessUnitToCalibrationUnit(25.4, "MM", "IN")).toBeCloseTo(1);
    expect(thicknessUnitToCalibrationUnit(1, "IN", "CM")).toBeCloseTo(2.54);
  });
});

describe("fitSimilarity", () => {
  const src = [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 10, y: 5 },
    { x: 0, y: 5 },
  ];
  function move(p: Point, deg: number, s: number, t: Point): Point {
    const r = (deg * Math.PI) / 180;
    return {
      x: s * (Math.cos(r) * p.x - Math.sin(r) * p.y) + t.x,
      y: s * (Math.sin(r) * p.x + Math.cos(r) * p.y) + t.y,
    };
  }

  it("recovers translation from one point", () => {
    const fit = fitSimilarity([{ x: 1, y: 2 }], [{ x: 1.5, y: 1 }], true);
    expect(fit.tx).toBeCloseTo(0.5);
    expect(fit.ty).toBeCloseTo(-1);
    expect(fit.scale).toBe(1);
    expect(fit.rotationDeg).toBe(0);
  });

  it("recovers rotation and translation from two points", () => {
    const dst = src.slice(0, 2).map((p) => move(p, 2, 1, { x: 0.3, y: -0.2 }));
    const fit = fitSimilarity(src.slice(0, 2), dst, false);
    expect(fit.rotationDeg).toBeCloseTo(2);
    expect(fit.scale).toBeCloseTo(1);
    expect(fit.rms).toBeCloseTo(0);
  });

  it("only fits scale when allowed", () => {
    const dst = src.map((p) => move(p, -1, 1.01, { x: 1, y: 1 }));
    const withScale = fitSimilarity(src, dst, true);
    expect(withScale.scale).toBeCloseTo(1.01);
    expect(withScale.rotationDeg).toBeCloseTo(-1);
    expect(withScale.maxResidual).toBeCloseTo(0);
    const noScale = fitSimilarity(src, dst, false);
    expect(noScale.scale).toBeCloseTo(1);
    expect(noScale.rms).toBeGreaterThan(0.01);
  });

  it("rejects mismatched input", () => {
    expect(() => fitSimilarity([], [], true)).toThrow();
  });
});

describe("reRegisterCalibration", () => {
  const points = [
    { x: 100, y: 80 },
    { x: 900, y: 90 },
    { x: 880, y: 620 },
    { x: 110, y: 600 },
  ];
  const width = 60;
  const height = 40;

  it("round trips between table and screen", () => {
    const p = { x: 12.5, y: 33 };
    close(
      screenToTable(
        tableToScreen(p, points, width, height),
        points,
        width,
        height,
      ),
      p,
    );
  });

  it("is a no-op when nothing moved", () => {
    const marks = [
      { x: 2, y: 2 },
      { x: 58, y: 38 },
    ];
    const r = reRegisterCalibration(points, width, height, marks, marks, true);
    r.points.forEach((p, i) => close(p, points[i], 4));
  });

  it("moves the calibration with the table", () => {
    // Table shifted 1 unit right and rotated 0.5 degrees.
    const r0 = (0.5 * Math.PI) / 180;
    const T = (p: Point) => ({
      x: Math.cos(r0) * p.x - Math.sin(r0) * p.y + 1,
      y: Math.sin(r0) * p.x + Math.cos(r0) * p.y,
    });
    const marks = [
      { x: 2, y: 2 },
      { x: 58, y: 38 },
      { x: 58, y: 2 },
    ];
    const observed = marks.map(T);
    const r = reRegisterCalibration(
      points,
      width,
      height,
      marks,
      observed,
      false,
    );
    expect(r.fit.rotationDeg).toBeCloseTo(0.5);
    // Each mark, seen through the new calibration, lands where the dot is now.
    marks.forEach((m, i) => {
      close(
        tableToScreen(m, r.points, width, height),
        tableToScreen(observed[i], points, width, height),
        4,
      );
    });
  });
});
