import { describe, expect, it } from "@jest/globals";
import { area, dist } from "../geometry";
import { Pt } from "../model";
import { applyOp, replay, sameOutline } from "./ops";
import { AlterOp, Mark, Snapshot } from "./types";

const P = (x: number, y: number): Pt => ({ x, y });
const rect = [P(0, 0), P(100, 0), P(100, 200), P(0, 200)];

function snap(over: Partial<Snapshot> = {}): Snapshot {
  return {
    outline: rect,
    holes: [],
    grainline: null,
    foldLine: null,
    marks: [],
    ...over,
  };
}
function ok(s: Snapshot, op: AlterOp) {
  const r = applyOp(s, op);
  if (!r.ok) throw new Error(r.error);
  return r;
}
const notch = (id: string, x: number, y: number): Mark => ({
  id,
  kind: "notch",
  at: P(x, y),
});
const lengthen = (amount: number, extra: object = {}): AlterOp => ({
  id: "o",
  label: "l",
  type: "parallel",
  a: P(0, 100),
  b: P(100, 100),
  side: P(50, 180),
  amount,
  ...extra,
});

describe("parallel (lengthen / shorten)", () => {
  it("lengthens by the amount", () => {
    const r = ok(snap(), lengthen(20));
    expect(area(r.snap.outline)).toBeCloseTo(100 * 220, 3);
  });
  it("shortens by the amount", () => {
    const r = ok(snap(), lengthen(-20));
    expect(area(r.snap.outline)).toBeCloseTo(100 * 180, 3);
  });
  it("moves notches below the line and keeps those above", () => {
    const r = ok(
      snap({ marks: [notch("a", 0, 150), notch("b", 0, 50)] }),
      lengthen(20),
    );
    const a = r.snap.marks.find((m) => m.id === "a") as any;
    const b = r.snap.marks.find((m) => m.id === "b") as any;
    expect(a.at.y).toBeCloseTo(170);
    expect(b.at.y).toBeCloseTo(50);
  });
  it("moves notches when shortening", () => {
    const r = ok(snap({ marks: [notch("a", 100, 150)] }), lengthen(-20));
    expect((r.snap.marks[0] as any).at.y).toBeCloseTo(130);
  });
  it("slides a notch inside the removed band onto the line", () => {
    const r = ok(snap({ marks: [notch("a", 100, 110)] }), lengthen(-20));
    expect((r.snap.marks[0] as any).at.y).toBeCloseTo(100);
  });
  it("keeps the grainline fixed even when it is on the moving side", () => {
    const g: [Pt, Pt] = [P(50, 120), P(50, 190)];
    const r = ok(snap({ grainline: g }), lengthen(20));
    expect(r.snap.grainline![0].y).toBeCloseTo(120);
    // the rest of the piece moved instead: the top now sits 20 higher
    const minY = Math.min(...r.snap.outline.map((p) => p.y));
    expect(minY).toBeCloseTo(-20);
  });
  it("moves a grainline that is on the fixed side by nothing", () => {
    const g: [Pt, Pt] = [P(50, 10), P(50, 90)];
    const r = ok(snap({ grainline: g }), lengthen(20));
    expect(r.snap.grainline).toEqual(g);
  });
  it("flags a grainline that crosses the cut", () => {
    const g: [Pt, Pt] = [P(50, 10), P(50, 190)];
    const r = ok(snap({ grainline: g }), lengthen(20));
    expect(r.notes).toContain("grainCrossesCut");
  });
  it("rejects a line that misses the piece", () => {
    const r = applyOp(
      snap(),
      lengthen(5, { a: P(0, 500), b: P(100, 500), side: P(0, 600) }),
    );
    expect(r.ok).toBe(false);
  });
  it("rejects a side point on the line", () => {
    const r = applyOp(snap(), lengthen(5, { side: P(30, 100) }));
    expect(r.ok).toBe(false);
  });
  it("works on a slanted cut line", () => {
    const r = ok(
      snap(),
      lengthen(10, { a: P(0, 100), b: P(100, 120), side: P(50, 190) }),
    );
    // slanted line cut: moved region shifts perpendicular to the line
    expect(area(r.snap.outline)).toBeGreaterThan(20000 + 900);
  });
  it("re-trues the side seam of a trapezoid", () => {
    const trap = [P(0, 0), P(100, 0), P(120, 200), P(-20, 200)];
    const op = lengthen(20, { a: P(-10, 100), b: P(110, 100), trueDist: 30 });
    const plain = ok(snap({ outline: trap }), {
      ...op,
      trueDist: 0,
    } as AlterOp);
    const trued = ok(snap({ outline: trap }), op);
    const hasJog = (o: Pt[]) =>
      o.some((p) => Math.abs(p.x - 110) < 1e-6 && Math.abs(p.y - 100) < 1e-6);
    expect(hasJog(plain.snap.outline)).toBe(true);
    expect(hasJog(trued.snap.outline)).toBe(false);
    // the trued seam is a single straight edge across the old jog
    expect(area(trued.snap.outline)).toBeGreaterThan(area(trap));
  });
  it("shortening a trapezoid keeps a closed simple outline", () => {
    const trap = [P(0, 0), P(100, 0), P(120, 200), P(-20, 200)];
    const r = ok(
      snap({ outline: trap }),
      lengthen(-20, { a: P(-10, 100), b: P(110, 100), trueDist: 20 }),
    );
    expect(r.snap.outline.length).toBeGreaterThanOrEqual(4);
    expect(area(r.snap.outline)).toBeLessThan(area(trap));
  });
  it("handles a concave (L-shaped) piece by cutting the nearest chord", () => {
    const L = [
      P(0, 0),
      P(100, 0),
      P(100, 100),
      P(50, 100),
      P(50, 200),
      P(0, 200),
    ];
    const r = ok(
      snap({ outline: L }),
      lengthen(10, { a: P(0, 150), b: P(50, 150), side: P(25, 190) }),
    );
    expect(area(r.snap.outline)).toBeCloseTo(area(L) + 500, 3);
  });
});

