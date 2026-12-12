import { describe, expect, it } from "@jest/globals";
import {
  checkFootprints,
  cornerMarks,
  mmToTablePx,
  tablePxToMm,
  zoneAt,
  zoneCoverage,
} from "./leather";

const sq = (x: number, y: number, s: number) => [
  { x, y },
  { x: x + s, y },
  { x: x + s, y: y + s },
  { x, y: y + s },
];

describe("checkFootprints", () => {
  const material = {
    hide: sq(0, 0, 200),
    zones: [
      { id: "z1", kind: "avoid" as const, points: sq(100, 100, 40) },
      { id: "z2", kind: "prime" as const, points: sq(0, 0, 60) },
    ],
    flaws: [
      { id: "f1", at: { x: 20, y: 150 }, radius: 5, hiddenOk: false },
      { id: "f2", at: { x: 80, y: 150 }, radius: 5, hiddenOk: true },
    ],
  };

  it("warns about avoid zones, flaws and leaving the hide", () => {
    const issues = checkFootprints(
      [
        { id: "a", outline: sq(10, 10, 30) }, // clean, in prime
        { id: "b", outline: sq(90, 90, 30) }, // avoid
        { id: "c", outline: sq(15, 145, 10) }, // flaw f1
        { id: "d", outline: sq(190, 190, 30) }, // partly outside
        { id: "e", outline: sq(300, 300, 10) }, // outside
      ],
      material,
    );
    const by = (id: string) => issues.filter((i) => i.pieceId === id);
    expect(by("a")).toEqual([]);
    expect(by("b").map((i) => i.type)).toEqual(["avoid"]);
    expect(by("c").map((i) => [i.type, i.refId])).toEqual([["flaw", "f1"]]);
    expect(by("d").map((i) => i.type)).toEqual(["partlyOutside"]);
    expect(by("e").map((i) => i.type)).toEqual(["outside"]);
  });

  it("allows hiddenOk flaws under hidden pieces only", () => {
    const over = sq(70, 140, 20);
    expect(
      checkFootprints([{ id: "h", outline: over, hidden: true }], material),
    ).toEqual([]);
    expect(
      checkFootprints([{ id: "v", outline: over }], material).map(
        (i) => i.type,
      ),
    ).toEqual(["flaw"]);
  });

  it("checks nothing against a missing hide outline", () => {
    expect(
      checkFootprints([{ id: "x", outline: sq(0, 0, 5) }], {
        ...material,
        hide: null,
        zones: [],
        flaws: [],
      }),
    ).toEqual([]);
  });
});

describe("zones", () => {
  it("coverage per kind", () => {
    const c = zoneCoverage(sq(0, 0, 100), [
      { id: "p", kind: "prime", points: sq(0, 0, 50) },
    ]);
    expect(c.prime).toBeCloseTo(0.25, 1);
    expect(c.avoid).toBe(0);
  });
  it("zoneAt prefers avoid", () => {
    const zones = [
      { id: "p", kind: "prime" as const, points: sq(0, 0, 50) },
      { id: "a", kind: "avoid" as const, points: sq(10, 10, 10) },
    ];
    expect(zoneAt({ x: 15, y: 15 }, zones)).toBe("avoid");
    expect(zoneAt({ x: 40, y: 40 }, zones)).toBe("prime");
    expect(zoneAt({ x: 90, y: 90 }, zones)).toBeNull();
  });
});

describe("cornerMarks", () => {
  it("marks sharp corners but not gentle bends", () => {
    const poly = [
      { x: 0, y: 0 },
      { x: 50, y: 0 },
      { x: 100, y: 2 }, // gentle
      { x: 100, y: 50 },
      { x: 0, y: 50 },
    ];
    const m = cornerMarks(poly, 25);
    expect(m).toHaveLength(4);
    expect(m).not.toContainEqual({ x: 50, y: 0 });
  });
});

it("mm <-> table px", () => {
  expect(mmToTablePx(25.4)).toBe(96);
  expect(tablePxToMm(96)).toBeCloseTo(25.4, 9);
});
