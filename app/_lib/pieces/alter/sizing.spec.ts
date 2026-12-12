import { describe, expect, it } from "@jest/globals";
import { Piece, Pt } from "../model";
import { createRasterPiece } from "../create";
import {
  PROFILES_KEY,
  SizeChart,
  addRecord,
  bustAdjustmentHint,
  crossSection,
  easeTable,
  finishedFromPieces,
  isIsoDate,
  latestRecord,
  mergeProfiles,
  newProfile,
  parseCharts,
  parseProfiles,
  recommendSizes,
  recordChanges,
  removeRecord,
  serializeCharts,
  serializeProfiles,
} from "./sizing";

const P = (x: number, y: number): Pt => ({ x, y });

describe("profiles", () => {
  it("validates dates", () => {
    expect(isIsoDate("2025-02-28")).toBe(true);
    expect(isIsoDate("2025-02-30")).toBe(false);
    expect(isIsoDate("28/02/2025")).toBe(false);
    expect(isIsoDate(5)).toBe(false);
  });
  it("adds dated records newest first and finds the latest", () => {
    let p = newProfile("Anna");
    p = addRecord(p, "2024-01-10", { bust: 90, waist: 70 })!;
    p = addRecord(p, "2025-03-01", { bust: 92, waist: 71 })!;
    p = addRecord(p, "2024-06-01", { bust: 91 })!;
    expect(p.records.map((r) => r.date)).toEqual([
      "2025-03-01",
      "2024-06-01",
      "2024-01-10",
    ]);
    expect(latestRecord(p)?.values.bust).toBe(92);
  });
  it("rejects bad records", () => {
    const p = newProfile("x");
    expect(addRecord(p, "nope", { bust: 90 })).toBeNull();
    expect(addRecord(p, "2025-01-01", {})).toBeNull();
    expect(addRecord(p, "2025-01-01", { bust: -3, waist: NaN })).toBeNull();
  });
  it("defaults the name and removes records", () => {
    expect(newProfile("  ").name).toBe("Me");
    let p = addRecord(newProfile("a"), "2025-01-01", { bust: 90 })!;
    p = removeRecord(p, p.records[0].id);
    expect(p.records).toHaveLength(0);
    expect(latestRecord(p)).toBeNull();
  });
  it("shows what changed between two dates", () => {
    let p = newProfile("a");
    p = addRecord(p, "2024-01-01", { bust: 90, hip: 100 })!;
    p = addRecord(p, "2025-01-01", { bust: 93, waist: 70 })!;
    expect(recordChanges(p.records[1], p.records[0])).toEqual({ bust: 3 });
  });
  it("round-trips, survives corrupt data and merges imports by id", () => {
    const a = addRecord(newProfile("Anna"), "2025-01-01", { bust: 90 })!;
    const b = addRecord(newProfile("Ben"), "2025-01-02", { bust: 100 })!;
    expect(parseProfiles(serializeProfiles([a, b]))).toEqual([a, b]);
    expect(parseProfiles("garbage")).toEqual([]);
    expect(parseProfiles(null)).toEqual([]);
    expect(
      parseProfiles(
        JSON.stringify({
          profiles: [
            {
              id: "x",
              name: "n",
              records: [
                { id: "r", date: "bad", values: { a: 1 } },
                { id: "r2", date: "2025-01-01", values: { a: 1, b: "x" } },
              ],
            },
            { id: 5 },
          ],
        }),
      ),
    ).toEqual([
      {
        id: "x",
        name: "n",
        notes: undefined,
        records: [
          { id: "r2", date: "2025-01-01", values: { a: 1 }, note: undefined },
        ],
      },
    ]);
    const a2 = { ...a, name: "Anna B" };
    const merged = mergeProfiles([a, b], [a2]);
    expect(merged.map((p) => p.name).sort()).toEqual(["Anna B", "Ben"]);
    expect(PROFILES_KEY).toBe("measurementProfiles");
  });
});

const chart: SizeChart = {
  id: "c",
  name: "Brand",
  cupDiff: 5,
  sizes: [
    {
      label: "10",
      values: { bust: 88, waist: 70, hip: 94 },
      finished: { bust: 96, waist: 80, hip: 102 },
    },
    {
      label: "12",
      values: { bust: 92, waist: 74, hip: 98 },
      finished: { bust: 100, waist: 84, hip: 106 },
    },
    {
      label: "14",
      values: { bust: 96, waist: 78, hip: 102 },
      finished: { bust: 104, waist: 88, hip: 110 },
    },
    { label: "16", values: { bust: 100, waist: 82, hip: 106 } },
  ],
};

