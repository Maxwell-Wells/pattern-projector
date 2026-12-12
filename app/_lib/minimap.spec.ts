import { describe, expect, it } from "@jest/globals";
import { fitToBox } from "./minimap";
import { rectCorners, transformPoint, translatePoints } from "./geometry";

describe("fitToBox", () => {
  it("fits and centres content while keeping aspect ratio", () => {
    const table = rectCorners(100, 50);
    const pattern = translatePoints(rectCorners(100, 200), 0, -150);
    const m = fitToBox([table, pattern], 200, 100, 10);
    const top = transformPoint({ x: 0, y: -150 }, m);
    const bottom = transformPoint({ x: 100, y: 50 }, m);
    expect(top.y).toBeCloseTo(10);
    expect(bottom.y).toBeCloseTo(90);
    // 200 tall content in 80px -> scale 0.4, 100 wide -> 40px centred in 200
    expect(top.x).toBeCloseTo(80);
    expect(bottom.x).toBeCloseTo(120);
  });
  it("returns identity for nothing", () => {
    expect(fitToBox([], 10, 10, 1).to1DArray()).toEqual([
      1, 0, 0, 0, 1, 0, 0, 0, 1,
    ]);
  });
});
