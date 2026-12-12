import { Matrix } from "ml-matrix";
import { Point } from "@/_lib/point";
import { getBounds, transformPoints, translate } from "@/_lib/geometry";

/**
 * Pure helpers for cutting a layout that is longer than the table in
 * sections: "cut section 1, advance the fabric X cm, cut section 2...".
 * All lengths are true-scale CSS pixels in mat space (y points down, towards
 * the user when the mat is seen from the front).
 */

export enum FabricDirection {
  Up = "up",
  Down = "down",
  Left = "left",
  Right = "right",
}

export function directionVector(direction: FabricDirection): Point {
  switch (direction) {
    case FabricDirection.Up:
      return { x: 0, y: -1 };
    case FabricDirection.Down:
      return { x: 0, y: 1 };
    case FabricDirection.Left:
      return { x: -1, y: 0 };
    case FabricDirection.Right:
      return { x: 1, y: 0 };
  }
}

/**
 * The pattern is attached to the fabric, so when the fabric moves by `distance`
 * in `direction`, the pattern must move by exactly the same amount.
 */
export function advanceMatrix(
  direction: FabricDirection,
  distance: number,
): Matrix {
  const v = directionVector(direction);
  return translate({ x: v.x * distance, y: v.y * distance });
}

/**
 * Number of table-sized sections needed to cut a layout whose corners (in mat
 * space) are given, advancing `advance` each time. Returns null when the
 * advance distance is not positive.
 */
export function sectionCount(
  layoutCorners: Point[],
  tableWidth: number,
  tableHeight: number,
  direction: FabricDirection,
  advance: number,
): number | null {
  if (!(advance > 0) || layoutCorners.length === 0) {
    return null;
  }
  const [min, max] = getBounds(layoutCorners);
  const vertical =
    direction === FabricDirection.Up || direction === FabricDirection.Down;
  const extent = vertical ? max.y - min.y : max.x - min.x;
  const table = vertical ? tableHeight : tableWidth;
  const remaining = extent - table;
  // Tolerate rounding so an exact fit doesn't need an extra section.
  return 1 + Math.max(0, Math.ceil(remaining / advance - 1e-6));
}

/**
 * Where the table was on the fabric for each completed section, expressed in
 * today's mat space. `history[k]` is the rigid move applied after section k+1.
 * Result `[k]` is the table outline that was used for section k+1.
 */
export function completedSectionOutlines(
  history: Matrix[],
  tableCorners: Point[],
): Point[][] {
  const outlines: Point[][] = new Array(history.length);
  let acc = Matrix.eye(3);
  for (let k = history.length - 1; k >= 0; k--) {
    acc = acc.mmul(history[k]);
    outlines[k] = transformPoints(tableCorners, acc);
  }
  return outlines;
}

export function matrixToArray(m: Matrix): number[] {
  return m.to1DArray();
}

export function matrixFromArray(a: number[]): Matrix {
  return Matrix.from1DArray(3, 3, a);
}
