import { LineStyle } from "@/_lib/line-styles";
import { Point } from "@/_lib/point";
import { ScaleCheckResult } from "@/_lib/scale-check";

export type DetectedSquare = Omit<ScaleCheckResult, "date" | "source">;

/** What a viewer (PDF or SVG) found in the open file. */
export interface PatternAnalysis {
  styles: LineStyle[];
  /** Test square found automatically, or null. */
  testSquare: DetectedSquare | null;
}

/** Queries a viewer answers about the open file, in pattern coordinates. */
export interface PatternAnalyzer {
  /** Style key of the line nearest to `p` (pattern CSS px), or null. */
  hitTestStyle: (p: Point, tolerance: number) => string | null;
}