describe("slash (spread / overlap / pivot)", () => {
  const slash = (amount: number, extra: object = {}): AlterOp => ({
    id: "s",
    label: "s",
    type: "slash",
    s: P(0, 100),
    h: P(100, 100),
    side: P(50, 180),
    amount,
    ...extra,
  });
  it("opens a gap that is filled by the outline", () => {
    const r = ok(snap(), slash(10));
    expect(area(r.snap.outline)).toBeGreaterThan(20000 + 400);
    expect(area(r.snap.outline)).toBeLessThan(20000 + 600);
  });
  it("overlaps for a negative amount", () => {
    const r = ok(snap(), slash(-10));
    expect(area(r.snap.outline)).toBeGreaterThan(20000 - 600);
    expect(area(r.snap.outline)).toBeLessThan(20000 - 400);
  });
  it("registers the gap as a dart mark with the right width", () => {
    const r = ok(snap(), slash(10, { mark: "dart" }));
    const d = r.snap.marks.find((m) => m.kind === "dart") as any;
    expect(dist(d.a, d.b)).toBeCloseTo(10, 1);
    expect(d.apex.x).toBeCloseTo(100);
  });
  it("measures the amount at another point on the line", () => {
    const r = ok(snap(), slash(10, { measure: P(50, 100), mark: "gap" }));
    const d = r.snap.marks.find((m) => m.kind === "gap") as any;
    // gap at the start is twice the gap measured halfway to the hinge
    expect(dist(d.a, d.b)).toBeCloseTo(20, 0);
  });
  it("moves marks on the moving side with the rotation", () => {
    const r = ok(snap({ marks: [notch("n", 0, 200)] }), slash(10));
    const n = r.snap.marks[0] as any;
    expect(dist(n.at, P(100, 100))).toBeCloseTo(
      dist(P(0, 200), P(100, 100)),
      6,
    );
    expect(n.at.x).not.toBeCloseTo(0);
  });
  it("leaves marks on the fixed side alone", () => {
    const r = ok(snap({ marks: [notch("n", 0, 20)] }), slash(10));
    expect((r.snap.marks[0] as any).at).toEqual(P(0, 20));
  });
  it("rejects an amount larger than the lever allows", () => {
    expect(applyOp(snap(), slash(250)).ok).toBe(false);
  });
  it("rejects a zero amount and a hinge at the measure point", () => {
    expect(applyOp(snap(), slash(0)).ok).toBe(false);
    expect(applyOp(snap(), slash(5, { measure: P(100, 100) })).ok).toBe(false);
  });
  it("warns when the hinge sits well inside the piece", () => {
    const r = ok(snap(), slash(10, { h: P(60, 100) }));
    expect(r.notes).toContain("hingeInside");
  });
  it("works with the other side moving", () => {
    const r = ok(snap(), slash(10, { side: P(50, 20) }));
    expect(area(r.snap.outline)).toBeGreaterThan(20000 + 400);
  });
  it("pivot about a boundary hinge keeps the hinge in place", () => {
    const r = ok(snap(), {
      id: "p",
      label: "p",
      type: "slash",
      s: P(0, 200),
      h: P(100, 0),
      side: P(100, 200),
      amount: 10,
    });
    expect(r.snap.outline.some((p) => dist(p, P(100, 0)) < 1e-6)).toBe(true);
  });
  it("keeps the grainline fixed when on the moving side", () => {
    const g: [Pt, Pt] = [P(30, 130), P(30, 190)];
    const r = ok(snap({ grainline: g }), slash(10));
    expect(r.snap.grainline![0].x).toBeCloseTo(30);
    expect(r.snap.grainline![1].y).toBeCloseTo(190);
  });
});

