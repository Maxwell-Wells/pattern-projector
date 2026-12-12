import { Point } from "@/_lib/point";
import { Correspondence, PhotoCalibration, imageToWorld } from "./calibration";
import { RgbaImage } from "./raster";

export const UNITS = { mm: 1, cm: 10, in: 25.4 } as const;
export type Unit = keyof typeof UNITS;

export interface RefPoint {
  id: number;
  image: Point;
  /** Table position in mm; null until the user has entered it. */
  world: Point | null;
  /** The point was clicked in another photo too; its table position comes from there. */
  shared?: { photoId: number; image: Point };
}

export interface PhotoState {
  id: number;
  name: string;
  /** Stable key for remembering the marked points (name + size). */
  key: string;
  image: RgbaImage;
  url: string;
  mode: "grid" | "sheet";
  refs: RefPoint[];
  lines: Point[][];
  sheetOffset: Point;
}

/** What is saved to localStorage for a photo (never the pixels). */
export interface SavedMarks {
  mode: "grid" | "sheet";
  refs: RefPoint[];
  lines: Point[][];
  sheetOffset: Point;
}

export const marksKey = (key: string) => `digitizeMarks:${key}`;

/**
 * Turns a photo's reference points into correspondences, taking the table
 * position of shared points from the photo they were clicked in. Points whose
 * position is not known yet are left out.
 */
export function resolveRefs(
  photo: PhotoState,
  cals: Map<number, PhotoCalibration | null>,
): Correspondence[] {
  const out: Correspondence[] = [];
  for (const ref of photo.refs) {
    if (ref.shared) {
      const cal = cals.get(ref.shared.photoId);
      if (cal)
        out.push({
          image: ref.image,
          world: imageToWorld(cal, ref.shared.image),
        });
    } else if (
      ref.world &&
      Number.isFinite(ref.world.x) &&
      Number.isFinite(ref.world.y)
    ) {
      out.push({ image: ref.image, world: ref.world });
    }
  }
  return out;
}

export function formatUnit(mm: number, unit: Unit): string {
  return String(+(mm / UNITS[unit]).toFixed(unit === "in" ? 4 : 3));
}

export function parseUnit(text: string, unit: Unit): number | null {
  const v = Number(text.trim().replace(",", "."));
  return text.trim() !== "" && Number.isFinite(v) ? v * UNITS[unit] : null;
}
