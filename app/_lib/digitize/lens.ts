import { Point } from "@/_lib/point";

/**
 * Brown–Conrady radial distortion (k1, k2) about the image centre. Radii are
 * normalised by half the longest image side so k values are comparable between
 * photos of different resolutions.
 *
 *   distorted = c + (u - c) * (1 + k1 r^2 + k2 r^4),  r = |u - c| / scale
 *
 * where u is the ideal (pinhole) position.
 */
export interface LensModel {
  k1: number;
  k2: number;
  cx: number;
  cy: number;
  scale: number;
}

export function noLens(width: number, height: number): LensModel {
  return {
    k1: 0,
    k2: 0,
    cx: width / 2,
    cy: height / 2,
    scale: Math.max(width, height) / 2,
  };
}

export function isIdentityLens(lens: LensModel): boolean {
  return lens.k1 === 0 && lens.k2 === 0;
}

/** Ideal (undistorted) position to where it appears in the photo. */
export function distortPoint(p: Point, lens: LensModel): Point {
  const x = (p.x - lens.cx) / lens.scale;
  const y = (p.y - lens.cy) / lens.scale;
  const r2 = x * x + y * y;
  const f = 1 + lens.k1 * r2 + lens.k2 * r2 * r2;
  return { x: lens.cx + x * f * lens.scale, y: lens.cy + y * f * lens.scale };
}

/** Photo position to ideal position (fixed-point inversion of distortPoint). */
export function undistortPoint(p: Point, lens: LensModel): Point {
  if (isIdentityLens(lens)) return p;
  const xd = (p.x - lens.cx) / lens.scale;
  const yd = (p.y - lens.cy) / lens.scale;
  let x = xd;
  let y = yd;
  for (let i = 0; i < 30; i++) {
    const r2 = x * x + y * y;
    const f = 1 + lens.k1 * r2 + lens.k2 * r2 * r2;
    if (f <= 0.05) break;
    const nx = xd / f;
    const ny = yd / f;
    const done = Math.abs(nx - x) + Math.abs(ny - y) < 1e-12;
    x = nx;
    y = ny;
    if (done) break;
  }
  return { x: lens.cx + x * lens.scale, y: lens.cy + y * lens.scale };
}

/**
 * Perpendicular distances of points from their total-least-squares line.
 */
export function lineFitResiduals(points: Point[]): number[] {
  const n = points.length;
  if (n < 3) return [];
  const mx = points.reduce((s, p) => s + p.x, 0) / n;
  const my = points.reduce((s, p) => s + p.y, 0) / n;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (const p of points) {
    sxx += (p.x - mx) ** 2;
    syy += (p.y - my) ** 2;
    sxy += (p.x - mx) * (p.y - my);
  }
  // Direction of the largest eigenvector of the scatter matrix.
  const angle = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  const nx = -Math.sin(angle);
  const ny = Math.cos(angle);
  return points.map((p) => Math.abs((p.x - mx) * nx + (p.y - my) * ny));
}
