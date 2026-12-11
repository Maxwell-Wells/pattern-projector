import Matrix from "ml-matrix";
import {
  checkGridLines,
  clampSquareCenter,
  cornerSquareCenter,
  defaultSquareSize,
  dragKit,
  edgeCheckCenters,
  getDefaultTestKitSettings,
  getSquareSize,
  hitTestKit,
  KitCorner,
  normalizeTestKitSettings,
  rulerGeometry,
  rulerTicks,
  testSquareGeometry,
} from "@/_lib/test-kit";
import { CM, IN } from "@/_lib/unit";
import {
  getPerspectiveTransformFromPoints,
  transformPoint,
} from "@/_lib/geometry";

describe("test square", () => {
  it("defaults to 10 cm or 4 in", () => {
    expect(defaultSquareSize(CM)).toBe(10);
    expect(defaultSquareSize(IN)).toBe(4);
    const s = getDefaultTestKitSettings(CM, 60, 40);
    expect(getSquareSize(s)).toBe(10);
    expect(getSquareSize({ ...s, customSquareSize: 7.5 })).toBe(7.5);
    expect(getSquareSize({ ...s, customSquareSize: -1 })).toBe(10);
  });

  it("has exact outline, crosshairs and diagonals", () => {
    const g = testSquareGeometry({ x: 10, y: 20 }, 4, IN);
    expect(g.outline).toEqual([
      { x: 8, y: 18 },
      { x: 12, y: 18 },
      { x: 12, y: 22 },
      { x: 8, y: 22 },
    ]);
    expect(g.crosshairs[0]).toEqual([
      { x: 8, y: 20 },
      { x: 12, y: 20 },
    ]);
    expect(g.diagonals[0]).toEqual([
      { x: 8, y: 18 },
      { x: 12, y: 22 },
    ]);
    expect(g.diagonalLength).toBeCloseTo(5.656854, 5);
    // 1/2 in ticks inside a 4 in square: 7 positions on each crosshair.
    expect(g.ticks.length).toBe(14);
  });

  it("uses 1 cm crosshair ticks in cm", () => {
    const g = testSquareGeometry({ x: 50, y: 50 }, 10, CM);
    expect(g.ticks.length).toBe(18);
    expect(g.ticks[0][0].x).toBeCloseTo(46);
  });

  it("is exact under the calibration transform", () => {
    // A keystoned calibration of a 24x16 in area.
    const points = [
      { x: 100, y: 80 },
      { x: 1800, y: 120 },
      { x: 1700, y: 1000 },
      { x: 150, y: 950 },
    ];
    const m = getPerspectiveTransformFromPoints(points, 24, 16, 1, false);
    const inv = getPerspectiveTransformFromPoints(points, 24, 16, 1, true);
    const g = testSquareGeometry(
      cornerSquareCenter(KitCorner.BottomRight, 4, 24, 16),
      4,
      IN,
    );
    // Map corners to screen and back: measured size must be exactly 4 in.
    const back = g.outline.map((p) =>
      transformPoint(transformPoint(p, m), inv),
    );
    expect(back[1].x - back[0].x).toBeCloseTo(4, 9);
    expect(back[3].y - back[0].y).toBeCloseTo(4, 9);
    // Calibration corners map to the clicked points.
    const c = transformPoint({ x: 24, y: 16 }, m);
    expect(c.x).toBeCloseTo(1700, 6);
    expect(c.y).toBeCloseTo(1000, 6);
    expect(m).toBeInstanceOf(Matrix);
  });
});

describe("placement", () => {
  it("places squares flush in corners", () => {
    expect(cornerSquareCenter(KitCorner.TopLeft, 4, 24, 16)).toEqual({
      x: 2,
      y: 2,
    });
    expect(cornerSquareCenter(KitCorner.BottomRight, 4, 24, 16)).toEqual({
      x: 22,
      y: 14,
    });
    expect(cornerSquareCenter(KitCorner.Center, 4, 24, 16)).toEqual({
      x: 12,
      y: 8,
    });
  });

  it("edge check places four corners and the centre", () => {
    const c = edgeCheckCenters(10, 90, 60);
    expect(c).toHaveLength(5);
    expect(c).toContainEqual({ x: 5, y: 5 });
    expect(c).toContainEqual({ x: 85, y: 55 });
    expect(c).toContainEqual({ x: 45, y: 30 });
  });

  it("centres squares larger than the area", () => {
    expect(clampSquareCenter({ x: 0, y: 0 }, 20, 10, 30)).toEqual({
      x: 5,
      y: 10,
    });
  });
});

