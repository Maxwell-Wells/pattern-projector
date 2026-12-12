/**
 * Sectioning a layout that is longer than the projected table area.
 * Sections overlap by `overlap` so the cut edges of one section are visible
 * in the next for re-registration. Pure; pt.
 */
import { PtRect } from "@/_lib/pieces/model";

export interface Section {
  index: number;
  start: number;
  end: number;
}

export function sectionStep(tableLength: number, overlap: number): number {
  const o = Math.min(Math.max(0, overlap), tableLength * 0.5);
  return Math.max(1, tableLength - o);
}

export function sectionCount(
  usedLength: number,
  tableLength: number,
  overlap: number,
): number {
  if (tableLength <= 0 || usedLength <= tableLength) return 1;
  const step = sectionStep(tableLength, overlap);
  return 1 + Math.ceil((usedLength - tableLength) / step - 1e-9);
}

export function sectionAt(
  index: number,
  tableLength: number,
  overlap: number,
): Section {
  const start = Math.max(0, index) * sectionStep(tableLength, overlap);
  return { index, start, end: start + tableLength };
}

/** How a piece relates to a section. */
export function sectionRelation(
  box: PtRect,
  s: Section,
): "inside" | "outside" | "startsBefore" | "continuesAfter" | "both" {
  const x0 = box.x;
  const x1 = box.x + box.width;
  if (x1 <= s.start || x0 >= s.end) return "outside";
  const before = x0 < s.start - 0.5;
  const after = x1 > s.end + 0.5;
  if (before && after) return "both";
  if (before) return "startsBefore";
  if (after) return "continuesAfter";
  return "inside";
}
