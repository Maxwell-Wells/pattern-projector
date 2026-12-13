import { Point } from "@/_lib/point";
import { Gray } from "./gray";

export interface ButtonRoi {
  id: string;
  /** Sample positions in camera pixels, spread across the button's area. */
  samples: Point[];
}

export interface ButtonMonitorOptions {
  /** Hand must cover the button this long before it counts, ms. */
  dwellMs: number;
  /** Fraction of samples that must differ from the baseline. */
  coverFraction: number;
  /** Minimum absolute grey-level change that counts as a difference. */
  minDiff: number;
  /** Baseline smoothing while the button is uncovered. */
  adapt: number;
}

export const DEFAULT_BUTTON_OPTIONS: ButtonMonitorOptions = {
  dwellMs: 1000,
  coverFraction: 0.5,
  minDiff: 22,
  adapt: 0.03,
};

export interface ButtonMonitor {
  rois: ButtonRoi[];
  options: ButtonMonitorOptions;
  baseline: Float32Array[];
  coveredSince: (number | null)[];
  armed: boolean[];
  primed: boolean;
}

export function createButtonMonitor(
  rois: ButtonRoi[],
  options: Partial<ButtonMonitorOptions> = {},
): ButtonMonitor {
  return {
    rois,
    options: { ...DEFAULT_BUTTON_OPTIONS, ...options },
    baseline: rois.map((r) => new Float32Array(r.samples.length)),
    coveredSince: rois.map(() => null),
    armed: rois.map(() => true),
    primed: false,
  };
}

function sampleAt(g: Gray, p: Point): number {
  // 3x3 box average for noise
  const x = Math.round(p.x);
  const y = Math.round(p.y);
  let s = 0;
  let n = 0;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const xx = x + dx;
      const yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= g.width || yy >= g.height) continue;
      s += g.data[yy * g.width + xx];
      n++;
    }
  }
  return n ? s / n : 0;
}

export interface MonitorStep {
  /** Fraction of each button's samples that differ from the baseline. */
  coverage: number[];
  /** Ids of buttons activated by this step (hand held over them for the dwell time). */
  fired: string[];
}

/**
 * Frame-differencing step. Call with each camera frame and a monotonic time.
 * A button fires once when it has been covered, alone, for `dwellMs`; it must
 * be uncovered again before it can fire again. Several buttons covered at the
 * same time (an arm sweeping across the table) never fire.
 */
export function stepButtonMonitor(
  m: ButtonMonitor,
  frame: Gray,
  nowMs: number,
): MonitorStep {
  const o = m.options;
  if (!m.primed) {
    m.rois.forEach((roi, i) => {
      roi.samples.forEach((p, j) => (m.baseline[i][j] = sampleAt(frame, p)));
    });
    m.primed = true;
    return { coverage: m.rois.map(() => 0), fired: [] };
  }
  const coverage = m.rois.map((roi, i) => {
    let diff = 0;
    for (let j = 0; j < roi.samples.length; j++) {
      const v = sampleAt(frame, roi.samples[j]);
      if (Math.abs(v - m.baseline[i][j]) > o.minDiff) diff++;
    }
    return roi.samples.length ? diff / roi.samples.length : 0;
  });
  const covered = coverage.map((c) => c >= o.coverFraction);
  const coveredCount = covered.filter(Boolean).length;
  const fired: string[] = [];
  m.rois.forEach((roi, i) => {
    if (!covered[i]) {
      m.coveredSince[i] = null;
      if (coverage[i] < o.coverFraction * 0.4) m.armed[i] = true;
      // slowly follow lighting changes while the button is clearly uncovered
      if (coverage[i] < 0.1) {
        roi.samples.forEach((p, j) => {
          m.baseline[i][j] += o.adapt * (sampleAt(frame, p) - m.baseline[i][j]);
        });
      }
      return;
    }
    if (coveredCount > 1) {
      m.coveredSince[i] = null;
      return;
    }
    if (m.coveredSince[i] === null) m.coveredSince[i] = nowMs;
    if (m.armed[i] && nowMs - (m.coveredSince[i] as number) >= o.dwellMs) {
      fired.push(roi.id);
      m.armed[i] = false;
    }
  });
  return { coverage, fired };
}

/** A regular grid of sample points inside a convex quadrilateral (corners in order). */
export function quadSamples(quad: Point[], n = 8): Point[] {
  const out: Point[] = [];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const u = (c + 0.5) / n;
      const v = (r + 0.5) / n;
      const top = {
        x: quad[0].x + (quad[1].x - quad[0].x) * u,
        y: quad[0].y + (quad[1].y - quad[0].y) * u,
      };
      const bottom = {
        x: quad[3].x + (quad[2].x - quad[3].x) * u,
        y: quad[3].y + (quad[2].y - quad[3].y) * u,
      };
      out.push({
        x: top.x + (bottom.x - top.x) * v,
        y: top.y + (bottom.y - top.y) * v,
      });
    }
  }
  return out;
}
