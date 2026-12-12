import { describe, expect, it } from "@jest/globals";
import { createShapePiece } from "../pieces/create";
import { Material } from "../pieces/model";
import { PT_PER_INCH } from "../pieces/shapes";
import {
  cutIdentical,
  flyingGeeseUnit,
  formatInches,
  formatLength,
  fussyWindowPiece,
  hstUnit,
  pieceCutItems,
  piecesFromCuts,
  qstUnit,
  squareUnit,
  stripLength,
  stripSetUnit,
  subCutsPerStrip,
  yardage,
} from "./quilting";

const IN = PT_PER_INCH;

describe("formatting", () => {
  it("writes inches in eighths", () => {
    expect(formatInches(2.5)).toBe('2 1/2"');
    expect(formatInches(4.875)).toBe('4 7/8"');
    expect(formatInches(0.25)).toBe('1/4"');
    expect(formatInches(3)).toBe('3"');
    expect(formatInches(2.99)).toBe('3"');
  });
  it("writes centimetres to 1 decimal", () => {
    expect(formatLength(72 / 2.54, "cm")).toBe("1 cm");
    expect(formatLength(IN, "in")).toBe('1"');
  });
});

describe("unit maths with a 1/4 in allowance", () => {
  it("squares: finished + 1/2", () => {
    const p = squareUnit({ finished: 2 * IN, count: 9 });
    expect(p.cuts[0].width).toBeCloseTo(2.5 * IN, 9);
    expect(p.cuts[0].quantity).toBe(9);
  });
  it("HST: finished + 7/8, two per square", () => {
    const p = hstUnit({
      finished: 3 * IN,
      count: 8,
      fabricA: "Red",
      fabricB: "White",
    });
    expect(p.cuts).toHaveLength(2);
    expect(p.cuts[0].width / IN).toBeCloseTo(3.875, 9);
    expect(p.cuts[0].quantity).toBe(4);
    expect(p.cuts[1].fabric).toBe("White");
    expect(p.yields).toBe(8);
    expect(hstUnit({ finished: IN, count: 7 }).cuts[0].quantity).toBe(4);
    const trim = p.steps.find((s) => s.key === "trim")!;
    expect(trim.values.size).toBe('3 1/2"');
  });
  it("QST: finished + 1 1/4, four per square", () => {
    const p = qstUnit({ finished: 4 * IN, count: 9 });
    expect(p.cuts[0].width / IN).toBeCloseTo(5.25, 9);
    expect(p.cuts[0].quantity).toBe(3);
    expect(p.yields).toBe(12);
  });
  it("flying geese: rectangle + two squares", () => {
    const p = flyingGeeseUnit({ finishedHeight: 2 * IN, count: 6 });
    expect(p.cuts[0].width / IN).toBeCloseTo(4.5, 9);
    expect(p.cuts[0].height / IN).toBeCloseTo(2.5, 9);
    expect(p.cuts[1].quantity).toBe(12);
    expect(p.cuts[1].width / IN).toBeCloseTo(2.5, 9);
  });
  it("respects a custom allowance", () => {
    const p = squareUnit({ finished: 50, count: 1, allowance: 10 });
    expect(p.cuts[0].width).toBe(70);
  });
});

describe("strip sets", () => {
  it("counts sub-cuts per strip and strips needed", () => {
    expect(subCutsPerStrip(42 * IN, 2.5 * IN)).toBe(16);
    const p = stripSetUnit({
      cutWidth: 2.5 * IN,
      subLength: 2.5 * IN,
      count: 40,
    })!;
    expect(p.cuts[0].quantity).toBe(3);
    expect(p.yields).toBe(48);
    expect(p.steps.map((s) => s.key)).toEqual([
      "cutStrips",
      "subCut",
      "surplus",
    ]);
    expect(p.steps[2].values.count).toBe(8);
  });
  it("is null when a sub-cut is longer than the fabric", () => {
    expect(
      stripSetUnit({ cutWidth: IN, subLength: 50 * IN, count: 1 }),
    ).toBeNull();
  });
});

