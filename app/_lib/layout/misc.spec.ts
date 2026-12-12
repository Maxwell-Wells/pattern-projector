import { describe, expect, it } from "@jest/globals";
import { makeShape } from "./collision";
import { largestRectangle, leftoverRegions } from "./leftover";
import { matchErrors, repeatPhase, wrapDelta } from "./matching";
import { defaultLayoutSettings, newMaterialLayout } from "./model";
import {
  flyingGeese,
  halfSquareTriangles,
  hstSquareSize,
  qstSquareSize,
  quarterSquareTriangles,
  stripsAndSubcuts,
} from "./quilting";
import { sectionAt, sectionCount, sectionRelation } from "./sections";
import {
  applySavedLayout,
  parseFabricLibrary,
  parseLayoutDoc,
  rankSavedLayouts,
  serializeLayoutDoc,
} from "./storage";
import { estimateForWidth, estimateLength, stashCheck } from "./yardage";
import { CM, fabric, rectPiece } from "./test-helpers";

const IN = 72;

describe("matching", () => {
  it("wraps deltas", () => {
    expect(wrapDelta(1, 9, 10)).toBeCloseTo(2);
    expect(wrapDelta(9, 1, 10)).toBeCloseTo(-2);
  });
  it("computes half-drop phase", () => {
    const f = fabric({ repeatV: 10, repeatH: 10, repeatType: "halfDrop" });
    expect(repeatPhase({ x: 3, y: 2 }, f).x).toBeCloseTo(3);
    expect(repeatPhase({ x: 3, y: 12 }, f).x).toBeCloseTo(8);
  });
  it("reports phase errors per label", () => {
    const f = fabric({ repeatV: 10, repeatH: 0 });
    const mp = (label: string) => ({
      id: label,
      x: 0,
      y: 0,
      label,
      axis: "both" as const,
    });
    const errs = matchErrors(
      [
        { instanceId: "a", point: mp("side"), at: { x: 3, y: 0 } },
        { instanceId: "b", point: mp("side"), at: { x: 14, y: 0 } },
      ],
      f,
    );
    expect(errs[1].dx).toBeCloseTo(-1);
    expect(errs[1].dy).toBeNull();
  });
});

describe("quilting (LAY-12)", () => {
  it("uses the standard quarter-inch formulas", () => {
    expect(hstSquareSize(3 * IN, IN / 4, "in")).toBeCloseTo(3.875 * IN);
    expect(qstSquareSize(3 * IN, IN / 4, "in")).toBeCloseTo(4.25 * IN);
  });
  it("counts squares", () => {
    const hst = halfSquareTriangles(9, 3 * IN, IN / 4, "in");
    expect(hst.map((c) => c.quantity)).toEqual([5, 5]);
    expect(quarterSquareTriangles(4, 3 * IN, IN / 4, "in")[0].quantity).toBe(2);
  });
  it("makes flying geese both ways", () => {
    const four = flyingGeese(8, 4 * IN, 2 * IN, IN / 4, "in", "fourAtATime");
    expect(four[0].quantity).toBe(2);
    expect(four[1].quantity).toBe(8);
    expect(four[0].shape).toMatchObject({ width: 5.25 * IN });
    expect(four[1].shape).toMatchObject({ width: 2.875 * IN });
    const one = flyingGeese(3, 4 * IN, 2 * IN, IN / 4, "in", "oneAtATime");
    expect(one[0].shape).toMatchObject({ width: 4.5 * IN, height: 2.5 * IN });
    expect(one[1].quantity).toBe(6);
  });
  it("plans strips and sub-cuts", () => {
    const s = stripsAndSubcuts(30, 2 * IN, 2 * IN, IN / 4, 42 * IN, "in");
    expect(s[0].subCuts).toEqual({ count: 16, length: 2.5 * IN });
    expect(s[0].quantity).toBe(2);
    expect(s[0].shape).toMatchObject({
      type: "strip",
      width: 2.5 * IN,
      length: 42 * IN,
    });
  });
});

describe("leftover (NICHE-06)", () => {
  it("finds the largest rectangle", () => {
    const g = new Uint8Array([0, 1, 0, 1, 1, 1, 0, 1, 1]);
    expect(largestRectangle(g, 3, 3)).toEqual({
      x: 1,
      y: 1,
      width: 2,
      height: 2,
    });
  });
  it("finds free regions next to a piece", () => {
    const piece = makeShape([
      [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 50 },
        { x: 0, y: 50 },
      ],
    ]);
    const r = leftoverRegions([piece], 100, 100, { cell: 5 });
    expect(r.regions).toHaveLength(1);
    expect(r.regions[0].rect).toEqual({ x: 0, y: 50, width: 100, height: 50 });
    expect(r.wasteArea).toBeCloseTo(5000);
  });
});

describe("sections", () => {
  it("splits a long layout", () => {
    expect(sectionCount(100, 120, 10)).toBe(1);
    expect(sectionCount(300, 120, 20)).toBe(3);
    const s = sectionAt(1, 120, 20);
    expect(s).toEqual({ index: 1, start: 100, end: 220 });
    expect(sectionRelation({ x: 200, y: 0, width: 50, height: 10 }, s)).toBe(
      "continuesAfter",
    );
    expect(sectionRelation({ x: 230, y: 0, width: 50, height: 10 }, s)).toBe(
      "outside",
    );
  });
});