describe("rulers", () => {
  it("has mm ticks with cm labels", () => {
    const ticks = rulerTicks(2, CM);
    expect(ticks).toHaveLength(21);
    expect(ticks[0]).toEqual({ position: 0, level: 3, label: 0 });
    expect(ticks[5].level).toBe(2);
    expect(ticks[1].level).toBe(1);
    expect(ticks[10]).toEqual({ position: 1, level: 3, label: 1 });
    expect(ticks[20].position).toBe(2);
  });

  it("has 1/8 in ticks with inch labels", () => {
    const ticks = rulerTicks(1, IN);
    expect(ticks.map((t) => t.level)).toEqual([3, 0, 1, 0, 2, 0, 1, 0, 3]);
    expect(ticks[8].label).toBe(1);
    expect(ticks[3].position).toBe(0.375);
  });

  it("has no accumulated error on long rulers", () => {
    const ticks = rulerTicks(150, CM);
    expect(ticks).toHaveLength(1501);
    expect(ticks[1500].position).toBe(150);
    expect(ticks[733].position).toBe(73.3);
  });

  it("spans the full calibration width and height", () => {
    const h = rulerGeometry("horizontal", 3, 24, 16, IN);
    expect(h.baseline).toEqual([
      { x: 0, y: 3 },
      { x: 24, y: 3 },
    ]);
    expect(h.ticks).toHaveLength(24 * 8 + 1);
    // Ticks point down from a ruler in the top half.
    expect(h.ticks[0].line[1].y).toBeGreaterThan(3);
    const v = rulerGeometry("vertical", 20, 24, 16, IN);
    expect(v.baseline).toEqual([
      { x: 20, y: 0 },
      { x: 20, y: 16 },
    ]);
    // Ticks point left from a ruler in the right half.
    expect(v.ticks[0].line[1].x).toBeLessThan(20);
  });
});

describe("check grid", () => {
  it("draws lines at multiples of the spacing", () => {
    const lines = checkGridLines(24, 16, 4);
    expect(lines).toHaveLength(7 + 5);
    expect(lines[6][0].x).toBe(24);
  });
  it("rejects bad spacing", () => {
    expect(checkGridLines(24, 16, 0)).toEqual([]);
    expect(checkGridLines(24, 16, 0.001)).toEqual([]);
  });
});

describe("dragging", () => {
  const base = getDefaultTestKitSettings(IN, 24, 16);
  it("hits squares, then rulers", () => {
    const s = { ...base, squares: [{ x: 12, y: 8 }], rulerY: 14, rulerX: 3 };
    expect(hitTestKit(s, { x: 13, y: 9 }, 24, 16, 0.1)).toEqual({
      kind: "square",
      index: 0,
    });
    expect(hitTestKit(s, { x: 20, y: 14.1 }, 24, 16, 0.1)).toEqual({
      kind: "horizontalRuler",
    });
    expect(hitTestKit(s, { x: 3.1, y: 2 }, 24, 16, 0.1)).toEqual({
      kind: "verticalRuler",
    });
    expect(hitTestKit(s, { x: 20, y: 2 }, 24, 16, 0.1)).toBeNull();
    expect(
      hitTestKit({ ...s, rulers: false }, { x: 20, y: 14 }, 24, 16, 0.1),
    ).toBeNull();
  });

  it("moves, snaps and clamps squares", () => {
    const s = { ...base, squares: [{ x: 12, y: 8 }] };
    const moved = dragKit(
      s,
      { kind: "square", index: 0 },
      { x: 1.1, y: -0.3 },
      24,
      16,
    );
    expect(moved.squares[0]).toEqual({ x: 13, y: 7.75 });
    const clamped = dragKit(
      s,
      { kind: "square", index: 0 },
      { x: 100, y: 100 },
      24,
      16,
    );
    expect(clamped.squares[0]).toEqual({ x: 22, y: 14 });
    expect(s.squares[0]).toEqual({ x: 12, y: 8 });
  });

  it("moves rulers along one axis", () => {
    const s = dragKit(
      base,
      { kind: "horizontalRuler" },
      { x: 5, y: 100 },
      24,
      16,
    );
    expect(s.rulerY).toBe(16);
    expect(s.rulerX).toBe(base.rulerX);
  });
});

describe("normalize", () => {
  it("resets settings saved in another unit", () => {
    const s = normalizeTestKitSettings(
      { ...getDefaultTestKitSettings(IN, 24, 16), customSquareSize: 3 },
      CM,
      60,
      40,
    );
    expect(s.unit).toBe(CM);
    expect(s.customSquareSize).toBeNull();
  });
  it("clamps positions to the calibrated area", () => {
    const s = normalizeTestKitSettings(
      {
        unit: IN,
        customSquareSize: 2,
        squares: [{ x: 100, y: -5 }, { x: "a" }],
        rulers: false,
        rulerX: 99,
        rulerY: 3,
        grid: true,
        gridSpacing: 1,
      },
      IN,
      24,
      16,
    );
    expect(s.squares).toEqual([{ x: 23, y: 1 }]);
    expect(s.rulerX).toBe(24);
    expect(s.rulers).toBe(false);
    expect(s.grid).toBe(true);
  });
  it("handles garbage", () => {
    expect(normalizeTestKitSettings(null, IN, 24, 16)).toEqual(
      getDefaultTestKitSettings(IN, 24, 16),
    );
  });
});