describe("yardage", () => {
  it("strip length picks the cheaper orientation", () => {
    // 10 squares of 5": 8 per 42" strip -> 2 strips of 5" = 10"
    expect(stripLength(5 * IN, 5 * IN, 10, 42 * IN).length / IN).toBe(10);
    // 12x3: along the strip 3 across, 12 along -> per=14, 1 strip of 12"? choose min
    const r = stripLength(12 * IN, 3 * IN, 20, 42 * IN);
    // across 12: per 3 -> 7 strips *3 = 21; across 3: per 14 -> 2 strips * 12 = 24
    expect(r.length / IN).toBe(21);
  });
  it("flags pieces wider than the fabric in both directions", () => {
    const r = stripLength(50 * IN, 45 * IN, 2, 42 * IN);
    expect(r.exceeds).toBe(true);
  });
  it("sums per fabric with waste and rounds up to 1/8 yard", () => {
    const items = [
      {
        key: "custom:red",
        material: Material.Custom,
        customMaterial: "Red",
        width: 5 * IN,
        height: 5 * IN,
        quantity: 10,
      },
      {
        key: "custom:red",
        material: Material.Custom,
        customMaterial: "Red",
        width: 5 * IN,
        height: 5 * IN,
        quantity: 8,
      },
      {
        key: "shell",
        material: Material.Shell,
        width: 20 * IN,
        height: 20 * IN,
        quantity: 1,
      },
    ];
    const y = yardage(items, { waste: 0.1 });
    const red = y.find((x) => x.key === "custom:red")!;
    // 18 squares -> 3 strips of 5" = 15" -> *1.1 = 16.5" -> 0.458 yd -> 0.5
    expect(red.length / IN).toBe(15);
    expect(red.buy).toBe(0.5);
    expect(red.pieces).toBe(18);
    expect(y.find((x) => x.key === "shell")!.buy).toBe(0.625);
  });
  it("metric buys in 0.1 m", () => {
    const y = yardage(
      [
        {
          key: "shell",
          material: Material.Shell,
          width: (100 * 72) / 2.54,
          height: (100 * 72) / 2.54,
          quantity: 1,
        },
      ],
      { waste: 0, unit: "cm", wof: (150 * 72) / 2.54 },
    );
    expect(y[0].buy).toBe(1);
  });
});

describe("pieces from plans", () => {
  it("builds numbered dimension pieces with fabric materials and quantities", () => {
    const plan = hstUnit({
      finished: 3 * IN,
      count: 8,
      fabricA: "Red",
      fabricB: "White",
    });
    const existing = [
      createShapePiece({
        shape: { type: "circle", radius: 10 },
        at: { x: 0, y: 0 },
        pieces: [],
      }),
    ];
    const out = piecesFromCuts(plan.cuts, existing, { x: 300, y: 300 }, 10);
    expect(out.map((p) => p.number)).toEqual(["2", "3"]);
    expect(out[0].cuts[0].material).toBe(Material.Custom);
    expect(out[0].cuts[0].customMaterial).toBe("Red");
    expect(out[0].cuts[0].quantity).toBe(4);
    expect(out[0].source.kind === "shape" && out[0].source.shape).toMatchObject(
      { type: "rectangle" },
    );
    // stacked without overlapping
    expect(out[1].placement.y).toBeGreaterThan(out[0].placement.y);
    const items = pieceCutItems(out);
    expect(items[0].width / IN).toBeCloseTo(3.875, 9);
  });
  it("strips become strip shapes", () => {
    const p = stripSetUnit({
      cutWidth: 2.5 * IN,
      subLength: 2.5 * IN,
      count: 10,
    })!;
    const [piece] = piecesFromCuts(p.cuts, [], { x: 0, y: 0 }, 0);
    expect(piece.source.kind === "shape" && piece.source.shape).toMatchObject({
      type: "strip",
      width: 2.5 * IN,
      length: 42 * IN,
    });
  });
});

describe("fussy windows and repeats", () => {
  it("fussy window is a square with a crosshair and finished size", () => {
    const w = fussyWindowPiece({
      finished: 4 * IN,
      existing: [],
      at: { x: 0, y: 0 },
      quantity: 8,
    });
    expect(w.source.kind === "shape" && w.source.shape).toMatchObject({
      type: "rectangle",
      width: 4.5 * IN,
      height: 4.5 * IN,
    });
    expect(w.niche).toMatchObject({ crosshair: true, finishedSize: 4 * IN });
    expect(w.cuts[0].quantity).toBe(8);
  });
  it("cut N identical", () => {
    const base = createShapePiece({
      shape: { type: "rectangle", width: 10, height: 10 },
      at: { x: 0, y: 0 },
      pieces: [],
    });
    const r = cutIdentical(base, 12);
    expect(r.cuts[0].quantity).toBe(12);
    expect(r.cuts[0].cutAt).toHaveLength(12);
    expect(r.cuts[0].mirrorRule).toBe("identical");
  });
});
