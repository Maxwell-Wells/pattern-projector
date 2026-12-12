/**
 * Beginner guide (LRN-01) and contextual warnings (LRN-02): pure logic and
 * persistence helpers. UI lives in `app/_components/guidance/*`.
 */

import { Line } from "@/_lib/interfaces/line";
import { angleDeg } from "@/_lib/geometry";
import Matrix from "ml-matrix";

// ---------------------------------------------------------------------------
// Guide steps
// ---------------------------------------------------------------------------

/** Steps of the guided path. Calibration itself happens before step 1. */
export const GUIDE_STEP_IDS = [
  "size",
  "fabric",
  "verify",
  "layout",
  "cut",
  "mark",
  "label",
] as const;

export type GuideStepId = (typeof GUIDE_STEP_IDS)[number];

/** Checklist items per step; the text is `Guide.steps.<step>.checks.<id>`. */
export const GUIDE_STEP_CHECKS: Record<GuideStepId, readonly string[]> = {
  size: ["measured", "chosen", "layers"],
  fabric: ["preWash", "press", "grain", "rightSide"],
  verify: ["overlay", "measured", "verified"],
  layout: ["selvage", "grainline", "fold"],
  cut: ["weights", "cutLine", "pairs"],
  mark: ["notches", "dots"],
  label: ["labels", "stack"],
};

export interface GuideProgress {
  step: number;
  checked: string[];
}

export function getDefaultGuideProgress(): GuideProgress {
  return { step: 0, checked: [] };
}

export function clampStep(step: number): number {
  if (!Number.isFinite(step)) return 0;
  return Math.min(Math.max(Math.round(step), 0), GUIDE_STEP_IDS.length - 1);
}

export function checkKey(step: GuideStepId, check: string) {
  return `${step}.${check}`;
}

export function toggleCheck(progress: GuideProgress, key: string) {
  const checked = progress.checked.includes(key)
    ? progress.checked.filter((k) => k !== key)
    : [...progress.checked, key];
  return { ...progress, checked };
}

export function isStepComplete(progress: GuideProgress, step: GuideStepId) {
  return GUIDE_STEP_CHECKS[step].every((c) =>
    progress.checked.includes(checkKey(step, c)),
  );
}

export function guideProgressKey(fileName: string | null | undefined) {
  return `guideProgress:${fileName ?? "default"}`;
}

