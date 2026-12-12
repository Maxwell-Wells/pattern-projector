import { describe, expect, it } from "@jest/globals";
import { dist } from "../pieces/geometry";
import { pointsAlongPolyline, polylineLength, stitchHoles } from "./stitch";

describe("pointsAlongPolyline", () => {
  it("spaces points at an exact pitch along a bent open line", () => {
    const line = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
    ];
    const r = pointsAlongPolyline(line, 3.85);
    expect(r[0]).toEqual({ x: 0, y: 0 });
    expect(r[1].x).toBeCloseTo(3.85, 9);
    expect(r[2].x).toBeCloseTo(7.7, 9);
    // 3 * 3.85 = 11.55 -> 1.55 up the second leg
    expect(r[3].x).toBeCloseTo(10, 9);
    expect(r[3].y).toBeCloseTo(1.55, 9);
    expect(r).toHaveLength(Math.floor(20 / 3.85) + 1);
  });

  it("closed polygons do not duplicate the start", () => {
    const sq = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ];
    const r = pointsAlongPolyline(sq, 5, true);
    expect(r).toHaveLength(8);
    expect(polylineLength(sq, true)).toBe(40);
  });
});

describe("stitchHoles", () => {
  const rect = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 50 },
    { x: 0, y: 50 },
  ];

  it("puts holes on the inset line and on every corner (even fit)", () => {
    const r = stitchHoles(rect, 5, { pitch: 3.85 })!;
    expect(r.line[0]).toEqual({ x: 5, y: 5 });
    // top edge is 90 long -> round(90/3.85) = 23 gaps
    const top = r.holes.filter((h) => h.edge === 0);
    expect(top).toHaveLength(23);
    expect(r.edgePitch[0]).toBeCloseTo(90 / 23, 9);
    expect(top[0].corner).toBe(true);
    expect(top[1].corner).toBe(false);
    // all holes lie 5 from the outline
    for (const h of r.holes) {
      const d = Math.min(h.point.x, 100 - h.point.x, h.point.y, 50 - h.point.y);
      expect(d).toBeCloseTo(5, 9);
    }
    // adjacent holes along an edge are close to the pitch
    expect(dist(top[0].point, top[1].point)).toBeCloseTo(90 / 23, 9);
  });

  it("exact fit keeps the pitch and leaves a short last gap", () => {
    const r = stitchHoles(rect, 0, { pitch: 10, fit: "exact" })!;
    expect(r.holes.filter((h) => h.edge === 1)).toHaveLength(5);
    expect(r.edgePitch).toEqual([10, 10, 10, 10]);
  });

  it("returns null when the inset collapses or the pitch is invalid", () => {
    expect(stitchHoles(rect, 40, { pitch: 3 })).toBeNull();
    expect(stitchHoles(rect, 2, { pitch: 0 })).toBeNull();
  });
});
