import { describe, expect, it } from "@jest/globals";
import {
  discTouchesPolygon,
  insetPolygon,
  overlapFraction,
  polygonContained,
  polygonsOverlap,
  segmentsIntersect,
} from "./polygon";
import { area } from "../pieces/geometry";

const sq = (x: number, y: number, s: number) => [
  { x, y },
  { x: x + s, y },
  { x: x + s, y: y + s },
  { x, y: y + s },
];

describe("segmentsIntersect", () => {
  it("detects crossing, touching and disjoint segments", () => {
    const p = (x: number, y: number) => ({ x, y });
    expect(segmentsIntersect(p(0, 0), p(10, 10), p(0, 10), p(10, 0))).toBe(
      true,
    );
    expect(segmentsIntersect(p(0, 0), p(10, 0), p(10, 0), p(10, 10))).toBe(
      true,
    );
    expect(segmentsIntersect(p(0, 0), p(10, 0), p(0, 1), p(10, 1))).toBe(false);
  });
});

describe("polygon relations", () => {
  it("overlap, containment and disjoint", () => {
    expect(polygonsOverlap(sq(0, 0, 10), sq(5, 5, 10))).toBe(true);
    expect(polygonsOverlap(sq(0, 0, 10), sq(20, 20, 5))).toBe(false);
    // one inside the other without edge crossings
    expect(polygonsOverlap(sq(0, 0, 10), sq(2, 2, 3))).toBe(true);
    expect(polygonContained(sq(2, 2, 3), sq(0, 0, 10))).toBe(true);
    expect(polygonContained(sq(5, 5, 10), sq(0, 0, 10))).toBe(false);
    expect(polygonContained(sq(0, 0, 10), sq(2, 2, 3))).toBe(false);
  });

  it("is not contained when a concave outer notch cuts the inner edge", () => {
    const u = [
      { x: 0, y: 0 },
      { x: 30, y: 0 },
      { x: 30, y: 30 },
      { x: 20, y: 30 },
      { x: 20, y: 10 },
      { x: 10, y: 10 },
      { x: 10, y: 30 },
      { x: 0, y: 30 },
    ];
    // both bottom corners inside the arms, but the top edge of the notch is crossed
    const bridge = [
      { x: 2, y: 20 },
      { x: 28, y: 20 },
      { x: 28, y: 25 },
      { x: 2, y: 25 },
    ];
    expect(polygonContained(bridge, u)).toBe(false);
  });

  it("disc touching", () => {
    expect(discTouchesPolygon({ x: 5, y: 5 }, 1, sq(0, 0, 10))).toBe(true);
    expect(discTouchesPolygon({ x: 12, y: 5 }, 2, sq(0, 0, 10))).toBe(true);
    expect(discTouchesPolygon({ x: 14, y: 5 }, 2, sq(0, 0, 10))).toBe(false);
  });

  it("overlap fraction", () => {
    expect(overlapFraction(sq(0, 0, 10), sq(0, 0, 10))).toBeCloseTo(1, 5);
    expect(overlapFraction(sq(0, 0, 10), sq(5, 0, 10))).toBeCloseTo(0.5, 1);
    expect(overlapFraction(sq(0, 0, 10), sq(50, 0, 10))).toBe(0);
  });
});

describe("insetPolygon", () => {
  it("insets a square on every side regardless of winding", () => {
    const s = sq(0, 0, 100);
    for (const poly of [s, [...s].reverse()]) {
      const r = insetPolygon(poly, 10)!;
      expect(area(r)).toBeCloseTo(80 * 80, 6);
      for (const p of r) {
        expect(p.x).toBeGreaterThanOrEqual(10 - 1e-9);
        expect(p.x).toBeLessThanOrEqual(90 + 1e-9);
      }
    }
  });

  it("insets an L shape with correct mitres", () => {
    const L = [
      { x: 0, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 10 },
      { x: 10, y: 10 },
      { x: 10, y: 20 },
      { x: 0, y: 20 },
    ];
    const r = insetPolygon(L, 1)!;
    expect(r).toHaveLength(6);
    expect(r[0]).toEqual({ x: 1, y: 1 });
    // the reflex corner moves away from the inside
    expect(r[3].x).toBeCloseTo(9, 9);
    expect(r[3].y).toBeCloseTo(9, 9);
  });

  it("returns null when the inset collapses the shape", () => {
    expect(insetPolygon(sq(0, 0, 10), 6)).toBeNull();
  });

  it("negative distance grows the polygon", () => {
    const r = insetPolygon(sq(0, 0, 10), -2)!;
    expect(area(r)).toBeCloseTo(14 * 14, 6);
  });
});