describe("reshape", () => {
  const re = (a: number, b: number, extra: object = {}): AlterOp => ({
    id: "r",
    label: "r",
    type: "reshape",
    a: P(0, 0),
    b: P(0, 200),
    amountA: a,
    amountB: b,
    dir: null,
    blend: 0,
    ...extra,
  });
  it("pinches a taper inward from one end", () => {
    const r = ok(snap(), re(-10, 0));
    expect(r.snap.outline.some((p) => dist(p, P(10, 0)) < 1e-6)).toBe(true);
    expect(r.snap.outline.some((p) => dist(p, P(0, 200)) < 1e-6)).toBe(true);
    expect(area(r.snap.outline)).toBeCloseTo(20000 - 1000, 0);
  });
  it("adds outward", () => {
    const r = ok(snap(), re(5, 5));
    expect(area(r.snap.outline)).toBeCloseTo(20000 + 1000, 0);
  });
  it("moves a notch on the edge with the edge", () => {
    const r = ok(snap({ marks: [notch("n", 0, 100)] }), re(-10, 0));
    expect((r.snap.marks[0] as any).at.x).toBeCloseTo(5, 1);
  });
  it("moves interior marks less than edge marks", () => {
    const r = ok(snap({ marks: [notch("n", 50, 0)] }), re(-10, -10));
    const x = (r.snap.marks[0] as any).at.x;
    expect(x).toBe(50);
    const edge = ok(snap({ marks: [notch("n", 0, 100)] }), re(-10, -10));
    expect((edge.snap.marks[0] as any).at.x).toBeCloseTo(10, 6);
  });
  it("honours an explicit direction", () => {
    const r = ok(snap(), re(10, 0, { dir: P(0, 1) }));
    expect(r.snap.outline.some((p) => dist(p, P(0, 10)) < 1e-6)).toBe(true);
  });
  it("blends beyond the end with a smooth fall-off", () => {
    const r = ok(snap(), re(-10, -10, { blend: 40 }));
    // vertices beyond the end of the edge move less than the end itself
    const top = r.snap.outline.filter((p) => Math.abs(p.y) < 1e-9);
    const xs = top.map((p) => p.x);
    expect(Math.min(...xs)).toBeCloseTo(10, 6);
    expect(Math.max(...xs)).toBeLessThanOrEqual(100);
  });
  it("rejects coincident points", () => {
    expect(applyOp(snap(), re(1, 1, { b: P(0, 0) })).ok).toBe(false);
  });
});

