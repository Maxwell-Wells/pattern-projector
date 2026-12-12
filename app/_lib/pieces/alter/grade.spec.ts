import { describe, expect, it } from "@jest/globals";
import { area, dist } from "../geometry";
import { Piece, Pt } from "../model";
import { createRasterPiece } from "../create";
import {
  GradeRule,
  derivedPiece,
  gradeSnapshot,
  proportionalSnapshot,
  selfIntersects,
} from "./grade";
import { Snapshot } from "./types";
import {
  zoneWeight,
  blendOutlines,
  blendSnapshots,
  resampleClosed,
} from "./blend";

const P = (x: number, y: number): Pt => ({ x, y });
const snap = (extra: Partial<Snapshot> = {}): Snapshot => ({
  outline: [P(0, 0), P(100, 0), P(100, 200), P(0, 200)],
  holes: [],
  grainline: null,
  foldLine: null,
  marks: [],
  ...extra,
});
const rule = (
  id: string,
  x: number,
  y: number,
  dx: number,
  dy: number,
): GradeRule => ({
  id,
  at: P(x, y),
  dx,
  dy,
});
const corners = [
  rule("a", 0, 0, 0, 0),
  rule("b", 100, 0, 4, 0),
  rule("c", 100, 200, 4, 6),
  rule("d", 0, 200, 0, 6),
];

describe("grading by rules", () => {
  it("moves each cardinal point by its rule per step", () => {
    const r = gradeSnapshot(snap(), corners, 1);
    if (!r.ok) throw new Error(r.error);
    expect(r.snap.outline).toContainEqual(P(104, 0));
    expect(r.snap.outline).toContainEqual(P(104, 206));
    expect(area(r.snap.outline)).toBeCloseTo(104 * 206);
  });
  it("scales rules by the number of steps, including negative steps", () => {
    const up = gradeSnapshot(snap(), corners, 2);
    const down = gradeSnapshot(snap(), corners, -1);
    if (!up.ok || !down.ok) throw 1;
    expect(area(up.snap.outline)).toBeCloseTo(108 * 212);
    expect(area(down.snap.outline)).toBeCloseTo(96 * 194);
  });
  it("step 0 leaves the outline unchanged", () => {
    const r = gradeSnapshot(snap(), corners, 0);
    if (!r.ok) throw 1;
    expect(area(r.snap.outline)).toBeCloseTo(20000);
  });
  it("interpolates between rule points along the outline", () => {
    const r = gradeSnapshot(
      snap(),
      [rule("a", 0, 0, 0, 0), rule("c", 100, 200, 10, 0)],
      1,
    );
    if (!r.ok) throw 1;
    const mid = r.snap.outline.find((p) => Math.abs(p.y) < 1e-9 && p.x > 100);
    // the vertex at (100,0) lies at 100/300 of the way along the arc to c
    expect(mid?.x).toBeCloseTo(100 + (10 * 100) / 300, 6);
  });
  it("is not proportional: dart-like features keep their size", () => {
    // Only the right edge grades; the left edge stays put
    const r = gradeSnapshot(
      snap(),
      [
        rule("a", 0, 0, 0, 0),
        rule("b", 100, 0, 5, 0),
        rule("c", 100, 200, 5, 0),
        rule("d", 0, 200, 0, 0),
      ],
      1,
    );
    if (!r.ok) throw 1;
    expect(r.snap.outline).toContainEqual(P(0, 0));
    expect(r.snap.outline).toContainEqual(P(0, 200));
  });
  it("moves notches on the edge with the outline", () => {
    const r = gradeSnapshot(
      snap({ marks: [{ id: "n", kind: "notch", at: P(100, 100) }] }),
      corners,
      1,
    );
    if (!r.ok) throw 1;
    const m = r.snap.marks[0] as any;
    expect(m.at.x).toBeCloseTo(104);
    expect(m.at.y).toBeCloseTo(103);
  });
  it("moves interior marks by the rules but keeps the grainline direction and length", () => {
    const g: [Pt, Pt] = [P(50, 20), P(50, 120)];
    const r = gradeSnapshot(
      snap({
        grainline: g,
        marks: [{ id: "p", kind: "point", at: P(50, 100) }],
      }),
      corners,
      1,
    );
    if (!r.ok) throw 1;
    const gl = r.snap.grainline!;
    expect(dist(gl[0], gl[1])).toBeCloseTo(100);
    expect(gl[1].x - gl[0].x).toBeCloseTo(0);
    const m = r.snap.marks[0] as any;
    expect(m.at.x).toBeGreaterThan(50);
  });
  it("accepts interior rules but warns when no rule sits on the outline", () => {
    const r = gradeSnapshot(snap(), [rule("apex", 50, 100, 2, 2)], 1);
    if (!r.ok) throw 1;
    expect(r.notes).toContain("noBoundaryRules");
  });
  it("rejects missing rules and coinciding rules", () => {
    expect(gradeSnapshot(snap(), [], 1).ok).toBe(false);
    expect(
      gradeSnapshot(snap(), [rule("a", 0, 0, 1, 1), rule("b", 0, 0, 2, 2)], 1)
        .ok,
    ).toBe(false);
    expect(gradeSnapshot(snap(), corners, NaN).ok).toBe(false);
  });
  it("warns when the rules fold the outline over itself", () => {
    const r = gradeSnapshot(
      snap(),
      [
        rule("a", 0, 0, 0, 0),
        rule("b", 100, 0, -300, 0),
        rule("c", 100, 200, 0, 0),
        rule("d", 0, 200, 0, 0),
      ],
      1,
    );
    if (!r.ok) throw 1;
    expect(r.notes).toContain("selfIntersects");
    expect(selfIntersects([P(0, 0), P(1, 0), P(1, 1), P(0, 1)])).toBe(false);
  });
});

