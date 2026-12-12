import { describe, expect, test } from "@jest/globals";
import {
  biasGuideLines,
  continuousBiasLength,
  continuousBiasSquare,
  displayedAngle,
  lineAngle,
  lineAtAngle,
  netLength,
  pathLength,
  polylineLength,
  smoothCurve,
  tallyTotal,
} from "@/_lib/measure-geometry";
import { Line } from "@/_lib/interfaces/line";

describe("polyline", () => {
  test("length of segments", () => {
    expect(
      polylineLength([
        { x: 0, y: 0 },
        { x: 3, y: 4 },
        { x: 3, y: 10 },
      ]),
    ).toBe(11);
    expect(polylineLength([])).toBe(0);
    expect(polylineLength([{ x: 1, y: 1 }])).toBe(0);
  });

  test("smooth curve passes through the tapped points", () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 10, y: 5 },
      { x: 20, y: 0 },
    ];
    const curve = smoothCurve(pts, 8);
    expect(curve[0]).toEqual(pts[0]);
    expect(curve[8].x).toBeCloseTo(10);
    expect(curve[8].y).toBeCloseTo(5);
    expect(curve[curve.length - 1].x).toBeCloseTo(20);
    expect(curve[curve.length - 1].y).toBeCloseTo(0);
  });

  test("smooth length approximates a circle better than chords", () => {
    const r = 100;
    const pts = Array.from({ length: 7 }, (_, i) => {
      const a = (i / 6) * (Math.PI / 2);
      return { x: r * Math.cos(a), y: r * Math.sin(a) };
    });
    const exact = (Math.PI * r) / 2;
    const chords = pathLength(pts, false);
    const smooth = pathLength(pts, true);
    expect(Math.abs(smooth - exact)).toBeLessThan(Math.abs(chords - exact));
    expect(Math.abs(smooth - exact) / exact).toBeLessThan(0.002);
  });

  test("straight points give the same length either way", () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 5, y: 0 },
      { x: 12, y: 0 },
    ];
    expect(pathLength(pts, true)).toBeCloseTo(12);
  });
});

describe("netLength", () => {
  test("subtracts seam allowance at both ends and darts, then doubles", () => {
    const r = netLength(20, {
      seamAllowance: 0.625,
      seamAllowanceEnds: 2,
      dartIntakes: [1, 0.5],
      onFold: true,
    });
    expect(r.seamAllowance).toBe(1.25);
    expect(r.darts).toBe(1.5);
    expect(r.net).toBe((20 - 1.25 - 1.5) * 2);
  });
  test("no options", () => {
    expect(
      netLength(7, {
        seamAllowance: 1,
        seamAllowanceEnds: 0,
        dartIntakes: [],
        onFold: false,
      }).net,
    ).toBe(7);
  });
  test("clamps ends", () => {
    expect(
      netLength(7, {
        seamAllowance: 1,
        seamAllowanceEnds: 5,
        dartIntakes: [],
        onFold: false,
      }).net,
    ).toBe(5);
  });
  test("tally", () => {
    expect(
      tallyTotal([
        { id: 1, label: "front", value: 14.5 },
        { id: 2, label: "back", value: 15.25 },
      ]),
    ).toBe(29.75);
  });
});

describe("angles", () => {
  test("line at angle relative to horizontal", () => {
    const l = lineAtAngle({ x: 1, y: 1 }, 0, 45);
    expect(l[0]).toEqual({ x: 1, y: 1 });
    // Counter-clockwise on screen = negative y.
    expect(lineAngle(l)).toBeCloseTo(-Math.PI / 4);
    expect(displayedAngle(l, 0)).toBeCloseTo(45);
  });
  test("relative to a reference", () => {
    const ref = Math.PI / 2;
    const l = lineAtAngle({ x: 0, y: 0 }, ref, 30);
    expect(displayedAngle(l, ref)).toBeCloseTo(30);
    expect(displayedAngle(l, 0)).toBeCloseTo(300);
  });
});

describe("bias guides", () => {
  const ref: Line = [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
  ];
  const bounds = { minX: -10, minY: -10, maxX: 10, maxY: 10 };
  test("lines are at 45° and evenly spaced", () => {
    const lines = biasGuideLines(ref, 2, bounds, "plus");
    expect(lines.length).toBeGreaterThan(5);
    for (const l of lines) {
      expect(Math.abs(Math.tan(lineAngle(l)))).toBeCloseTo(1);
    }
    // Distance between neighbouring parallel lines is the spacing.
    const n = { x: -Math.SQRT1_2, y: Math.SQRT1_2 };
    const offsets = lines.map((l) => l[0].x * n.x + l[0].y * n.y);
    for (let i = 1; i < offsets.length; i++) {
      expect(offsets[i] - offsets[i - 1]).toBeCloseTo(2);
    }
    // One guide goes through the reference origin.
    expect(offsets.some((o) => Math.abs(o) < 1e-9)).toBe(true);
  });
  test("both directions doubles the guides", () => {
    expect(biasGuideLines(ref, 2, bounds, "both").length).toBe(
      2 * biasGuideLines(ref, 2, bounds, "plus").length,
    );
  });
  test("invalid spacing or too dense", () => {
    expect(biasGuideLines(ref, 0, bounds)).toEqual([]);
    expect(biasGuideLines(ref, 0.001, bounds)).toEqual([]);
  });
});

describe("continuous bias", () => {
  test("square from strip width and length", () => {
    expect(continuousBiasSquare(2, 200)).toBe(20);
    expect(continuousBiasSquare(0, 200)).toBeNull();
  });
  test("length from square", () => {
    expect(continuousBiasLength(20, 2)).toBe(200);
    expect(continuousBiasLength(20, 0)).toBeNull();
  });
});