describe("size recommendation", () => {
  it("ranks sizes by closeness and shows per zone differences", () => {
    const r = recommendSizes({ bust: 92, waist: 75, hip: 98 }, chart);
    expect(r.rows[0].label).toBe("12");
    expect(r.rows[0].zones.find((z) => z.zone === "waist")?.diff).toBe(-1);
    expect(r.rows).toHaveLength(4);
    expect(r.blendHint).toBe(false);
  });
  it("suggests blending when zones point to different sizes", () => {
    const r = recommendSizes({ bust: 88, waist: 74, hip: 106 }, chart);
    expect(r.blendHint).toBe(true);
    const hip = r.perZone.find((z) => z.zone === "hip")!;
    expect(hip.atLeast).toBe("16");
    expect(hip.atMost).toBe("16");
  });
  it("gives the bracketing sizes per zone", () => {
    const r = recommendSizes({ bust: 93, waist: 70, hip: 99 }, chart);
    const bust = r.perZone.find((z) => z.zone === "bust")!;
    expect(bust.atMost).toBe("12");
    expect(bust.atLeast).toBe("14");
  });
  it("lists zones it could not compare instead of guessing", () => {
    const r = recommendSizes({ bust: 92 }, chart, ["bust", "waist", "neck"]);
    expect(r.missing).toEqual(["waist", "neck"]);
    expect(r.rows[0].zones).toHaveLength(1);
  });
  it("handles an empty chart", () => {
    const r = recommendSizes({ bust: 92 }, { id: "e", name: "e", sizes: [] });
    expect(r.rows).toEqual([]);
    expect(r.perZone).toEqual([]);
  });
  it("round-trips charts and drops junk", () => {
    expect(parseCharts(serializeCharts([chart]))).toEqual([chart]);
    expect(parseCharts("{")).toEqual([]);
    expect(
      parseCharts(
        JSON.stringify({
          charts: [
            { id: 1 },
            {
              id: "a",
              sizes: [
                { label: 5 },
                { label: "S", values: { bust: "x", waist: 70 } },
              ],
            },
          ],
        }),
      ),
    ).toEqual([
      {
        id: "a",
        name: "Chart",
        cupDiff: undefined,
        sizes: [{ label: "S", values: { waist: 70 }, finished: undefined }],
      },
    ]);
  });
});

describe("ease", () => {
  it("is finished minus body per zone", () => {
    const rows = easeTable(
      { bust: 92, waist: 74, hip: 98 },
      chart.sizes[1].finished!,
    );
    expect(rows.map((r) => [r.zone, r.ease])).toEqual([
      ["bust", 8],
      ["waist", 10],
      ["hip", 8],
    ]);
    expect(rows.every((r) => r.status === "none")).toBe(true);
  });
  it("compares with a target range the user chose", () => {
    const rows = easeTable(
      { bust: 92, waist: 74, hip: 98 },
      chart.sizes[1].finished!,
      { bust: { min: 4, max: 6 }, waist: { min: 8 }, hip: { min: 10 } },
    );
    expect(rows.map((r) => r.status)).toEqual(["above", "within", "below"]);
  });
  it("shows negative ease and skips unknown zones", () => {
    const rows = easeTable({ bust: 100, neck: 36 }, { bust: 94, hip: 100 });
    expect(rows).toHaveLength(1);
    expect(rows[0].ease).toBe(-6);
  });
  it("respects an explicit zone list", () => {
    expect(
      easeTable({ bust: 90, waist: 70 }, { bust: 96, waist: 80 }, {}, [
        "waist",
      ]),
    ).toHaveLength(1);
  });
});

describe("bust adjustment hint", () => {
  it("is the difference beyond the drafted cup, halved per side", () => {
    expect(bustAdjustmentHint({ bust: 100, highBust: 91 }, 5)).toEqual({
      extra: 4,
      perSide: 2,
    });
    expect(bustAdjustmentHint({ bust: 94, highBust: 91 }, 5)).toEqual({
      extra: -2,
      perSide: -1,
    });
  });
  it("is unknown without the designer's cup or measurements", () => {
    expect(
      bustAdjustmentHint({ bust: 100, highBust: 91 }, undefined),
    ).toBeNull();
    expect(bustAdjustmentHint({ bust: 100 }, 5)).toBeNull();
  });
});

describe("finished measurements from pieces", () => {
  const mk = (outline: Pt[], holes: Pt[][] = []): Piece => ({
    ...(createRasterPiece({
      outline,
      fileName: "f",
      method: "polygon",
      layoutSignature: "s",
      pieces: [],
    }) as Piece),
    holes,
  });
  const rect = mk([P(0, 0), P(100, 0), P(100, 200), P(0, 200)]);
  it("measures the width across a line", () => {
    expect(
      crossSection(rect.outline, P(-10, 100), P(110, 100)).length,
    ).toBeCloseTo(100);
    expect(crossSection(rect.outline, P(-10, 500), P(110, 500)).length).toBe(0);
  });
  it("skips holes and counts spans", () => {
    const c = crossSection(rect.outline, P(-10, 100), P(110, 100), [
      [P(40, 80), P(60, 80), P(60, 120), P(40, 120)],
    ]);
    expect(c.length).toBeCloseTo(80);
    expect(c.spans).toBe(1);
  });
  it("measures a concave piece in two spans", () => {
    const u = mk([
      P(0, 0),
      P(30, 0),
      P(30, 100),
      P(70, 100),
      P(70, 0),
      P(100, 0),
      P(100, 200),
      P(0, 200),
    ]);
    const c = crossSection(u.outline, P(-10, 50), P(110, 50));
    expect(c.spans).toBe(2);
    expect(c.length).toBeCloseTo(30 + 30);
  });
  it("combines pieces, subtracting seam allowance and darts", () => {
    const total = finishedFromPieces([
      {
        piece: rect,
        a: P(-10, 100),
        b: P(110, 100),
        count: 2,
        seamAllowance: 5,
        dartIntake: 0,
      },
      {
        piece: rect,
        a: P(-10, 100),
        b: P(110, 100),
        count: 2,
        seamAllowance: 5,
        dartIntake: 10,
      },
    ]);
    expect(total).toBeCloseTo((90 + 80) * 2);
  });
  it("never goes negative", () => {
    expect(
      finishedFromPieces([
        {
          piece: rect,
          a: P(-10, 100),
          b: P(110, 100),
          count: 1,
          seamAllowance: 80,
          dartIntake: 0,
        },
      ]),
    ).toBe(0);
  });
});
