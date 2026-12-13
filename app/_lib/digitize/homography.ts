import { EigenvalueDecomposition, Matrix } from "ml-matrix";
import { Point } from "@/_lib/point";

/** A 3x3 projective transform, row-major. */
export type Homography = number[];

export const IDENTITY: Homography = [1, 0, 0, 0, 1, 0, 0, 0, 1];

export function applyHomography(h: Homography, p: Point): Point {
  const w = h[6] * p.x + h[7] * p.y + h[8];
  return {
    x: (h[0] * p.x + h[1] * p.y + h[2]) / w,
    y: (h[3] * p.x + h[4] * p.y + h[5]) / w,
  };
}

export function multiplyHomography(a: Homography, b: Homography): Homography {
  const out = new Array(9).fill(0);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      for (let k = 0; k < 3; k++) out[r * 3 + c] += a[r * 3 + k] * b[k * 3 + c];
    }
  }
  return out;
}

export function invertHomography(h: Homography): Homography {
  const [a, b, c, d, e, f, g, i, j] = h;
  const A = e * j - f * i;
  const B = -(d * j - f * g);
  const C = d * i - e * g;
  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-300) throw new Error("Singular homography");
  const inv = [
    A,
    -(b * j - c * i),
    b * f - c * e,
    B,
    a * j - c * g,
    -(a * f - c * d),
    C,
    -(a * i - b * g),
    a * e - b * d,
  ];
  return inv.map((v) => v / det);
}

/** Similarity transform that moves the centroid to 0 and the mean distance to sqrt(2) (Hartley normalisation). */
function normalisation(points: Point[]): Homography {
  const n = points.length;
  const cx = points.reduce((s, p) => s + p.x, 0) / n;
  const cy = points.reduce((s, p) => s + p.y, 0) / n;
  const meanDist =
    points.reduce((s, p) => s + Math.hypot(p.x - cx, p.y - cy), 0) / n || 1;
  const s = Math.SQRT2 / meanDist;
  return [s, 0, -s * cx, 0, s, -s * cy, 0, 0, 1];
}

/** Twice the largest triangle area / squared extent: ~0 when all points are on one line. */
function spread(points: Point[]): number {
  let best = 0;
  const n = points.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      for (let k = j + 1; k < n; k++) {
        const area = Math.abs(
          (points[j].x - points[i].x) * (points[k].y - points[i].y) -
            (points[k].x - points[i].x) * (points[j].y - points[i].y),
        );
        best = Math.max(best, area);
      }
    }
  }
  let extent = 0;
  for (const p of points) {
    extent = Math.max(extent, Math.hypot(p.x - points[0].x, p.y - points[0].y));
  }
  return extent === 0 ? 0 : best / (extent * extent);
}

/**
 * Least-squares homography mapping src[i] to dst[i] (normalised DLT).
 * Needs at least 4 pairs, not all on one line. Returns null when degenerate.
 */
export function fitHomography(src: Point[], dst: Point[]): Homography | null {
  const n = src.length;
  if (n < 4 || dst.length !== n) return null;
  if (spread(src) < 1e-6 || spread(dst) < 1e-6) return null;
  const ts = normalisation(src);
  const td = normalisation(dst);
  const ata = Matrix.zeros(9, 9);
  for (let i = 0; i < n; i++) {
    const s = applyHomography(ts, src[i]);
    const d = applyHomography(td, dst[i]);
    const rows = [
      [-s.x, -s.y, -1, 0, 0, 0, d.x * s.x, d.x * s.y, d.x],
      [0, 0, 0, -s.x, -s.y, -1, d.y * s.x, d.y * s.y, d.y],
    ];
    for (const r of rows) {
      for (let a = 0; a < 9; a++) {
        if (r[a] === 0) continue;
        for (let b = 0; b < 9; b++) {
          ata.set(a, b, ata.get(a, b) + r[a] * r[b]);
        }
      }
    }
  }
  const eig = new EigenvalueDecomposition(ata, { assumeSymmetric: true });
  const values = eig.realEigenvalues;
  let min = 0;
  for (let i = 1; i < values.length; i++) {
    if (values[i] < values[min]) min = i;
  }
  const hn = eig.eigenvectorMatrix.getColumn(min);
  const h = multiplyHomography(
    multiplyHomography(invertHomography(td), hn),
    ts,
  );
  if (Math.abs(h[8]) < 1e-12) return null;
  const scaled = h.map((v) => v / h[8]);
  if (scaled.some((v) => !Number.isFinite(v))) return null;
  return scaled;
}

/** Distance between H(src[i]) and dst[i] for each pair, in dst units. */
export function homographyResiduals(
  h: Homography,
  src: Point[],
  dst: Point[],
): number[] {
  return src.map((s, i) => {
    const p = applyHomography(h, s);
    return Math.hypot(p.x - dst[i].x, p.y - dst[i].y);
  });
}

export function rms(values: number[]): number {
  if (values.length === 0) return 0;
  return Math.sqrt(values.reduce((s, v) => s + v * v, 0) / values.length);
}

/**
 * Leave-one-out prediction errors: each pair is predicted by a homography fitted
 * to all the others. Unlike residuals, which shrink to 0 with only 4 points,
 * these are an honest estimate of the error at an arbitrary point.
 * Returns [] when there are fewer than 5 pairs.
 */
export function leaveOneOutErrors(
  src: Point[],
  dst: Point[],
  fit: (s: Point[], d: Point[]) => ((p: Point) => Point) | null = (s, d) => {
    const h = fitHomography(s, d);
    return h && ((p: Point) => applyHomography(h, p));
  },
): number[] {
  if (src.length < 5) return [];
  const errors: number[] = [];
  for (let i = 0; i < src.length; i++) {
    const s = src.filter((_, j) => j !== i);
    const d = dst.filter((_, j) => j !== i);
    const map = fit(s, d);
    if (!map) continue;
    const p = map(src[i]);
    errors.push(Math.hypot(p.x - dst[i].x, p.y - dst[i].y));
  }
  return errors;
}