describe("darts", () => {
  const dartSnap = (): Snapshot =>
    snap({
      outline: [P(0, 0), P(100, 0), P(100, 100), P(0, 100)],
      marks: [
        {
          id: "d",
          kind: "dart",
          apex: P(50, 40),
          a: P(40, 100),
          b: P(60, 100),
        },
      ],
    });
  const move = (extra: object = {}): AlterOp => ({
    id: "m",
    label: "m",
    type: "dartMove",
    dartId: "d",
    to: P(100, 50),
    keep: "dart",
    ...extra,
  });
  it("moves a dart: old removed, new one at the target with the same angle", () => {
    const r = ok(dartSnap(), move());
    const darts = r.snap.marks.filter((m) => m.kind === "dart") as any[];
    expect(darts).toHaveLength(1);
    expect(darts[0].id).not.toBe("d");
    const ang = 2 * Math.atan2(10, dist(P(50, 40), P(50, 100)));
    const rad = dist(P(50, 40), P(100, 50));
    expect(dist(darts[0].a, darts[0].b)).toBeCloseTo(
      2 * rad * Math.sin(ang / 2),
      4,
    );
    expect(
      dist(darts[0].a, P(100, 50)) < 1e-6 ||
        dist(darts[0].b, P(100, 50)) < 1e-6,
    ).toBe(true);
  });
  it("conserves area as old wedge out, new wedge in", () => {
    const r = ok(dartSnap(), move());
    const d = r.snap.marks.find((m) => m.kind === "dart") as any;
    const theta = 2 * Math.atan2(10, dist(P(50, 40), P(50, 100)));
    const rad = dist(P(50, 40), P(100, 50));
    void d;
    expect(area(r.snap.outline)).toBeCloseTo(
      10000 - 600 + 0.5 * rad * rad * Math.sin(theta),
      0,
    );
  });
  it("closing keeps a gap mark instead of a dart", () => {
    const r = ok(dartSnap(), move({ keep: "gap" }));
    expect(r.snap.marks.some((m) => m.kind === "gap")).toBe(true);
    expect(r.snap.marks.some((m) => m.kind === "dart")).toBe(false);
  });
  it("moves other marks with their region", () => {
    const s = dartSnap();
    s.marks.push(notch("n1", 100, 80), notch("n2", 0, 20));
    s.grainline = [P(20, 10), P(20, 30)];
    const r = ok(s, move());
    const n1 = r.snap.marks.find((m) => m.id === "n1") as any;
    const n2 = r.snap.marks.find((m) => m.id === "n2") as any;
    expect(n2.at).toEqual(P(0, 20));
    expect(n1.at).not.toEqual(P(100, 80));
    expect(r.snap.grainline).toEqual([P(20, 10), P(20, 30)]);
  });
  it("rejects a target inside the dart mouth", () => {
    expect(applyOp(dartSnap(), move({ to: P(50, 100) })).ok).toBe(false);
  });
  it("rejects a missing dart", () => {
    expect(applyOp(dartSnap(), move({ dartId: "zz" })).ok).toBe(false);
  });
  it("warns when the legs differ in length", () => {
    const s = dartSnap();
    (s.marks[0] as any).apex = P(70, 40);
    const r = ok(s, move());
    expect(r.notes).toContain("dartLegsUnequal");
  });
  it("converts a dart to gathers over the dart plus margin", () => {
    const r = ok(dartSnap(), {
      id: "g",
      label: "g",
      type: "dartToGathers",
      dartId: "d",
      margin: 10,
    });
    const g = r.snap.marks.find((m) => m.kind === "gather") as any;
    expect(g.length).toBeCloseTo(40);
    expect(g.target).toBeCloseTo(20);
    expect(r.snap.marks.some((m) => m.kind === "dart")).toBe(false);
    expect(sameOutline(r.snap.outline, dartSnap().outline)).toBe(true);
  });
  it("refuses gathers when the margin is too small for the intake", () => {
    const s = dartSnap();
    (s.marks[0] as any).a = P(20, 100);
    (s.marks[0] as any).b = P(80, 100);
    const r = applyOp(s, {
      id: "g",
      label: "g",
      type: "dartToGathers",
      dartId: "d",
      margin: 0,
    });
    expect(r.ok).toBe(false);
  });
});

describe("marks and replay", () => {
  it("adds, moves and removes marks", () => {
    let s = snap();
    s = ok(s, {
      id: "1",
      label: "",
      type: "addMark",
      mark: notch("n", 0, 10),
    }).snap;
    s = ok(s, {
      id: "2",
      label: "",
      type: "moveMark",
      markId: "n",
      to: P(0, 30),
    }).snap;
    expect((s.marks[0] as any).at.y).toBe(30);
    s = ok(s, { id: "3", label: "", type: "removeMark", markId: "n" }).snap;
    expect(s.marks).toHaveLength(0);
  });
  it("compound applies steps in order and fails as a whole", () => {
    const good = ok(snap(), {
      id: "c",
      label: "",
      type: "compound",
      steps: [lengthen(10), lengthen(10)],
    });
    expect(area(good.snap.outline)).toBeCloseTo(100 * 220, 3);
    const bad = applyOp(snap(), {
      id: "c",
      label: "",
      type: "compound",
      steps: [lengthen(10), lengthen(5, { side: P(30, 100) })],
    });
    expect(bad.ok).toBe(false);
  });
  it("replays to any cursor from the base", () => {
    const base = snap();
    const ops = [lengthen(10), lengthen(10)];
    expect(sameOutline(replay(base, ops, 0).snap.outline, rect)).toBe(true);
    expect(area(replay(base, ops, 1).snap.outline)).toBeCloseTo(100 * 210, 3);
    expect(replay(base, ops, 2).applied).toBe(2);
  });
  it("does not mutate the base snapshot", () => {
    const base = snap({ marks: [notch("n", 0, 150)] });
    const copy = JSON.stringify(base);
    ok(base, lengthen(20));
    expect(JSON.stringify(base)).toBe(copy);
  });
});
