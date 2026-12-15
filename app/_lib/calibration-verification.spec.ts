import {
  appendOverrideLog,
  canMarkVerified,
  getCalibrationSignature,
  getEmptyVerificationRecord,
  getVerificationStatus,
  markOverridden,
  markVerified,
  parseVerificationRecord,
  reconcileVerification,
  statusTextPlacement,
  ResetReason,
  VerificationState,
} from "@/_lib/calibration-verification";
import {
  ContextIssue,
  ContextIssueCode,
  ContextIssueSeverity,
} from "@/_lib/calibration-context";

const points = [
  { x: 0, y: 0 },
  { x: 100, y: 0 },
  { x: 100, y: 100 },
  { x: 0, y: 100 },
];
const P = getCalibrationSignature(points, 24, 16, "IN");
const C = "ctx-a";
const invalid: ContextIssue = {
  code: ContextIssueCode.WindowSize,
  severity: ContextIssueSeverity.Invalid,
};
const warning: ContextIssue = {
  code: ContextIssueCode.NotFullScreen,
  severity: ContextIssueSeverity.Warning,
};

describe("calibration verification", () => {
  it("starts unverified", () => {
    const s = getVerificationStatus(getEmptyVerificationRecord(), P, C, []);
    expect(s.state).toBe(VerificationState.Unverified);
    expect(s.verifiedAt).toBeNull();
  });

  it("is verified after marking", () => {
    const r = markVerified(getEmptyVerificationRecord(), P, C, 1000);
    const s = getVerificationStatus(r, P, C, [warning]);
    expect(s.state).toBe(VerificationState.Verified);
    expect(s.verifiedAt).toBe(1000);
  });

  it("resets when calibration points, size or unit change", () => {
    const r = markVerified(getEmptyVerificationRecord(), P, C, 1000);
    const moved = getCalibrationSignature(
      [{ x: 0.5, y: 0 }, ...points.slice(1)],
      24,
      16,
      "IN",
    );
    expect(moved).not.toBe(P);
    expect(getCalibrationSignature(points, 24, 16, "CM")).not.toBe(P);
    expect(getCalibrationSignature(points, 25, 16, "IN")).not.toBe(P);
    const s = getVerificationStatus(r, moved, C, []);
    expect(s.state).toBe(VerificationState.Unverified);
    expect(s.resetReason).toBe(ResetReason.PointsChanged);
  });

  it("resets when the saved context changes", () => {
    const r = markVerified(getEmptyVerificationRecord(), P, C, 1000);
    const next = reconcileVerification(r, P, "ctx-b", []);
    expect(next.verifiedAt).toBeNull();
    expect(next.resetReason).toBe(ResetReason.ContextChanged);
  });

  it("resets and reports invalid when the live context changes", () => {
    const r = markVerified(getEmptyVerificationRecord(), P, C, 1000);
    const s = getVerificationStatus(r, P, C, [invalid]);
    expect(s.state).toBe(VerificationState.Invalid);
    expect(s.invalidIssues).toEqual([invalid]);
    // Even after the context is restored, the verification stays cleared.
    const cleared = reconcileVerification(r, P, C, [invalid]);
    expect(getVerificationStatus(cleared, P, C, []).state).toBe(
      VerificationState.Unverified,
    );
  });

  it("marks overridden contexts until verified", () => {
    const verified = markVerified(getEmptyVerificationRecord(), P, C, 1000);
    const r = markOverridden(verified, "ctx-b");
    expect(getVerificationStatus(r, P, "ctx-b", []).state).toBe(
      VerificationState.Overridden,
    );
    // Verifying with the test kit clears the override.
    const again = markVerified(r, P, "ctx-b", 2000);
    expect(getVerificationStatus(again, P, "ctx-b", []).state).toBe(
      VerificationState.Verified,
    );
    // Saving another context (e.g. recalibrating) drops the override.
    expect(
      reconcileVerification(r, P, "ctx-c", []).overriddenContextSignature,
    ).toBeNull();
  });

  it("only allows marking as verified at true scale with a valid context", () => {
    expect(canMarkVerified([], false, true)).toBe(true);
    expect(canMarkVerified([warning], false, true)).toBe(true);
    expect(canMarkVerified([invalid], false, true)).toBe(false);
    expect(canMarkVerified([], true, true)).toBe(false);
    expect(canMarkVerified([], false, false)).toBe(false);
  });

  it("parses stored records defensively", () => {
    expect(parseVerificationRecord(null)).toEqual(getEmptyVerificationRecord());
    expect(parseVerificationRecord("{bad")).toEqual(
      getEmptyVerificationRecord(),
    );
    const r = markOverridden(getEmptyVerificationRecord(), "x");
    expect(parseVerificationRecord(JSON.stringify(r))).toEqual(r);
  });

  it("caps the override log", () => {
    let log = [] as { at: number; issues: string[] }[];
    for (let i = 0; i < 25; i++)
      log = appendOverrideLog(log, { at: i, issues: [] });
    expect(log).toHaveLength(20);
    expect(log[0].at).toBe(5);
  });
});

describe("statusTextPlacement", () => {
  it("puts the status in the bottom-right screen corner, dimmed", () => {
    const p = statusTextPlacement(1920, 1080, false);
    expect(p.x).toBeGreaterThan(1900);
    expect(p.y).toBeGreaterThan(1070);
    expect(p.align).toBe("right");
    expect(p.alpha).toBeLessThan(1);
  });
  it("keeps alerts at full strength", () => {
    expect(statusTextPlacement(1366, 768, true).alpha).toBe(1);
  });
});
