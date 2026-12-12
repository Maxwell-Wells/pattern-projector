import { CadCategory } from "./types";

/**
 * Layer numbers from AAMA DXF / ASTM D6673 ("Standard Practice for Pattern
 * Data Interchange—Data Exchange Format").
 */
export const AAMA_LAYERS: Record<number, CadCategory> = {
  1: CadCategory.Cut, // piece boundary (cut line)
  2: CadCategory.ConstructionPoint, // turn points
  3: CadCategory.ConstructionPoint, // curve points
  4: CadCategory.Notch, // notches
  5: CadCategory.Reference, // grade reference / alternate grade reference lines
  6: CadCategory.Mirror, // mirror (fold) line
  7: CadCategory.Grainline, // grain line
  8: CadCategory.Internal, // internal lines
  9: CadCategory.Reference, // stripe reference line
  10: CadCategory.Reference, // plaid reference line
  11: CadCategory.Internal, // internal cutouts
  13: CadCategory.DrillHole, // drill holes
  14: CadCategory.Sew, // sew lines
  15: CadCategory.Text, // annotation text
  80: CadCategory.Notch, // T-notch
  81: CadCategory.Notch, // castle notch
  82: CadCategory.Notch, // check notch
  83: CadCategory.Notch, // U-notch
  84: CadCategory.Validation, // boundary quality validation curves
  85: CadCategory.Validation, // internal quality validation curves
  86: CadCategory.Internal, // internal reference
};

/** The category of a DXF layer name, e.g. "14" → sew line. */
export function aamaCategory(layer: string): CadCategory {
  const trimmed = layer.trim();
  if (!/^\d+$/.test(trimmed)) return CadCategory.Other;
  return AAMA_LAYERS[Number(trimmed)] ?? CadCategory.Other;
}

/** True when the layer name is one of the AAMA layer numbers. */
export function isAamaLayer(layer: string): boolean {
  return aamaCategory(layer) !== CadCategory.Other;
}

/** Annotation keys that ParsedPiece exposes as fields. */
const PIECE_KEYS: Record<string, "name" | "size" | "quantity" | "category" | "material"> = {
  "piece name": "name",
  "piece": "name",
  "size": "size",
  "quantity": "quantity",
  "qty": "quantity",
  "category": "category",
  "material": "material",
};

/** Keys that AAMA annotation text uses. Other "Key: value" text is not an annotation. */
const ANNOTATION_KEYS = new Set([
  ...Object.keys(PIECE_KEYS),
  "style name",
  "style",
  "creation date",
  "creation time",
  "author",
  "sample size",
  "grading rule table",
  "rule table",
  "units",
  "annotation",
  "description",
  "fabric",
  "piece category",
]);

/** Parses AAMA annotation text like "Piece Name: FRONT" into a key and value. */
export function parseAnnotation(
  text: string,
): { key: string; value: string } | null {
  const match = text.match(/^\s*([A-Za-z][A-Za-z ]*?)\s*:\s*(.*?)\s*$/);
  if (!match) return null;
  const key = match[1].replace(/\s+/g, " ");
  if (!ANNOTATION_KEYS.has(key.toLowerCase())) return null;
  return { key, value: match[2] };
}

/** The ParsedPiece field an annotation key fills, if any. */
export function pieceField(
  key: string,
): "name" | "size" | "quantity" | "category" | "material" | null {
  return PIECE_KEYS[key.toLowerCase()] ?? null;
}

/**
 * Millimetres per unit from an AAMA "Units:" annotation. ASTM D6673 files are
 * in inches ("ENGLISH") or millimetres ("METRIC").
 */
export function aamaUnitsMm(value: string): number | null {
  const v = value.trim().toUpperCase();
  if (v.startsWith("ENGLISH") || v === "INCH" || v === "INCHES") return 25.4;
  if (v.startsWith("METRIC") || v === "MM") return 1;
  if (v === "CM") return 10;
  return null;
}
