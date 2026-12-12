import { buildCadDrawing, CadDrawing } from "./build";
import { isDxf, parseDxf } from "./dxf";
import { HpglOptions, isHpgl, parseHpgl } from "./hpgl";
import { CadParseResult, CadUnits } from "./types";

export * from "./types";
export { buildCadDrawing, flattenPath } from "./build";
export type { CadDrawing } from "./build";
export { parseDxf } from "./dxf";
export { parseHpgl, HPGL_UNITS_PER_MM } from "./hpgl";
export { aamaCategory, AAMA_LAYERS } from "./aama";

export const CAD_EXTENSIONS = [".dxf", ".plt", ".hpgl", ".hpg"];

export function isCadFileName(name: string): boolean {
  const lower = name.toLowerCase();
  return CAD_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

/** Units the user can choose for a DXF that doesn't state them. */
export const DXF_UNIT_CHOICES: { id: "mm" | "cm" | "in"; mmPerUnit: number }[] =
  [
    { id: "mm", mmPerUnit: 1 },
    { id: "cm", mmPerUnit: 10 },
    { id: "in", mmPerUnit: 25.4 },
  ];

/** Parses CAD text by its content (and the file name when it's ambiguous). */
export function parseCad(
  fileName: string,
  text: string,
  options: HpglOptions = {},
): CadParseResult {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".dxf") || isDxf(text)) return parseDxf(text);
  if (isHpgl(text) || /\.(plt|hpgl|hpg)$/.test(lower)) {
    return parseHpgl(text, options);
  }
  return parseDxf(text);
}

export function userUnits(mmPerUnit: number): CadUnits {
  return { mmPerUnit, source: "user" };
}

/** Parses and draws a file whose units are known; null when units are needed. */
export function renderCad(
  parsed: CadParseResult,
  units: CadUnits | null,
): CadDrawing | null {
  const u = units ?? parsed.units;
  return u ? buildCadDrawing(parsed, u) : null;
}
