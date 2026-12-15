/**
 * Steps of the guided calibration and the layout of the orientation check.
 * The orientation check makes a mirrored or upside-down projector visible: a
 * 4-corner calibration happily takes on a mirror image, and every piece is
 * then cut on the wrong side while still measuring true.
 */
import { Point } from "@/_lib/point";

/** localStorage: "done" or "skipped" once the guide was finished or skipped. */
export const WIZARD_STORAGE_KEY = "calibrationWizard";

export const CALIBRATION_GUIDE_STEPS = [
  "mount",
  "connect",
  "focus",
  "orientation",
  "keystone",
  "size",
  "drag",
  "verify",
] as const;

export type CalibrationGuideStep = (typeof CALIBRATION_GUIDE_STEPS)[number];

/**
 * Steps that ask a yes/no question about what is on the table. They have no
 * plain "Next": answering "yes" moves on, so the check can't be clicked past.
 */
export function needsAnswer(step: CalibrationGuideStep): boolean {
  return step === "orientation" || step === "verify";
}

export interface OrientationLayout {
  /** Font size in px for the main sentence. */
  fontSize: number;
  /** Where the main sentence is centred. */
  text: Point;
  /** The arrow to the right: from, to (to.x > from.x). */
  arrow: [Point, Point];
  /** Where the "right" label is centred (just above the arrow). */
  rightLabel: Point;
  /** Where the "top" label is centred (near the top edge). */
  topLabel: Point;
}

/** Positions for the orientation check on a canvas of the given size. */
export function orientationLayout(
  width: number,
  height: number,
): OrientationLayout {
  const fontSize = Math.max(24, Math.round(Math.min(width, height) * 0.09));
  const cx = width / 2;
  const cy = height / 2;
  const arrowY = cy + fontSize * 1.6;
  return {
    fontSize,
    text: { x: cx, y: cy },
    arrow: [
      { x: width * 0.3, y: arrowY },
      { x: width * 0.85, y: arrowY },
    ],
    rightLabel: { x: width * 0.575, y: arrowY - fontSize * 0.5 },
    topLabel: { x: cx, y: Math.max(fontSize, height * 0.12) },
  };
}
