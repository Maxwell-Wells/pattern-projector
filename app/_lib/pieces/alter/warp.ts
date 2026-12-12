/** Displacement fields over an outline, used to move marks with reshaped geometry. */
import { Pt } from "../model";
import { add, lerp, mul, nearestBoundary } from "./chord";

/**
 * Mapper for arbitrary points given per-vertex displacements of `outline`.
 * Points on the outline follow it exactly; points further inside follow it
 * less (1 / (1 + (d / reach)^2)).
 */
export function boundaryMover(
  outline: Pt[],
  disp: Pt[],
  reach: number,
): (p: Pt) => Pt {
  const n = outline.length;
  return (p) => {
    const q = nearestBoundary(outline, p);
    const dv = lerp(disp[q.edge], disp[(q.edge + 1) % n], q.t);
    const k = 1 / (1 + (q.d / reach) ** 2);
    return add(p, mul(dv, k));
  };
}

/** Inverse-distance-weighted displacement from control points. */
export function idwDisplacement(
  p: Pt,
  controls: { at: Pt; d: Pt }[],
  power = 2,
): Pt {
  if (controls.length === 0) return { x: 0, y: 0 };
  let sx = 0;
  let sy = 0;
  let sw = 0;
  for (const c of controls) {
    const dd = Math.hypot(p.x - c.at.x, p.y - c.at.y);
    if (dd < 1e-9) return c.d;
    const w = 1 / Math.pow(dd, power);
    sx += c.d.x * w;
    sy += c.d.y * w;
    sw += w;
  }
  return { x: sx / sw, y: sy / sw };
}
