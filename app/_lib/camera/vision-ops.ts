import { DetectedMarker, detectMarkers } from "./markers";
import { DotResult, detectDot } from "./dots";
import { Gray } from "./gray";
import { MatchResult, Template, matchTemplate } from "./tracking";
import { Point } from "@/_lib/point";

/** Operations that can run on the main thread or in the vision worker. */
export interface VisionOps {
  markers: { in: { gray: Gray }; out: DetectedMarker[] };
  dot: { in: { frame: Gray; dark: Gray }; out: DotResult };
  track: {
    in: {
      gray: Gray;
      items: { template: Template; at: Point; radius: number }[];
    };
    out: (MatchResult | null)[];
  };
}

export type VisionOp = keyof VisionOps;

export function runVisionOp<K extends VisionOp>(
  op: K,
  input: VisionOps[K]["in"],
): VisionOps[K]["out"] {
  switch (op) {
    case "markers":
      return detectMarkers((input as VisionOps["markers"]["in"]).gray);
    case "dot": {
      const i = input as VisionOps["dot"]["in"];
      return detectDot(i.frame, i.dark);
    }
    case "track": {
      const i = input as VisionOps["track"]["in"];
      return i.items.map((it) =>
        matchTemplate(i.gray, it.template, it.at.x, it.at.y, it.radius),
      );
    }
  }
  throw new Error(`Unknown op ${String(op)}`);
}
