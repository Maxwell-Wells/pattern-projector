import { DriftReference } from "./drift";
import { LineColourName } from "./contrast";
import { Point } from "@/_lib/point";

export const CAMERA_SETTINGS_KEY = "cameraSettings";
export const DRIFT_REFERENCE_KEY = "cameraReference";
export const LINE_COLOUR_KEY = "lineColourOverride";
export const POINTS_BEFORE_CAMERA_KEY = "pointsBeforeCamera";

export interface CameraSettings {
  deviceId: string | null;
  markerSizeMm: number;
  insetMm: number;
  paper: "A4" | "Letter";
  /** Passive marker check while the page is idle. Off by default. */
  idleCheck: boolean;
  idleMinutes: number;
  driftThresholdMm: number;
}

export const DEFAULT_CAMERA_SETTINGS: CameraSettings = {
  deviceId: null,
  markerSizeMm: 50,
  insetMm: 15,
  paper: "A4",
  idleCheck: false,
  idleMinutes: 5,
  driftThresholdMm: 1,
};

function read<T>(key: string): T | null {
  try {
    const s = localStorage.getItem(key);
    return s ? (JSON.parse(s) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage full or unavailable: the feature degrades, nothing else depends on it
  }
}

export function loadCameraSettings(): CameraSettings {
  return { ...DEFAULT_CAMERA_SETTINGS, ...(read<Partial<CameraSettings>>(CAMERA_SETTINGS_KEY) ?? {}) };
}

export function saveCameraSettings(s: CameraSettings) {
  write(CAMERA_SETTINGS_KEY, s);
}

export function loadDriftReference(): DriftReference | null {
  const r = read<DriftReference>(DRIFT_REFERENCE_KEY);
  return r && r.version === 1 ? r : null;
}

export function saveDriftReference(r: DriftReference) {
  write(DRIFT_REFERENCE_KEY, r);
}

export function loadLineColour(): LineColourName | null {
  return read<LineColourName>(LINE_COLOUR_KEY);
}

export function saveLineColour(c: LineColourName | null) {
  if (c === null) localStorage.removeItem(LINE_COLOUR_KEY);
  else write(LINE_COLOUR_KEY, c);
}

export function savePointsBackup(p: Point[]) {
  write(POINTS_BEFORE_CAMERA_KEY, p);
}

export function loadPointsBackup(): Point[] | null {
  return read<Point[]>(POINTS_BEFORE_CAMERA_KEY);
}
