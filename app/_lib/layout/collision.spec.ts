import { describe, expect, it } from "@jest/globals";
import {
  clearance,
  hitsCircle,
  insideCanvas,
  makeShape,
  polygonDistance,
  polygonsIntersect,
  segmentsIntersect,
} from "./collision";

const sq = (x: number, y: number, s: number) => [
  { x, y },
  { x: x + s, y },
  { x: x + s, y: y + s },
  { x, y: y + s },
];

describe("collision", () => {
  it("detects segment intersections", () => {
    expect(
      segmentsIntersect(
        { x: 0, y: 0 },
        { x: 2, y: 2 },
        { x: 0, y: 2 },
        { x: 2, y: 0 },
      ),
    ).toBe(true);
    expect(
      segmentsIntersect(
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 0, y: 1 },
        { x: 1, y: 1 },
      ),
    ).toBe(false);
  });
  it("detects overlap and containment", () => {
    expect(polygonsIntersect(sq(0, 0, 10), sq(5, 5, 10))).toBe(true);
    expect(polygonsIntersect(sq(0, 0, 10), sq(2, 2, 2))).toBe(true);
    expect(polygonsIntersect(sq(0, 0, 10), sq(20, 0, 10))).toBe(false);
  });
  it("measures polygon distance", () => {
    expect(polygonDistance(sq(0, 0, 10), sq(13, 0, 10))).toBeCloseTo(3);
    expect(polygonDistance(sq(0, 0, 10), sq(5, 0, 10))).toBe(0);
  });
  it("classifies clearance with a blade gap (D#14)", () => {
    const a = makeShape([sq(0, 0, 10)]);
    expect(clearance(a, makeShape([sq(5, 0, 10)]), 3)).toBe("overlap");
    expect(clearance(a, makeShape([sq(11, 0, 10)]), 3)).toBe("tooClose");
    expect(clearance(a, makeShape([sq(13, 0, 10)]), 3)).toBe("ok");
    expect(clearance(a, makeShape([sq(100, 0, 10)]), 3)).toBe("ok");
  });
  it("hits circles (flaws)", () => {
    const a = makeShape([sq(0, 0, 10)]);
    expect(hitsCircle(a, { x: 5, y: 5 }, 1)).toBe(true);
    expect(hitsCircle(a, { x: 12, y: 5 }, 3)).toBe(true);
    expect(hitsCircle(a, { x: 14, y: 5 }, 3)).toBe(false);
  });
  it("checks the canvas", () => {
    const a = makeShape([sq(0, 0, 10)]);
    expect(insideCanvas(a, 0, 10)).toBe(true);
    expect(insideCanvas(a, 0, 9)).toBe(false);
    expect(insideCanvas(a, 9, 20)).toBe(false);
  });
});
