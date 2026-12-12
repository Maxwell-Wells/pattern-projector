/**
 * Quilting unit generators (LAY-12): half-square triangles, quarter-square
 * triangles, flying geese, and strips with sub-cuts. Each returns
 * dimension-only cuts (squares, rectangles, strips) with quantities, the
 * way quilters cut them: squares cut on the diagonal after sewing.
 * Pure; pt. Sizes are FINISHED sizes; the seam allowance is added here.
 */
import { ShapeSpec } from "@/_lib/pieces/model";
import { PT_PER_MM } from "./model";

export interface QuiltCut {
  /** Message key suffix (Layout.quilt.cut.<kind>). */
  kind:
    | "hstSquare"
    | "qstSquare"
    | "geeseLarge"
    | "geeseSmall"
    | "geeseRect"
    | "geeseSky"
    | "strip";
  /** "A" / "B" for the two fabrics of a unit; "" for strips. */
  fabric: "A" | "B" | "";
  shape: ShapeSpec;
  quantity: number;
  /** Units produced per cut piece (informational). */
  yieldEach: number;
  /** Sub-cuts per strip (strips only). */
  subCuts?: { count: number; length: number };
}

const SQRT2 = Math.SQRT2;
const IN = 72;

/** Round up to 1/8 in (imperial) or 0.25 cm (metric). */
export function roundCut(v: number, unit: "in" | "cm"): number {
  const inc = unit === "in" ? IN / 8 : 2.5 * PT_PER_MM;
  return Math.ceil(v / inc - 1e-6) * inc;
}

/** HST square: finished + SA·(2 + √2) → 7/8" for a 1/4" seam. */
export function hstSquareSize(finished: number, sa: number, unit: "in" | "cm") {
  return roundCut(finished + sa * (2 + SQRT2), unit);
}

/** QST / large geese square: finished + SA·(2 + 2√2) → 1 1/4" for 1/4". */
export function qstSquareSize(finished: number, sa: number, unit: "in" | "cm") {
  return roundCut(finished + sa * (2 + 2 * SQRT2), unit);
}

function square(s: number): ShapeSpec {
  return { type: "rectangle", width: s, height: s };
}

/** n half-square triangles, two at a time (pair a square of A and B). */
export function halfSquareTriangles(
  n: number,
  finished: number,
  sa: number,
  unit: "in" | "cm",
): QuiltCut[] {
  const q = Math.ceil(Math.max(0, n) / 2);
  const s = hstSquareSize(finished, sa, unit);
  return (["A", "B"] as const).map((fabric) => ({
    kind: "hstSquare",
    fabric,
    shape: square(s),
    quantity: q,
    yieldEach: 2,
  }));
}

/** n quarter-square (hourglass) triangles, two per pair of squares. */
export function quarterSquareTriangles(
  n: number,
  finished: number,
  sa: number,
  unit: "in" | "cm",
): QuiltCut[] {
  const q = Math.ceil(Math.max(0, n) / 2);
  const s = qstSquareSize(finished, sa, unit);
  return (["A", "B"] as const).map((fabric) => ({
    kind: "qstSquare",
    fabric,
    shape: square(s),
    quantity: q,
    yieldEach: 2,
  }));
}

/**
 * n flying geese of finished width w × height h (w = 2h usually).
 * "fourAtATime": 1 large square (goose, A) + 4 small squares (sky, B) per 4.
 * "oneAtATime": 1 rectangle (A) + 2 squares (B) per goose.
 */
export function flyingGeese(
  n: number,
  w: number,
  h: number,
  sa: number,
  unit: "in" | "cm",
  method: "fourAtATime" | "oneAtATime",
): QuiltCut[] {
  const count = Math.max(0, Math.ceil(n));
  if (method === "fourAtATime") {
    const sets = Math.ceil(count / 4);
    return [
      {
        kind: "geeseLarge",
        fabric: "A",
        shape: square(qstSquareSize(w, sa, unit)),
        quantity: sets,
        yieldEach: 4,
      },
      {
        kind: "geeseSmall",
        fabric: "B",
        shape: square(hstSquareSize(h, sa, unit)),
        quantity: sets * 4,
        yieldEach: 1,
      },
    ];
  }
  return [
    {
      kind: "geeseRect",
      fabric: "A",
      shape: {
        type: "rectangle",
        width: roundCut(w + 2 * sa, unit),
        height: roundCut(h + 2 * sa, unit),
      },
      quantity: count,
      yieldEach: 1,
    },
    {
      kind: "geeseSky",
      fabric: "B",
      shape: square(roundCut(h + 2 * sa, unit)),
      quantity: count * 2,
      yieldEach: 1,
    },
  ];
}

/**
 * Strips across the width of fabric (WOF), sub-cut into n pieces of
 * finished size w × l (cut size adds 2·SA each way).
 */
export function stripsAndSubcuts(
  n: number,
  finishedWidth: number,
  finishedLength: number,
  sa: number,
  wof: number,
  unit: "in" | "cm",
): QuiltCut[] {
  const stripW = roundCut(finishedWidth + 2 * sa, unit);
  const subL = roundCut(finishedLength + 2 * sa, unit);
  const perStrip = Math.floor(wof / subL);
  if (perStrip < 1 || n <= 0) return [];
  return [
    {
      kind: "strip",
      fabric: "",
      shape: { type: "strip", width: stripW, length: wof, bias: false },
      quantity: Math.ceil(n / perStrip),
      yieldEach: perStrip,
      subCuts: { count: perStrip, length: subL },
    },
  ];
}
