import { Matrix } from "ml-matrix";
import { Point } from "@/_lib/point";
import { getBounds, scale, translate } from "@/_lib/geometry";

/**
 * Returns a matrix that maps the bounding box of `polygons` into a box of
 * size `boxWidth` x `boxHeight` (with `padding`), keeping the aspect ratio and
 * centring the content. Used for the minimap overview (POS-07).
 */
export function fitToBox(
  polygons: Point[][],
  boxWidth: number,
  boxHeight: number,
  padding: number,
): Matrix {
  const all = polygons.flat();
  if (all.length === 0) {
    return Matrix.eye(3);
  }
  const [min, max] = getBounds(all);
  const w = Math.max(max.x - min.x, 1e-6);
  const h = Math.max(max.y - min.y, 1e-6);
  const innerW = Math.max(boxWidth - 2 * padding, 1);
  const innerH = Math.max(boxHeight - 2 * padding, 1);
  const s = Math.min(innerW / w, innerH / h);
  const offsetX = padding + (innerW - w * s) / 2;
  const offsetY = padding + (innerH - h * s) / 2;
  return translate({ x: offsetX, y: offsetY })
    .mmul(scale(s))
    .mmul(translate({ x: -min.x, y: -min.y }));
}