describe("proportional approximation (not grading)", () => {
  it("scales about the middle", () => {
    const r = proportionalSnapshot(snap(), 1.1, 1.1);
    if (!r.ok) throw 1;
    expect(area(r.snap.outline)).toBeCloseTo(20000 * 1.21);
    const xs = r.snap.outline.map((p) => p.x);
    expect((Math.min(...xs) + Math.max(...xs)) / 2).toBeCloseTo(50);
  });
  it("keeps the grainline length (a 1 cm seam stays on grain)", () => {
    const r = proportionalSnapshot(
      snap({ grainline: [P(50, 20), P(50, 120)] }),
      1.2,
      1.2,
    );
    if (!r.ok) throw 1;
    expect(dist(r.snap.grainline![0], r.snap.grainline![1])).toBeCloseTo(100);
  });
  it("refuses silly factors", () => {
    expect(proportionalSnapshot(snap(), 0, 1).ok).toBe(false);
    expect(proportionalSnapshot(snap(), 1, 9).ok).toBe(false);
  });
  it("creates a derived piece that says what it is", () => {
    const base = createRasterPiece({
      outline: snap().outline,
      fileName: "f",
      method: "polygon",
      layoutSignature: "s",
      pieces: [],
    }) as Piece;
    const r = proportionalSnapshot(snap(), 1.1, 1.1);
    if (!r.ok) throw 1;
    const d = derivedPiece(
      base,
      [base],
      r.snap,
      {
        kind: "proportional",
        from: [base.id],
        note: "x1.1",
        name: "A (scaled)",
        size: "+10%",
      },
      P(150, 0),
      "f",
    );
    expect(d.id).not.toBe(base.id);
    expect(d.generated?.kind).toBe("proportional");
    expect(d.placement.x).toBe(base.placement.x + 150);
    expect(d.alteration).toBeUndefined();
    expect(base.generated).toBeUndefined();
  });
});

describe("zone weights", () => {
  const zones = [
    { name: "bust", c: 0, w: 0 },
    { name: "hip", c: 200, w: 1 },
  ];
  it("holds the end zones", () => {
    expect(zoneWeight(-50, zones, 100)).toBe(0);
    expect(zoneWeight(300, zones, 100)).toBe(1);
  });
  it("transitions smoothly over the given length around the middle", () => {
    expect(zoneWeight(100, zones, 100)).toBeCloseTo(0.5);
    expect(zoneWeight(50, zones, 100)).toBeCloseTo(0);
    expect(zoneWeight(150, zones, 100)).toBeCloseTo(1);
    const a = zoneWeight(80, zones, 100);
    const b = zoneWeight(90, zones, 100);
    expect(b).toBeGreaterThan(a);
  });
  it("a longer transition spans the whole gap, never more", () => {
    expect(zoneWeight(1, zones, 5000)).toBeLessThan(0.01);
    expect(zoneWeight(100, zones, 5000)).toBeCloseTo(0.5);
  });
  it("zero transition is a step", () => {
    expect(zoneWeight(99, zones, 0)).toBe(0);
    expect(zoneWeight(101, zones, 0)).toBe(1);
  });
  it("sorts unsorted zones and handles three zones", () => {
    const z3 = [
      { name: "hip", c: 400, w: 1 },
      { name: "bust", c: 0, w: 0 },
      { name: "waist", c: 200, w: 0 },
    ];
    expect(zoneWeight(200, z3, 50)).toBe(0);
    expect(zoneWeight(400, z3, 50)).toBe(1);
    expect(zoneWeight(300, z3, 100)).toBeCloseTo(0.5);
    expect(zoneWeight(5, [], 5)).toBe(0);
  });
});