describe("yardage (PRJ-02) and stash (PRJ-03)", () => {
  it("adds repeat, pre-wash shrinkage and a rounded buffer", () => {
    const f = { repeatV: 0, shrinkLength: 0, compensateShrinkage: false };
    const e = estimateLength(180 * CM, f, { matching: false, unit: "cm" });
    expect(e.minimum).toBeCloseTo(180 * CM);
    expect(e.buy).toBeCloseTo(200 * CM);
    const m = estimateLength(
      180 * CM,
      { ...f, repeatV: 20 * CM, shrinkLength: 5 },
      { matching: true, unit: "cm" },
    );
    expect(m.minimum).toBeCloseTo((200 * CM) / 0.95);
  });
  it("estimates more length on narrower fabric", () => {
    const pieces = [
      rectPiece(40, 60, { id: "a", quantity: 2, pair: true }),
      rectPiece(30, 50, { id: "b", quantity: 2 }),
    ];
    const args = {
      pieces,
      options: {},
      fabric: fabric({ fold: "single" }),
      settings: defaultLayoutSettings(),
      layout: newMaterialLayout("shell"),
      patternScale: 1,
      unit: "cm" as const,
      matching: false,
    };
    const wide = estimateForWidth({ ...args, width: 150 * CM });
    const narrow = estimateForWidth({ ...args, width: 45 * CM });
    expect(narrow.usedLength).toBeGreaterThan(wide.usedLength);
    expect(narrow.buy).toBeGreaterThanOrEqual(narrow.minimum);
  });
  it("names the culprit when a remnant is too small", () => {
    const pieces = [
      rectPiece(30, 50, { id: "small" }),
      rectPiece(60, 100, { id: "big" }),
    ];
    const r = stashCheck({
      pieces,
      options: {},
      fabric: fabric(),
      settings: defaultLayoutSettings(),
      layout: newMaterialLayout("shell"),
      patternScale: 1,
      width: 50 * CM,
      length: 60 * CM,
      fold: "single",
    });
    expect(r.fits).toBe(false);
    expect(r.culprits).toEqual(["big"]);
  });
});

describe("storage", () => {
  it("round-trips a layout doc and survives junk", () => {
    expect(parseLayoutDoc("{bad", "f").layouts).toEqual({});
    const doc = parseLayoutDoc(null, "f");
    doc.layouts.shell = { ...newMaterialLayout("shell"), fabricId: "x" };
    doc.layouts.shell.instances.push({
      id: "i",
      pieceId: "p",
      cutId: "c",
      copy: 0,
      garment: 0,
      size: "",
      placed: true,
      x: 1,
      y: 2,
      flip180: false,
      mirrored: true,
      unfold: false,
      extraRotation: 0,
      locked: false,
    });
    const back = parseLayoutDoc(serializeLayoutDoc(doc), "f");
    expect(back.layouts.shell.instances[0]).toMatchObject({
      x: 1,
      y: 2,
      mirrored: true,
    });
    const bad = JSON.parse(serializeLayoutDoc(doc));
    bad.layouts.shell.instances.push({ nope: 1 });
    expect(
      parseLayoutDoc(JSON.stringify(bad), "f").layouts.shell.instances,
    ).toHaveLength(1);
  });
  it("parses the fabric library defensively", () => {
    const lib = parseFabricLibrary(
      JSON.stringify([
        { id: "a", width: 100, fold: "weird", shrinkLength: 80 },
        3,
      ]),
    );
    expect(lib).toHaveLength(1);
    expect(lib[0].fold).toBe("lengthwise");
    expect(lib[0].shrinkLength).toBe(49);
  });
  it("ranks and applies saved layouts by width (AFT-02)", () => {
    const inst = {
      id: "i",
      pieceId: "p",
      cutId: "c",
      copy: 0,
      garment: 0,
      size: "",
      placed: true,
      x: 5,
      y: 6,
      flip180: true,
      mirrored: false,
      unfold: false,
      extraRotation: 0,
      locked: false,
    };
    const saved = [
      {
        id: "1",
        name: "112",
        materialKey: "shell",
        fabricWidth: 112 * CM,
        fabricName: "",
        fold: "lengthwise" as const,
        instances: [inst],
        savedAt: 0,
      },
      {
        id: "2",
        name: "150",
        materialKey: "shell",
        fabricWidth: 150 * CM,
        fabricName: "",
        fold: "lengthwise" as const,
        instances: [inst],
        savedAt: 0,
      },
    ];
    const r = rankSavedLayouts(saved, "shell", 148 * CM, "lengthwise", 3 * CM);
    expect(r[0].layout.id).toBe("2");
    expect(r[0].matches).toBe(true);
    expect(r[1].matches).toBe(false);
    const applied = applySavedLayout(
      [{ ...inst, placed: false, x: 0, y: 0, flip180: false, id: "new" }],
      saved[1],
    );
    expect(applied[0]).toMatchObject({
      id: "new",
      placed: true,
      x: 5,
      y: 6,
      flip180: true,
    });
  });
});
