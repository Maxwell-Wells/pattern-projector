import { CameraApi } from "@/_hooks/use-camera";
import { DriftReference } from "@/_lib/camera/drift";
import { CameraSettings } from "@/_lib/camera/storage";
import { Gray } from "@/_lib/camera/gray";
import { VisionClient } from "@/_lib/camera/vision-client";
import { DotResult } from "@/_lib/camera/dots";
import { Point } from "@/_lib/point";
import { Matrix } from "ml-matrix";

/** What the projection window shows while the camera is measuring. */
export type CaptureOverlay =
  | { kind: "black" }
  | { kind: "dot"; x: number; y: number }
  | null;

export interface CameraSession {
  camera: CameraApi;
  vision: VisionClient;
  settings: CameraSettings;
  updateSettings: (patch: Partial<CameraSettings>) => void;
  matWidthMm: number;
  matHeightMm: number;
  /** Current calibration corners (page pixels), TL TR BR BL. */
  points: Point[];
  /** Replace the calibration corners; the previous ones are backed up first. */
  applyPoints: (points: Point[]) => void;
  restorePoints: () => boolean;
  reference: DriftReference | null;
  setReference: (r: DriftReference | null) => void;
  setOverlay: (o: CaptureOverlay) => void;
  /** Aborts a running capture sequence when set. */
  cancelRef: { current: boolean };
  /** Existing local transform of the pattern, and the setter (POS-06 re-align on request only). */
  localTransform: Matrix;
  setLocalTransform: (m: Matrix) => void;
  cycleTheme: () => void;
  lineColour: string | null;
  setLineColour: (c: string | null) => void;
  /** Brief, non-modal status text shown near the camera button. */
  notify: (msg: string, level?: "info" | "warn") => void;
  /** Passive marker drift check (no projection changes). */
  runPassiveDriftCheck: () => Promise<void>;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const SETTLE_MS = 450;

/** Projector shows black; returns the averaged dark frame. */
export async function captureDark(s: CameraSession): Promise<Gray | null> {
  s.setOverlay({ kind: "black" });
  await sleep(700);
  if (s.cancelRef.current) return null;
  return s.camera.grabAveraged(4, 90);
}

export async function captureDot(
  s: CameraSession,
  p: Point,
  dark: Gray,
): Promise<DotResult | null> {
  s.setOverlay({ kind: "dot", x: p.x, y: p.y });
  await sleep(SETTLE_MS);
  if (s.cancelRef.current) return null;
  const frame = await s.camera.grabAveraged(3, 70);
  if (!frame || s.cancelRef.current) return null;
  return s.vision.run("dot", { frame, dark });
}

export function mmPerUnit(unit: string): number {
  return unit === "CM" ? 10 : 25.4;
}