describe("outline blending", () => {
  const small = [P(0, 0), P(100, 0), P(100, 200), P(0, 200)];
  const large = [P(0, 0), P(120, 0), P(120, 210), P(0, 210)];
  const zones = [
    { name: "bust", c: 0, w: 0 },
    { name: "hip", c: 200, w: 1 },
  ];
  it("resamples evenly", () => {
    const r = resampleClosed(small, 60);
    expect(r).toHaveLength(60);
    expect(dist(r[0], r[1])).toBeCloseTo(600 / 60);
  });
  it("follows A at the A zone and B at the B zone", () => {
    const r = blendOutlines(small, large, { zones, transition: 100 });
    if (!r.ok) throw new Error(r.error);
    const top = r.outline.filter((p) => p.y < 5);
    expect(Math.max(...top.map((p) => p.x))).toBeCloseTo(100, 0);
    const bottom = r.outline.filter((p) => p.y > 195);
    expect(Math.max(...bottom.map((p) => p.x))).toBeCloseTo(120, 0);
  });
  it("makes a smooth transition, not a step", () => {
    const r = blendOutlines(small, large, { zones, transition: 120 });
    if (!r.ok) throw 1;
    const edge = r.outline
      .filter((p) => p.x > 99 && p.y > 20 && p.y < 180)
      .sort((a, b) => a.y - b.y);
    expect(edge.length).toBeGreaterThan(5);
    for (let i = 1; i < edge.length; i++) {
      expect(edge[i].x).toBeGreaterThanOrEqual(edge[i - 1].x - 1e-6);
      expect(edge[i].x - edge[i - 1].x).toBeLessThan(6);
    }
  });
  it("a longer transition spreads the change over more of the side seam", () => {
    const short = blendOutlines(small, large, { zones, transition: 20 });
    const long = blendOutlines(small, large, { zones, transition: 180 });
    if (!short.ok || !long.ok) throw 1;
    const at = (o: Pt[], y: number) => {
      let m = -Infinity;
      for (let k = 0; k < o.length; k++) {
        const p = o[k];
        const q = o[(k + 1) % o.length];
        if ((p.y - y) * (q.y - y) <= 0 && p.y !== q.y) {
          m = Math.max(m, p.x + ((q.x - p.x) * (y - p.y)) / (q.y - p.y));
        }
      }
      return m;
    };
    expect(at(short.outline, 60)).toBeLessThan(at(long.outline, 60) + 1e-9);
    expect(at(short.outline, 140)).toBeGreaterThan(
      at(long.outline, 140) - 1e-9,
    );
  });
  it("with every zone on A it reproduces A, on B reproduces B", () => {
    const allA = blendOutlines(small, large, {
      zones: [{ name: "x", c: 0, w: 0 }],
      transition: 10,
    });
    const allB = blendOutlines(small, large, {
      zones: [{ name: "x", c: 0, w: 1 }],
      transition: 10,
    });
    if (!allA.ok || !allB.ok) throw 1;
    expect(area(allA.outline)).toBeCloseTo(20000, -1);
    expect(area(allB.outline)).toBeCloseTo(120 * 210, -1);
  });
  it("lies between the two sizes", () => {
    const r = blendOutlines(small, large, { zones, transition: 100 });
    if (!r.ok) throw 1;
    expect(area(r.outline)).toBeGreaterThan(20000);
    expect(area(r.outline)).toBeLessThan(120 * 210);
  });
  it("copes with a different vertex count and opposite winding", () => {
    const r = blendOutlines(small, [...large, P(60, 210)].reverse(), {
      zones,
      transition: 100,
    });
    expect(r.ok).toBe(true);
  });
  it("reports separate outlines as far apart and aligns them with an offset", () => {
    const far = large.map((p) => P(p.x + 400, p.y));
    const bad = blendOutlines(small, far, { zones, transition: 100 });
    if (!bad.ok) throw 1;
    expect(bad.notes).toContain("outlinesFar");
    const ok = blendOutlines(small, far, {
      zones,
      transition: 100,
      offsetB: P(-400, 0),
    });
    if (!ok.ok) throw 1;
    expect(ok.notes).not.toContain("outlinesFar");
  });
  it("rejects missing zones and degenerate input", () => {
    expect(blendOutlines(small, large, { zones: [], transition: 10 }).ok).toBe(
      false,
    );
    expect(blendOutlines([P(0, 0)], large, { zones, transition: 10 }).ok).toBe(
      false,
    );
  });
  it("moves notches of A with the blend and keeps the grainline direction", () => {
    const a = snap({
      marks: [{ id: "n", kind: "notch", at: P(100, 200) }],
      grainline: [P(50, 20), P(50, 120)],
    });
    const b = snap({ outline: large });
    const r = blendSnapshots(a, b, { zones, transition: 100 });
    if (!r.ok) throw 1;
    expect((r.snap.marks[0] as any).at.x).toBeGreaterThan(110);
    expect(r.snap.grainline![0].x).toBeCloseTo(r.snap.grainline![1].x);
  });
});
