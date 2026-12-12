import { Line } from "@/_lib/interfaces/line";

/**
 * Handle that the measure canvas exposes so other parts of the app (such as
 * the remote controller) can drive the line tool through the same code the
 * on-screen buttons use.
 */
export interface LineControls {
  /** Select the next line, wrapping around. False if there are no lines. */
  next(): boolean;
  /** Select the previous line, wrapping around. False if there are no lines. */
  prev(): boolean;
  /** Delete the selected line. False if no line is selected. */
  cut(): boolean;
  /** Lines in pattern space and the selected index (-1 for none). */
  snapshot(): { lines: Line[]; selected: number };
}

export interface LineSummary {
  count: number;
  selected: number;
}

/** Index of the line selected after "next"/"prev"; -1 when there are none. */
export function stepSelection(
  selected: number,
  count: number,
  direction: 1 | -1,
): number {
  if (count <= 0) return -1;
  if (selected < 0 || selected >= count) return direction === 1 ? 0 : count - 1;
  return (selected + direction + count) % count;
}

/** Fits a w x h area inside max x max, never upscaling. */
export function fitSize(
  w: number,
  h: number,
  max: number,
): { width: number; height: number; scale: number } {
  const scale = Math.min(1, max / Math.max(w, h));
  return {
    width: Math.max(1, Math.round(w * scale)),
    height: Math.max(1, Math.round(h * scale)),
    scale,
  };
}
