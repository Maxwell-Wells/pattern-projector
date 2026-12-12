import { Point } from "@/_lib/point";
import { Bounds } from "./calibration";
import { SheetSpec } from "./fiducials";
import {
  CalibrateRequest,
  RectifyRequestPhoto,
  TraceOptions,
  runCalibrate,
  runDetectSheet,
  runRectify,
  runTrace,
} from "./pipeline";
import { RgbaImage } from "./raster";

/** Messages understood by the digitize worker (and by the main-thread fallback). */
export type DigitizeRequest =
  | { op: "calibrate"; req: CalibrateRequest }
  | { op: "detectSheet"; image: RgbaImage; spec: SheetSpec; offset: Point }
  | { op: "rectify"; photos: RectifyRequestPhoto[]; dpi: number }
  | {
      op: "trace";
      image: RgbaImage;
      dpi: number;
      bounds: Bounds;
      options: TraceOptions;
    };

export function dispatch(r: DigitizeRequest): unknown {
  switch (r.op) {
    case "calibrate":
      return runCalibrate(r.req);
    case "detectSheet":
      return runDetectSheet(r.image, r.spec, r.offset);
    case "rectify":
      return runRectify(r.photos, r.dpi);
    case "trace":
      return runTrace(r.image, r.dpi, r.bounds, r.options);
  }
}
