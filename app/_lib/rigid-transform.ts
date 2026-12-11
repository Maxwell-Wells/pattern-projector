import { Matrix } from "ml-matrix";
import { Point } from "@/_lib/point";
import {
  dist,
  move,
  rotate,
  transformAboutPoint,
  transformPoint,
} from "@/_lib/geometry";

/**
 * The result of fitting a rigid (rotation + translation, no scale) transform
 * that maps a set of source points onto a set of destination points.
 */
export interface RigidSolution {
  /** 3x3 matrix mapping source points onto destination points. */
  matrix: Matrix;
  /** Rotation in radians (counter-clockwise in a y-down space is negative). */
  angle: number;
  /** Translation of the source centroid. */
  translation: Point;
  /** Distance between each transformed source point and its destination. */
  residuals: number[];
  /** Root mean square of the residuals. */
  rms: number;
  /** Largest residual. */
  max: number;
}

export function centroid(points: Point[]): Point {
  let x = 0;
  let y = 0;
  for (const p of points) {
    x += p.x;
    y += p.y;
  }
  return { x: x / points.length, y: y / points.length };
}

/**
 * Least squares rigid transform (2D Procrustes/Kabsch without scaling).
 *
 * Pieces of fabric are rigid, so the pattern is never scaled or sheared to
 * match the points: any mismatch is reported as a residual instead.
 *
 * With exactly two points the rotation is exact (the angle between the two
 * point pairs) and the translation splits the error evenly between the points.
 *
 * @throws if fewer than 2 point pairs are given, the arrays differ in length,
 *   or all the source points are at the same position.
 */
export function solveRigidTransform(src: Point[], dst: Point[]): RigidSolution {
  if (src.length !== dst.length) {
    throw new Error("Point lists must have the same length");
  }
  if (src.length < 2) {
    throw new Error("At least 2 points are needed");
  }
  const cs = centroid(src);
  const cd = centroid(dst);

  let dot = 0;
  let cross = 0;
  let spread = 0;
  for (let i = 0; i < src.length; i++) {
    const ax = src[i].x - cs.x;
    const ay = src[i].y - cs.y;
    const bx = dst[i].x - cd.x;
    const by = dst[i].y - cd.y;
    dot += ax * bx + ay * by;
    cross += ax * by - ay * bx;
    spread += ax * ax + ay * ay;
  }
  if (spread < 1e-9) {
    throw new Error("Reference points must not all be at the same position");
  }
  const angle = dot === 0 && cross === 0 ? 0 : Math.atan2(cross, dot);

  // Rotate about the source centroid, then move the centroid onto the destination centroid.
  const matrix = move(cs, cd).mmul(transformAboutPoint(rotate(angle), cs));

  const residuals = src.map((p, i) => dist(transformPoint(p, matrix), dst[i]));
  const rms = Math.sqrt(
    residuals.reduce((sum, r) => sum + r * r, 0) / residuals.length,
  );
  const max = Math.max(...residuals);

  return {
    matrix,
    angle,
    translation: { x: cd.x - cs.x, y: cd.y - cs.y },
    residuals,
    rms,
    max,
  };
}

/** True if the matrix only rotates and translates (no scale, shear or perspective). */
export function isRigid(m: Matrix, tolerance = 1e-9): boolean {
  const a = m.get(0, 0);
  const b = m.get(0, 1);
  const c = m.get(1, 0);
  const d = m.get(1, 1);
  return (
    Math.abs(a * a + c * c - 1) < tolerance &&
    Math.abs(b * b + d * d - 1) < tolerance &&
    Math.abs(a * b + c * d) < tolerance &&
    Math.abs(m.get(2, 0)) < tolerance &&
    Math.abs(m.get(2, 1)) < tolerance &&
    Math.abs(m.get(2, 2) - 1) < tolerance
  );
}
