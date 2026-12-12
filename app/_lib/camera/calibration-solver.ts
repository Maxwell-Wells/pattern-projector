import { Point } from "@/_lib/point";
import {
  Homography,
  applyH,
  composeH,
  fitHomography,
  invertH,
  maxOf,
  residuals,
  rms,
} from "./homography";

export interface DotCorrespondence {
  /** Where the dot was drawn, in projector (page) pixels. */
  projector: Point;
  /** Where the camera saw it, in camera pixels. */
  camera: Point;
}

export interface SolveInput {
  /** Camera pixels and the matching known table positions in mm (>= 4 pairs). */
  reference: { camera: Point[]; tableMm: Point[] };
  /** True when `reference` came from detected printed markers (so a fit residual is meaningful). */
  referenceIsMarkers: boolean;
  dots: DotCorrespondence[];
  matWidthMm: number;
  matHeightMm: number;
  screenWidth: number;
  screenHeight: number;
}

export interface AccuracyReport {
  /** Camera->table fit residual on the reference points, in mm (null for click mode). */
  referenceRmsMm: number | null;
  referenceMaxMm: number | null;
  /** In-sample residual of the table->projector fit on the dots, mm. */
  dotRmsMm: number;
  dotMaxMm: number;
  /** Leave-one-out prediction error: each dot predicted from the others, mm. Honest generalisation error. */
  looRmsMm: number;
  looMaxMm: number;
  /** Headline estimate: the worst of the above (never the optimistic one). */
  estimatedErrorMm: number;
  /** How far (mm) a calibration corner lies outside the area the dots covered; 0 if inside. */
  extrapolationMm: number;
  warnings: string[];
}

export interface SolveResult {
  /** Camera -> table (mm). */
  cameraToTable: Homography;
  /** Table (mm) -> projector pixels. */
  tableToProjector: Homography;
  /** Projector pixels -> table (mm). */
  projectorToTable: Homography;
  /** Calibration corners in projector pixels, order TL, TR, BR, BL (the "points" format). */
  corners: Point[];
  accuracy: AccuracyReport;
}

/** Table mm of the mat corners, TL, TR, BR, BL. */
export function matCorners(wMm: number, hMm: number): Point[] {
  return [
    { x: 0, y: 0 },
    { x: wMm, y: 0 },
    { x: wMm, y: hMm },
    { x: 0, y: hMm },
  ];
}

/**
 * Composes camera->table and projector->camera into projector->table and
 * derives the 4 calibration corners, together with an honest accuracy report.
 */
export function solveCalibration(input: SolveInput): SolveResult {
  if (input.dots.length < 6) {
    throw new Error("Need at least 6 detected dots");
  }
  const hct = fitHomography(input.reference.camera, input.reference.tableMm);
  const refRes = residuals(hct, input.reference.camera, input.reference.tableMm);

  const dotTable = input.dots.map((d) => applyH(hct, d.camera));
  const dotProj = input.dots.map((d) => d.projector);
  const htp = fitHomography(dotTable, dotProj);
  const hpt = invertH(htp);

  // Residuals measured in mm on the table: send projector px back to the table.
  const back = dotProj.map((p) => applyH(hpt, p));
  const dotRes = back.map((p, i) =>
    Math.hypot(p.x - dotTable[i].x, p.y - dotTable[i].y),
  );

  // Leave-one-out.
  const loo: number[] = [];
  if (input.dots.length >= 6) {
    for (let k = 0; k < input.dots.length; k++) {
      const tIdx = dotTable.filter((_, i) => i !== k);
      const pIdx = dotProj.filter((_, i) => i !== k);
      try {
        const h = fitHomography(pIdx, tIdx);
        const q = applyH(h, dotProj[k]);
        loo.push(Math.hypot(q.x - dotTable[k].x, q.y - dotTable[k].y));
      } catch {
        // skip degenerate subsets
      }
    }
  }

  const corners = matCorners(input.matWidthMm, input.matHeightMm).map((p) =>
    applyH(htp, p),
  );

  // extrapolation: how far outside the dot bounding box (in table mm) the mat corners lie
  const xs = dotTable.map((p) => p.x);
  const ys = dotTable.map((p) => p.y);
  const bx0 = Math.min(...xs);
  const bx1 = Math.max(...xs);
  const by0 = Math.min(...ys);
  const by1 = Math.max(...ys);
  let extrap = 0;
  for (const c of matCorners(input.matWidthMm, input.matHeightMm)) {
    const dx = Math.max(bx0 - c.x, 0, c.x - bx1);
    const dy = Math.max(by0 - c.y, 0, c.y - by1);
    extrap = Math.max(extrap, Math.hypot(dx, dy));
  }

  const warnings: string[] = [];
  if (!input.referenceIsMarkers) {
    warnings.push("clickReference");
  }
  if (extrap > 10) warnings.push("extrapolated");
  const off = corners.some(
    (c) =>
      c.x < -1 ||
      c.y < -1 ||
      c.x > input.screenWidth + 1 ||
      c.y > input.screenHeight + 1,
  );
  if (off) warnings.push("cornersOffScreen");

  const looMax = loo.length ? maxOf(loo) : 0;
  const refMax = input.referenceIsMarkers ? maxOf(refRes) : 0;
  const estimated = Math.max(looMax, maxOf(dotRes), refMax);

  return {
    cameraToTable: hct,
    tableToProjector: htp,
    projectorToTable: hpt,
    corners,
    accuracy: {
      referenceRmsMm: input.referenceIsMarkers ? rms(refRes) : null,
      referenceMaxMm: input.referenceIsMarkers ? refMax : null,
      dotRmsMm: rms(dotRes),
      dotMaxMm: maxOf(dotRes),
      looRmsMm: rms(loo),
      looMaxMm: looMax,
      estimatedErrorMm: estimated,
      extrapolationMm: extrap,
      warnings,
    },
  };
}

/** Projector pixel -> camera pixel, for placing things the camera should watch. */
export function projectorToCamera(
  cameraToTable: Homography,
  tableToProjector: Homography,
): Homography {
  return composeH(invertH(cameraToTable), invertH(tableToProjector));
}
