import { describe, expect, it } from "@jest/globals";
import { Matrix } from "ml-matrix";
import { isRigid, solveRigidTransform } from "./rigid-transform";
import { rotateMatrixDeg, transformPoint, translate } from "./geometry";
import { Point } from "./point";

function apply(points: Point[], m: Matrix): Point[] {
  return points.map((p) => transformPoint(p, m));
}

function expectClose(a: Point, b: Point, digits = 6) {
  expect(a.x).toBeCloseTo(b.x, digits);
  expect(a.y).toBeCloseTo(b.y, digits);
}

describe("solveRigidTransform", () => {
  const src = [
    { x: 100, y: 100 },
    { x: 900, y: 120 },
    { x: 500, y: 600 },
    { x: 120, y: 580 },
  ];

  it("recovers a pure translation", () => {
    const m = translate({ x: 1890, y: -12 });
    const s = solveRigidTransform(src, apply(src, m));
    expect(s.angle).toBeCloseTo(0);
    expect(s.translation.x).toBeCloseTo(1890);
    expect(s.translation.y).toBeCloseTo(-12);
    expect(s.rms).toBeCloseTo(0);
    expect(s.max).toBeCloseTo(0);
  });

  it("recovers rotation plus translation with 2 points", () => {
    const m = translate({ x: 40, y: 1500 }).mmul(
      rotateMatrixDeg(3, { x: 10, y: 20 }),
    );
    const two = src.slice(0, 2);
    const s = solveRigidTransform(two, apply(two, m));
    expect((s.angle * 180) / Math.PI).toBeCloseTo(3);
    expect(s.max).toBeCloseTo(0);
    const p = { x: 321, y: 654 };
    expectClose(transformPoint(p, s.matrix), transformPoint(p, m));
  });

  it("recovers rotation plus translation with many points", () => {
    const m = translate({ x: -300, y: 77 }).mmul(
      rotateMatrixDeg(-7.5, { x: 0, y: 0 }),
    );
    const s = solveRigidTransform(src, apply(src, m));
    expect((s.angle * 180) / Math.PI).toBeCloseTo(-7.5);
    expect(s.rms).toBeCloseTo(0);
    expect(isRigid(s.matrix)).toBe(true);
  });

  it("never scales: a stretched destination shows up as residual", () => {
    const dst = [
      { x: 0, y: 0 },
      { x: 110, y: 0 },
    ];
    const s = solveRigidTransform(
      [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
      ],
      dst,
    );
    expect(isRigid(s.matrix)).toBe(true);
    expect(s.angle).toBeCloseTo(0);
    // Error split evenly between both points.
    expect(s.residuals[0]).toBeCloseTo(5);
    expect(s.residuals[1]).toBeCloseTo(5);
    expect(s.rms).toBeCloseTo(5);
    expect(s.max).toBeCloseTo(5);
  });

  it("is a least squares fit with noisy points", () => {
    const m = translate({ x: 10, y: 20 });
    const dst = apply(src, m).map((p, i) => ({
      x: p.x + (i % 2 === 0 ? 1 : -1),
      y: p.y,
    }));
    const s = solveRigidTransform(src, dst);
    expect(s.translation.x).toBeCloseTo(10);
    expect(s.translation.y).toBeCloseTo(20);
    expect(s.max).toBeLessThan(1.2);
    expect(s.rms).toBeGreaterThan(0);
  });

  it("rejects bad input", () => {
    expect(() => solveRigidTransform([src[0]], [src[0]])).toThrow();
    expect(() => solveRigidTransform(src, src.slice(1))).toThrow();
    expect(() =>
      solveRigidTransform([src[0], src[0]], [src[1], src[2]]),
    ).toThrow();
  });
});
