import { EigenvalueDecomposition, Matrix } from "ml-matrix";
import { Point } from "@/_lib/point";

/** A 3x3 homography stored row-major as 9 numbers. */
export type Homography = number[];

export const IDENTITY_H: Homography = [1, 0, 0, 0, 1, 0, 0, 0, 1];

export function applyH(h: Homography, p: Point): Point {
  const w = h[6] * p.x + h[7] * p.y + h[8];
  return {
    x: (h[0] * p.x + h[1] * p.y + h[2]) / w,
    y: (h[3] * p.x + h[4] * p.y + h[5]) / w,
  };
}

export function applyHAll(h: Homography, pts: Point[]): Point[] {
  return pts.map((p) => applyH(h, p));
}

/** Returns a*b, i.e. apply b first, then a. */
export function composeH(a: Homography, b: Homography): Homography {
  const r = new Array(9).fill(0);
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      for (let k = 0; k < 3; k++) {
        r[i * 3 + j] += a[i * 3 + k] * b[k * 3 + j];
      }
    }
  }
  return normalizeH(r);
}

export function invertH(h: Homography): Homography {
  const [a, b, c, d, e, f, g, i, j] = h;
  const det = a * (e * j - f * i) - b * (d * j - f * g) + c * (d * i - e * g);
  if (!isFinite(det) || Math.abs(det) < 1e-18) {
    throw new Error("Singular homography");
  }
  return normalizeH([
    e * j - f * i,
    c * i - b * j,
    b * f - c * e,
    f * g - d * j,
    a * j - c * g,
    c * d - a * f,
    d * i - e * g,
    b * g - a * i,
    a * e - b * d,
  ]);
}

function normalizeH(h: number[]): Homography {
  const s = h[8] !== 0 && Math.abs(h[8]) > 1e-12 ? h[8] : 1;
  return h.map((v) => v / s);
}

function normalization(pts: Point[]): { t: Homography; pts: Point[] } {
  const n = pts.length;
  const cx = pts.reduce((s, p) => s + p.x, 0) / n;
  const cy = pts.reduce((s, p) => s + p.y, 0) / n;
  const md =
    pts.reduce((s, p) => s + Math.hypot(p.x - cx, p.y - cy), 0) / n || 1;
  const k = Math.SQRT2 / md;
  const t = [k, 0, -k * cx, 0, k, -k * cy, 0, 0, 1];
  return { t, pts: pts.map((p) => ({ x: k * (p.x - cx), y: k * (p.y - cy) })) };
}

/**
 * Least-squares homography (normalised DLT) mapping src[i] -> dst[i].
 * Needs at least 4 non-degenerate correspondences.
 */
export function fitHomography(src: Point[], dst: Point[]): Homography {
  if (src.length !== dst.length || src.length < 4) {
    throw new Error("Need at least 4 point pairs");
  }
  const ns = normalization(src);
  const nd = normalization(dst);
  const rows: number[][] = [];
  for (let i = 0; i < src.length; i++) {
    const { x, y } = ns.pts[i];
    const { x: u, y: v } = nd.pts[i];
    rows.push([-x, -y, -1, 0, 0, 0, u * x, u * y, u]);
    rows.push([0, 0, 0, -x, -y, -1, v * x, v * y, v]);
  }
  const A = new Matrix(rows);
  const ata = A.transpose().mmul(A);
  const evd = new EigenvalueDecomposition(ata, { assumeSymmetric: true });
  const values = evd.realEigenvalues;
  let min = 0;
  for (let i = 1; i < values.length; i++) if (values[i] < values[min]) min = i;
  const hn = evd.eigenvectorMatrix.getColumn(min);
  // Denormalise: H = Td^-1 * Hn * Ts
  const h = composeH(invertH(nd.t), composeH(hn, ns.t));
  if (h.some((v) => !isFinite(v))) throw new Error("Degenerate homography");
  return h;
}

/** Euclidean residual of mapping src through h versus dst, per pair. */
export function residuals(h: Homography, src: Point[], dst: Point[]): number[] {
  return src.map((p, i) => {
    const q = applyH(h, p);
    return Math.hypot(q.x - dst[i].x, q.y - dst[i].y);
  });
}

export function rms(values: number[]): number {
  if (values.length === 0) return 0;
  return Math.sqrt(values.reduce((s, v) => s + v * v, 0) / values.length);
}

export function maxOf(values: number[]): number {
  return values.reduce((m, v) => Math.max(m, v), 0);
}
