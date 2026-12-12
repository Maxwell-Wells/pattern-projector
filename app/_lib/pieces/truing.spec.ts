import { describe, expect, it } from "@jest/globals";
import { Pt } from "./model";
import { apply } from "./geometry";
import { alignAtSeam, kinkAngle, smoothAcross } from "./truing";

describe("alignAtSeam", () => {
  // A: front, shoulder seam from neck (0,0) to armhole (40,10); body below.
  const aEdge: Pt[] = [
    { x: 0, y: 0 },
    { x: 40, y: 10 },
  ];
  const aCentroid = { x: 20, y: 60 };
  // B: back drawn elsewhere, shoulder from (200,0) to (240,-8), body below.
  const bEdge: Pt[] = [
    { x: 200, y: 0 },
    { x: 240, y: -8 },
  ];
  const bCentroid = { x: 220, y: 60 };

  it("puts the joints together with B on the other side of the seam", () => {
    const r = alignAtSeam({
      aEdge,
      aCentroid,
      bEdge,
      bCentroid,
      jointA: "start",
    })!;
    expect(r).not.toBeNull();
    const j = apply(r.transform, r.jointB === "start" ? bEdge[0] : bEdge[1]);
    expect(j.x).toBeCloseTo(0, 6);
    expect(j.y).toBeCloseTo(0, 6);
    const c = apply(r.transform, bCentroid);
    // Seam direction (40, 10): A's body is on the positive cross side.
    const side = (p: Pt) => 40 * p.y - 10 * p.x;
    expect(Math.sign(side(c))).toBe(-Math.sign(side(aCentroid)));
    // B's other end lies along A's seam direction.
    const o = apply(r.transform, r.jointB === "start" ? bEdge[1] : bEdge[0]);
    expect(Math.abs(side(o))).toBeLessThan(1e-6);
    expect(r.mirrored).toBe(false);
  });

  it("offers an alternate alignment", () => {
    const a = alignAtSeam({
      aEdge,
      aCentroid,
      bEdge,
      bCentroid,
      jointA: "end",
    })!;
    const b = alignAtSeam({
      aEdge,
      aCentroid,
      bEdge,
      bCentroid,
      jointA: "end",
      alternate: true,
    })!;
    expect(a.transform).not.toEqual(b.transform);
  });
});

describe("kinkAngle and smoothing", () => {
  it("is zero for a straight continuation and measures a kink", () => {
    const a = [
      { x: -10, y: 0 },
      { x: 0, y: 0 },
    ];
    expect(
      kinkAngle(
        a,
        [
          { x: 0, y: 0 },
          { x: 10, y: 0 },
        ],
        5,
      ),
    ).toBeCloseTo(0, 6);
    expect(
      kinkAngle(
        a,
        [
          { x: 0, y: 0 },
          { x: 10, y: 10 },
        ],
        5,
      ),
    ).toBeCloseTo(45, 6);
  });

  it("reduces a kink, blending the joint, keeping far points", () => {
    const a: Pt[] = [];
    const b: Pt[] = [];
    for (let i = -10; i <= 0; i++) a.push({ x: i, y: 0 });
    for (let i = 0; i <= 10; i++) b.push({ x: i, y: i * 0.5 });
    const before = kinkAngle(a, b, 3)!;
    const r = smoothAcross(a, b, 5);
    expect(r.a[r.a.length - 1]).toEqual(r.b[0]);
    expect(r.a[0]).toEqual(a[0]);
    expect(r.b[r.b.length - 1]).toEqual(b[b.length - 1]);
    expect(r.a[3]).toEqual(a[3]); // outside the window
    expect(kinkAngle(r.a, r.b, 3)!).toBeLessThan(before);
  });
});
