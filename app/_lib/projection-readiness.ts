/**
 * Whether pressing "Project" should first stop and ask (B4). Projecting with
 * the untouched default grid, or with a calibration that was never checked
 * with a ruler, puts every pattern on the table at the wrong size while the
 * app looks confident. Both are allowed after an explicit "Project anyway".
 */
import { Point } from "@/_lib/point";
import { WIZARD_STORAGE_KEY } from "@/_lib/calibration-guide";

export type ProjectBlockReason = "notCalibrated" | "notVerified";

/** sessionStorage: fingerprint of the calibration "Project anyway" was pressed for. */
export const PROJECT_ANYWAY_KEY = "projectAnyway";

/** localStorage key written whenever the calibration is marked as verified. */
export const LAST_VERIFIED_KEY = "calibrationLastVerified";

/** True when the corners are (within a pixel or two) the default grid. */
export function pointsMatchDefault(
  points: readonly Point[],
  defaults: readonly Point[],
  tolerancePx = 2,
): boolean {
  if (points.length !== defaults.length) return false;
  return points.every(
    (p, i) =>
      Math.abs(p.x - defaults[i].x) <= tolerancePx &&
      Math.abs(p.y - defaults[i].y) <= tolerancePx,
  );
}

/**
 * Has this calibration ever been checked: the guide's ruler step was
 * answered "yes", or "Mark as verified" was pressed at some point.
 */
export function hasEverVerified(
  storage: Pick<Storage, "getItem"> | null,
): boolean {
  if (!storage) return false;
  try {
    return (
      storage.getItem(WIZARD_STORAGE_KEY) === "done" ||
      storage.getItem(LAST_VERIFIED_KEY) !== null
    );
  } catch (e) {
    return false;
  }
}

export function projectBlockReason({
  points,
  defaultPoints,
  everVerified,
  acknowledged,
}: {
  points: readonly Point[];
  defaultPoints: readonly Point[];
  everVerified: boolean;
  /** "Project anyway" was already pressed for this calibration this session. */
  acknowledged: boolean;
}): ProjectBlockReason | null {
  if (acknowledged) return null;
  if (points.length !== 4 || pointsMatchDefault(points, defaultPoints)) {
    return "notCalibrated";
  }
  if (!everVerified) return "notVerified";
  return null;
}