export function parseGuideProgress(json: string | null): GuideProgress {
  if (!json) return getDefaultGuideProgress();
  try {
    const p = JSON.parse(json);
    return {
      step: clampStep(Number(p.step)),
      checked: Array.isArray(p.checked)
        ? p.checked.filter((c: unknown) => typeof c === "string")
        : [],
    };
  } catch (e) {
    return getDefaultGuideProgress();
  }
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export const GUIDANCE_SETTINGS_KEY = "guidanceSettings";

export interface GuidanceSettings {
  /**
   * null: the user hasn't decided yet (offer the guide once).
   * false: turned off permanently by the user.
   */
  guideEnabled: boolean | null;
  /** Warning ids the user silenced permanently. */
  silencedWarnings: WarningId[];
}

export function getDefaultGuidanceSettings(): GuidanceSettings {
  return { guideEnabled: null, silencedWarnings: [] };
}

export function parseGuidanceSettings(json: string | null): GuidanceSettings {
  const defaults = getDefaultGuidanceSettings();
  if (!json) return defaults;
  try {
    const s = JSON.parse(json);
    return {
      guideEnabled:
        typeof s.guideEnabled === "boolean" ? s.guideEnabled : null,
      silencedWarnings: Array.isArray(s.silencedWarnings)
        ? s.silencedWarnings.filter(isWarningId)
        : [],
    };
  } catch (e) {
    return defaults;
  }
}

// ---------------------------------------------------------------------------
// Calibration verified flag (per browser session)
// ---------------------------------------------------------------------------

/** sessionStorage key: set when the user confirms they measured the test. */
export const CALIBRATION_VERIFIED_KEY = "calibrationVerified";

/**
 * Fingerprint of the calibration the user verified, so that dragging a
 * corner or changing the grid size afterwards clears the verified flag.
 */
export function calibrationFingerprint(
  points: { x: number; y: number }[],
  width: number,
  height: number,
  unitOfMeasure: string,
) {
  const p = points.map((pt) => `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`);
  return `${p.join(";")}|${width}x${height}${unitOfMeasure}`;
}

// ---------------------------------------------------------------------------
// Contextual warnings
// ---------------------------------------------------------------------------

export const WARNING_IDS = [
  "calibrationUnverified",
  "scaleNotOne",
  "mirrored",
  "thickLines",
  "grainlineOff",
  "svgAssumedDpi",
] as const;

export type WarningId = (typeof WARNING_IDS)[number];

export function isWarningId(id: unknown): id is WarningId {
  return (WARNING_IDS as readonly unknown[]).includes(id);
}

/** Line weight (px of thickening) at or above which we warn. */
export const THICK_LINE_THRESHOLD = 4;

/** Grainline tolerance in degrees (D#7 default: exact grain, 1° slack). */
export const GRAINLINE_TOLERANCE_DEG = 1;

export interface WarningInput {
  isCalibrating: boolean;
  hasFile: boolean;
  calibrationVerified: boolean;
  patternScale: number;
  mirrored: boolean;
  lineThickness: number;
  /** Selected line tool line in mat space (CSS px), or null. */
  selectedLine: Line | null;
  /** True when the SVG has no physical units, so its DPI is an assumption. */
  svgDpiAssumed: boolean;
  svgDpi: number | null;
}

export interface Warning {
  id: WarningId;
  /**
   * Identifies this occurrence. A dismissed warning comes back only when the
   * key changes, e.g. when the scale changes from 1.1 to 1.2.
   */
  instanceKey: string;
  values: Record<string, string | number>;
}

/**
 * True when the transform shows the pattern mirrored (wrong side up). Uses the
 * sign of the determinant, so it also works after 90° rotations.
 */
export function isMirrored(m: Matrix): boolean {
  return m.get(0, 0) * m.get(1, 1) - m.get(0, 1) * m.get(1, 0) < 0;
}

/** Degrees the line is away from horizontal, in [0, 90]. */
export function degreesFromHorizontal(line: Line): number {
  let a = Math.abs(angleDeg(line)) % 180;
  if (a > 90) a = 180 - a;
  return a;
}

export function evaluateWarnings(input: WarningInput): Warning[] {
  const warnings: Warning[] = [];
  if (input.isCalibrating || !input.hasFile) {
    return warnings;
  }
  if (!input.calibrationVerified) {
    warnings.push({
      id: "calibrationUnverified",
      instanceKey: "calibrationUnverified",
      values: {},
    });
  }
  if (Math.abs(input.patternScale - 1) > 1e-9) {
    const scale = input.patternScale.toFixed(2);
    warnings.push({
      id: "scaleNotOne",
      instanceKey: `scaleNotOne:${scale}`,
      values: { scale },
    });
  }
  if (input.mirrored) {
    warnings.push({ id: "mirrored", instanceKey: "mirrored", values: {} });
  }
  if (input.lineThickness >= THICK_LINE_THRESHOLD) {
    warnings.push({
      id: "thickLines",
      instanceKey: `thickLines:${input.lineThickness}`,
      values: { px: input.lineThickness },
    });
  }
  if (input.selectedLine) {
    const off = degreesFromHorizontal(input.selectedLine);
    const [a, b] = input.selectedLine;
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    // Ignore lines too short to have a meaningful direction.
    if (off > GRAINLINE_TOLERANCE_DEG && length > 4) {
      warnings.push({
        id: "grainlineOff",
        instanceKey: "grainlineOff",
        values: { degrees: off.toFixed(1) },
      });
    }
  }
  if (input.svgDpiAssumed && input.svgDpi !== null) {
    warnings.push({
      id: "svgAssumedDpi",
      instanceKey: `svgAssumedDpi:${input.svgDpi}`,
      values: { dpi: input.svgDpi },
    });
  }
  return warnings;
}

/** Remove silenced warnings and occurrences dismissed this session. */
export function visibleWarnings(
  warnings: Warning[],
  silenced: readonly WarningId[],
  dismissed: readonly string[],
): Warning[] {
  return warnings.filter(
    (w) => !silenced.includes(w.id) && !dismissed.includes(w.instanceKey),
  );
}
