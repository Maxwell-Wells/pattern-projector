/**
 * Rules for "is this calibration verified?" (TRUST-01, anti-features D#2 and
 * D#5).
 *
 * A calibration counts as verified only after the user has measured the
 * projected test kit with a physical ruler and pressed "Mark as verified" in
 * this browser session. Verification is tied to signatures of the
 * calibration points (and size and unit) and of the display context it was
 * verified in, so changing either resets it. Saving a changed display context
 * without recalibrating ("Save window size and continue") marks the
 * calibration as overridden until it is verified again.
 */
import { Point } from "@/_lib/point";
import {
  ContextIssue,
  getInvalidatingIssues,
} from "@/_lib/calibration-context";

export enum ResetReason {
  PointsChanged = "pointsChanged",
  ContextChanged = "contextChanged",
}

export interface VerificationRecord {
  /** When the user last marked the calibration as verified, or null. */
  verifiedAt: number | null;
  /** Calibration signature at that time. */
  pointsSignature: string | null;
  /** Context signature at that time. */
  contextSignature: string | null;
  /** Context signature that was saved by an override, if any. */
  overriddenContextSignature: string | null;
  /** Why the last verification was reset, for the status message. */
  resetReason: ResetReason | null;
}

export function getEmptyVerificationRecord(): VerificationRecord {
  return {
    verifiedAt: null,
    pointsSignature: null,
    contextSignature: null,
    overriddenContextSignature: null,
    resetReason: null,
  };
}

export function getCalibrationSignature(
  points: Point[],
  width: number,
  height: number,
  unit: string,
): string {
  const pts = points
    .map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`)
    .join(";");
  return `${width}x${height}${unit}:${pts}`;
}

export function markVerified(
  record: VerificationRecord,
  pointsSignature: string,
  contextSignature: string,
  now: number,
): VerificationRecord {
  return {
    verifiedAt: now,
    pointsSignature,
    contextSignature,
    overriddenContextSignature: null,
    resetReason: null,
  };
}

export function clearVerification(
  record: VerificationRecord,
  reason: ResetReason,
): VerificationRecord {
  if (record.verifiedAt === null) return record;
  return {
    ...record,
    verifiedAt: null,
    pointsSignature: null,
    contextSignature: null,
    resetReason: reason,
  };
}

/**
 * Records that the user saved a changed display context without
 * recalibrating. Any previous verification no longer applies.
 */
export function markOverridden(
  record: VerificationRecord,
  newContextSignature: string,
): VerificationRecord {
  return {
    ...record,
    verifiedAt: null,
    pointsSignature: null,
    contextSignature: null,
    overriddenContextSignature: newContextSignature,
    resetReason: ResetReason.ContextChanged,
  };
}

/**
 * Applies the reset rules: verification is cleared when the calibration
 * points or the saved context signature differ from the verified ones, or
 * when the live display context no longer matches the saved one. Overrides
 * only apply to the context they saved.
 */
export function reconcileVerification(
  record: VerificationRecord,
  pointsSignature: string,
  contextSignature: string,
  issues: ContextIssue[],
): VerificationRecord {
  let r = record;
  if (r.verifiedAt !== null) {
    if (r.pointsSignature !== pointsSignature) {
      r = clearVerification(r, ResetReason.PointsChanged);
    } else if (
      r.contextSignature !== contextSignature ||
      getInvalidatingIssues(issues).length > 0
    ) {
      r = clearVerification(r, ResetReason.ContextChanged);
    }
  }
  if (
    r.overriddenContextSignature !== null &&
    r.overriddenContextSignature !== contextSignature
  ) {
    r = { ...r, overriddenContextSignature: null };
  }
  return r;
}

export enum VerificationState {
  /** Measured and marked as verified this session; nothing changed since. */
  Verified = "verified",
  /** Not verified this session (or the calibration changed since). */
  Unverified = "unverified",
  /** The live display context no longer matches the calibration. */
  Invalid = "invalid",
  /** A changed display context was saved without recalibrating. */
  Overridden = "overridden",
}

export interface VerificationStatus {
  state: VerificationState;
  verifiedAt: number | null;
  resetReason: ResetReason | null;
  invalidIssues: ContextIssue[];
}

export function getVerificationStatus(
  record: VerificationRecord,
  pointsSignature: string,
  contextSignature: string,
  issues: ContextIssue[],
): VerificationStatus {
  const r = reconcileVerification(
    record,
    pointsSignature,
    contextSignature,
    issues,
  );
  const invalidIssues = getInvalidatingIssues(issues);
  let state: VerificationState;
  if (invalidIssues.length > 0) {
    state = VerificationState.Invalid;
  } else if (r.verifiedAt !== null) {
    state = VerificationState.Verified;
  } else if (r.overriddenContextSignature !== null) {
    state = VerificationState.Overridden;
  } else {
    state = VerificationState.Unverified;
  }
  return {
    state,
    verifiedAt: state === VerificationState.Verified ? r.verifiedAt : null,
    resetReason: r.resetReason,
    invalidIssues,
  };
}

/** Marking as verified is only allowed when the display context is valid. */
export function canMarkVerified(
  issues: ContextIssue[],
  isCalibrating: boolean,
  trueScale: boolean,
): boolean {
  return (
    !isCalibrating && trueScale && getInvalidatingIssues(issues).length === 0
  );
}

/** "14:05" in the user's locale. */
export function formatVerifiedTime(at: number, locale?: string): string {
  return new Date(at).toLocaleTimeString(locale, {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export interface OverrideLogEntry {
  at: number;
  issues: string[];
}

/** Keeps the newest entries of the override log. */
export function appendOverrideLog(
  log: OverrideLogEntry[],
  entry: OverrideLogEntry,
  max = 20,
): OverrideLogEntry[] {
  return [...log, entry].slice(-max);
}

export function parseVerificationRecord(
  raw: string | null,
): VerificationRecord {
  const empty = getEmptyVerificationRecord();
  if (!raw) return empty;
  try {
    const r = JSON.parse(raw);
    if (typeof r !== "object" || r === null) return empty;
    return {
      verifiedAt: typeof r.verifiedAt === "number" ? r.verifiedAt : null,
      pointsSignature:
        typeof r.pointsSignature === "string" ? r.pointsSignature : null,
      contextSignature:
        typeof r.contextSignature === "string" ? r.contextSignature : null,
      overriddenContextSignature:
        typeof r.overriddenContextSignature === "string"
          ? r.overriddenContextSignature
          : null,
      resetReason: Object.values(ResetReason).includes(r.resetReason)
        ? r.resetReason
        : null,
    };
  } catch (e) {
    return empty;
  }
}

/**
 * Where the projected calibration status line goes (C6): the bottom-right
 * corner of the screen, away from the middle of the cutting area, and a
 * little dimmed so it doesn't read as a pattern line. Alerts stay full
 * strength.
 */
export function statusTextPlacement(
  canvasWidth: number,
  canvasHeight: number,
  alert: boolean,
): { x: number; y: number; align: "right"; alpha: number; fontPx: number } {
  return {
    x: Math.max(canvasWidth - 8, 0),
    y: Math.max(canvasHeight - 6, 0),
    align: "right",
    alpha: alert ? 1 : 0.6,
    fontPx: alert ? 14 : 13,
  };
}
