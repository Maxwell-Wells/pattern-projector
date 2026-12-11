import { describe, expect, it } from "@jest/globals";
import { Matrix } from "ml-matrix";
import {
  FabricDirection,
  advanceMatrix,
  completedSectionOutlines,
  matrixFromArray,
  matrixToArray,
  sectionCount,
} from "./fabric-advance";
import { rectCorners, transformPoint, translate } from "./geometry";

describe("advanceMatrix", () => {
  it("moves the pattern the same way as the fabric", () => {
    const p = transformPoint(
      { x: 10, y: 20 },
      advanceMatrix(FabricDirection.Down, 500),
    );
    expect(p).toEqual({ x: 10, y: 520 });
    const q = transformPoint(
      { x: 10, y: 20 },
      advanceMatrix(FabricDirection.Left, 5),
    );
    expect(q).toEqual({ x: 5, y: 20 });
  });
});

describe("sectionCount", () => {
  const table = { w: 1000, h: 600 };
  it("is 1 when the layout fits on the table", () => {
    expect(
      sectionCount(
        rectCorners(800, 500),
        table.w,
        table.h,
        FabricDirection.Down,
        300,
      ),
    ).toBe(1);
  });
  it("counts sections along the advance direction", () => {
    // 1500 long, 600 table, 500 advance -> 600, 1100, 1600 => 3 sections
    expect(
      sectionCount(
        rectCorners(800, 1500),
        table.w,
        table.h,
        FabricDirection.Up,
        500,
      ),
    ).toBe(3);
    expect(
      sectionCount(
        rectCorners(800, 1600),
        table.w,
        table.h,
        FabricDirection.Up,
        500,
      ),
    ).toBe(3);
    expect(
      sectionCount(
        rectCorners(2500, 100),
        table.w,
        table.h,
        FabricDirection.Right,
        500,
      ),
    ).toBe(4);
  });
  it("is unknown without an advance distance", () => {
    expect(
      sectionCount(rectCorners(1, 1), table.w, table.h, FabricDirection.Up, 0),
    ).toBeNull();
  });
});

describe("completedSectionOutlines", () => {
  it("moves earlier tables along with the fabric", () => {
    const table = rectCorners(100, 50);
    const outlines = completedSectionOutlines(
      [translate({ x: 0, y: 40 }), translate({ x: 0, y: 30 })],
      table,
    );
    expect(outlines[0][0]).toEqual({ x: 0, y: 70 });
    expect(outlines[1][0]).toEqual({ x: 0, y: 30 });
  });
  it("is empty without history", () => {
    expect(completedSectionOutlines([], rectCorners(1, 1))).toEqual([]);
  });
});

it("serializes matrices", () => {
  const m = translate({ x: 3, y: 4 });
  expect(matrixFromArray(matrixToArray(m)).to2DArray()).toEqual(m.to2DArray());
  expect(matrixToArray(Matrix.eye(3))).toHaveLength(9);
});
