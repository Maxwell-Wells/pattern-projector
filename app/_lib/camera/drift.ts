import { Point } from "@/_lib/point";
import { DetectedMarker, MarkerLayoutOptions, markerLayout } from "./markers";
import { Homography, applyH, fitHomography } from "./homography";

/** Reference frame stored right after a calibration (CAL-05). */
export interface DriftReference {
  version: 1;
  savedAt: string;
  frameWidth: number;
  frameHeight: number;
  layout: MarkerLayoutOptions;
  markers: { id: number; corners: Point[] }[];
  cameraToTable: Homography;
}

export interface MarkerShift {
  id: number;
  dxMm: number;
  dyMm: number;
  /** Largest corner displacement of this marker. */
  shiftMm: number;
}

export interface DriftReport {
  status: "ok" | "warn" | "unknown";
  thresholdMm: number;
  shifts: MarkerShift[];
  missing: number[];
  maxShiftMm: number;
  meanShiftMm: number;
  /** Rigid motion of all markers together (table mm, degrees), when >= 2 markers are visible. */
  rigid: { txMm: number; tyMm: number; rotationDeg: number } | null;
  /** Rough size of one camera pixel on the table, to put the numbers in context. */
  mmPerPixel: number | null;
}

export function markerCorrespondences(
  detected: DetectedMarker[],
  layout: MarkerLayoutOptions,
): { camera: Point[]; tableMm: Point[] } {
  const table = markerLayout(layout);
  const camera: Point[] = [];
  const tableMm: Point[] = [];
  for (const m of detected) {
    if (m.id < 0 || m.id >= table.length) continue;
    for (let i = 0; i < 4; i++) {
      camera.push(m.corners[i]);
      tableMm.push(table[m.id][i]);
    }
  }
  return { camera, tableMm };
}

/** Camera->table from the markers currently visible; needs at least 1 marker (4 points). */
export function cameraToTableFromMarkers(
  detected: DetectedMarker[],
  layout: MarkerLayoutOptions,
): Homography | null {
  const { camera, tableMm } = markerCorrespondences(detected, layout);
  if (camera.length < 8) return null; // one marker's four corners are nearly degenerate for a full-table map
  try {
    return fitHomography(camera, tableMm);
  } catch {
    return null;
  }
}

export function makeDriftReference(
  detected: DetectedMarker[],
  layout: MarkerLayoutOptions,
  cameraToTable: Homography,
  frameWidth: number,
  frameHeight: number,
): DriftReference {
  return {
    version: 1,
    savedAt: new Date().toISOString(),
    frameWidth,
    frameHeight,
    layout,
    markers: detected.map((m) => ({ id: m.id, corners: m.corners })),
    cameraToTable,
  };
}

/** Procrustes: rigid transform (rotation + translation) taking a to b, plus residual. */
export function fitRigid2D(
  a: Point[],
  b: Point[],
): { theta: number; tx: number; ty: number; rms: number } {
  const n = a.length;
  const ax = a.reduce((s, p) => s + p.x, 0) / n;
  const ay = a.reduce((s, p) => s + p.y, 0) / n;
  const bx = b.reduce((s, p) => s + p.x, 0) / n;
  const by = b.reduce((s, p) => s + p.y, 0) / n;
  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    const x1 = a[i].x - ax;
    const y1 = a[i].y - ay;
    const x2 = b[i].x - bx;
    const y2 = b[i].y - by;
    sxx += x1 * x2 + y1 * y2;
    sxy += x1 * y2 - y1 * x2;
  }
  const theta = Math.atan2(sxy, sxx);
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  const tx = bx - (c * ax - s * ay);
  const ty = by - (s * ax + c * ay);
  let sq = 0;
  for (let i = 0; i < n; i++) {
    const px = c * a[i].x - s * a[i].y + tx;
    const py = s * a[i].x + c * a[i].y + ty;
    sq += (px - b[i].x) ** 2 + (py - b[i].y) ** 2;
  }
  return { theta, tx, ty, rms: Math.sqrt(sq / n) };
}

/**
 * Compares markers detected now against the stored reference. Everything is
 * measured in table mm using the *reference* camera->table map, so a shift
 * means "the markers are no longer where they were when you calibrated".
 * Note: this cannot tell a moved camera from a moved mat; the projector check
 * resolves that.
 */
export function checkMarkerDrift(
  ref: DriftReference,
  current: DetectedMarker[],
  thresholdMm = 1,
): DriftReport {
  const shifts: MarkerShift[] = [];
  const before: Point[] = [];
  const after: Point[] = [];
  const missing: number[] = [];
  for (const rm of ref.markers) {
    const cur = current.find((c) => c.id === rm.id);
    if (!cur) {
      missing.push(rm.id);
      continue;
    }
    let dx = 0;
    let dy = 0;
    let worst = 0;
    for (let i = 0; i < 4; i++) {
      const p0 = applyH(ref.cameraToTable, rm.corners[i]);
      const p1 = applyH(ref.cameraToTable, cur.corners[i]);
      dx += (p1.x - p0.x) / 4;
      dy += (p1.y - p0.y) / 4;
      worst = Math.max(worst, Math.hypot(p1.x - p0.x, p1.y - p0.y));
      before.push(p0);
      after.push(p1);
    }
    shifts.push({ id: rm.id, dxMm: dx, dyMm: dy, shiftMm: worst });
  }
  if (shifts.length === 0) {
    return {
      status: "unknown",
      thresholdMm,
      shifts,
      missing,
      maxShiftMm: 0,
      meanShiftMm: 0,
      rigid: null,
      mmPerPixel: null,
    };
  }
  const max = Math.max(...shifts.map((s) => s.shiftMm));
  const mean = shifts.reduce((s, m) => s + m.shiftMm, 0) / shifts.length;
  let rigid: DriftReport["rigid"] = null;
  if (shifts.length >= 2) {
    const r = fitRigid2D(before, after);
    // express rotation about the table origin as translation of the mat centre
    const cx = ref.layout.matWidthMm / 2;
    const cy = ref.layout.matHeightMm / 2;
    const c = Math.cos(r.theta);
    const s = Math.sin(r.theta);
    rigid = {
      txMm: c * cx - s * cy + r.tx - cx,
      tyMm: s * cx + c * cy + r.ty - cy,
      rotationDeg: (r.theta * 180) / Math.PI,
    };
  }
  const refMarker = ref.markers[0];
  const mmPerPixel = refMarker
    ? ref.layout.markerSizeMm /
      Math.max(
        1,
        Math.hypot(
          refMarker.corners[1].x - refMarker.corners[0].x,
          refMarker.corners[1].y - refMarker.corners[0].y,
        ),
      )
    : null;
  return {
    status: max > thresholdMm || missing.length > 0 ? "warn" : "ok",
    thresholdMm,
    shifts,
    missing,
    maxShiftMm: max,
    meanShiftMm: mean,
    rigid,
    mmPerPixel,
  };
}

/**
 * Projector check: dots drawn at the calibration corners were seen at
 * `cameraDots`; map them to the table with the current camera->table map and
 * compare to where the corners should be.
 */
export function projectorCornerErrors(
  cameraToTable: Homography,
  cameraDots: Point[],
  expectedTableMm: Point[],
): { errorsMm: number[]; maxMm: number } {
  const errorsMm = cameraDots.map((c, i) => {
    const t = applyH(cameraToTable, c);
    return Math.hypot(t.x - expectedTableMm[i].x, t.y - expectedTableMm[i].y);
  });
  return { errorsMm, maxMm: Math.max(0, ...errorsMm) };
}
