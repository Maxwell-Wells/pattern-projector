/**
 * Quilting maths (NICHE-02): cut sizes of common units with seam allowance,
 * strip sets with sub-cuts, rotary-cut step lists, fussy-cut windows,
 * "cut N identical" and whole-quilt yardage per fabric. Pure. All lengths are
 * in pt (1/72 in) unless noted.
 */
import { PT_PER_CM, PT_PER_INCH } from "../pieces/shapes";
import { createShapePiece } from "../pieces/create";
import { setQuantity } from "../pieces/cutting";
import { Material, MirrorRule, Piece, Pt, materialKey } from "../pieces/model";
import { bounds } from "../pieces/geometry";

export type LengthUnit = "in" | "cm";

/** Default quilting seam allowance: 1/4 in. */
export const QUILT_ALLOWANCE_PT = PT_PER_INCH / 4;
/** Default usable fabric width (selvage to selvage, 42 in) in pt. */
export const DEFAULT_WOF_PT = 42 * PT_PER_INCH;

export function ptToUnit(pt: number, unit: LengthUnit): number {
  return pt / (unit === "cm" ? PT_PER_CM : PT_PER_INCH);
}

export function unitToPt(v: number, unit: LengthUnit): number {
  return v * (unit === "cm" ? PT_PER_CM : PT_PER_INCH);
}

/** Inches as a quilter writes them: nearest 1/8, e.g. `2 1/2"`. */
export function formatInches(inches: number, denominator = 8): string {
  const eighths = Math.round(inches * denominator);
  const whole = Math.floor(eighths / denominator);
  let num = eighths - whole * denominator;
  let den = denominator;
  while (num > 0 && num % 2 === 0 && den % 2 === 0) {
    num /= 2;
    den /= 2;
  }
  if (num === 0) return `${whole}"`;
  return whole === 0 ? `${num}/${den}"` : `${whole} ${num}/${den}"`;
}

export function formatLength(pt: number, unit: LengthUnit): string {
  if (unit === "in") return formatInches(pt / PT_PER_INCH);
  return `${(Math.round((pt / PT_PER_CM) * 10) / 10).toString()} cm`;
}

export type FabricRole = "a" | "b";

export interface QuiltCut {
  /** Fabric name (becomes a custom material). */
  fabric: string;
  name: string;
  /** Cut size in pt. */
  width: number;
  height: number;
  quantity: number;
  /** Long strips are cut across the fabric width. */
  strip?: boolean;
}

/** A rotary-cut step, translated by the UI via its key. */
export interface RotaryStep {
  key:
    | "cutSquares"
    | "cutRects"
    | "cutStrips"
    | "subCut"
    | "hstSew"
    | "qstSew"
    | "trim"
    | "gooseSew"
    | "surplus";
  values: Record<string, string | number>;
}

export interface UnitPlan {
  kind: "square" | "hst" | "qst" | "geese" | "strips";
  cuts: QuiltCut[];
  steps: RotaryStep[];
  /** Number of finished units the plan yields (at least the requested count). */
  yields: number;
}

interface CommonArgs {
  /** Number of finished units wanted. */
  count: number;
  /** Seam allowance in pt (default 1/4 in). */
  allowance?: number;
  unit?: LengthUnit;
  fabricA?: string;
  fabricB?: string;
}

const fmt = (pt: number, unit: LengthUnit) => formatLength(pt, unit);
const n = (v: number) => Math.max(1, Math.ceil(v - 1e-9));

/** Plain squares: cut size = finished + 2 allowances. */
export function squareUnit(args: CommonArgs & { finished: number }): UnitPlan {
  const a = args.allowance ?? QUILT_ALLOWANCE_PT;
  const unit = args.unit ?? "in";
  const size = args.finished + 2 * a;
  const fabric = args.fabricA ?? "Fabric A";
  const count = n(args.count);
  return {
    kind: "square",
    cuts: [
      { fabric, name: "Square", width: size, height: size, quantity: count },
    ],
    steps: [
      {
        key: "cutSquares",
        values: { count, size: fmt(size, unit), fabric },
      },
    ],
    yields: count,
  };
}

/**
 * Half-square triangles, two at a time: a square of finished + 3.5 allowances
 * (7/8 in more than finished at 1/4 in), cut once on the diagonal after
 * sewing; trimmed to finished + 2 allowances.
 */
export function hstUnit(args: CommonArgs & { finished: number }): UnitPlan {
  const a = args.allowance ?? QUILT_ALLOWANCE_PT;
  const unit = args.unit ?? "in";
  const size = args.finished + 3.5 * a;
  const trim = args.finished + 2 * a;
  const fa = args.fabricA ?? "Fabric A";
  const fb = args.fabricB ?? "Fabric B";
  const squares = n(args.count / 2);
  return {
    kind: "hst",
    cuts: [
      {
        fabric: fa,
        name: "HST square",
        width: size,
        height: size,
        quantity: squares,
      },
      {
        fabric: fb,
        name: "HST square",
        width: size,
        height: size,
        quantity: squares,
      },
    ],
    steps: [
      {
        key: "cutSquares",
        values: { count: squares, size: fmt(size, unit), fabric: fa },
      },
      {
        key: "cutSquares",
        values: { count: squares, size: fmt(size, unit), fabric: fb },
      },
      { key: "hstSew", values: { allowance: fmt(a, unit) } },
      { key: "trim", values: { size: fmt(trim, unit) } },
    ],
    yields: squares * 2,
  };
}

/**
 * Quarter-square triangles, four at a time: a square of finished (long edge)
 * + 5 allowances (1 1/4 in more at 1/4 in), cut on both diagonals.
 */
export function qstUnit(args: CommonArgs & { finished: number }): UnitPlan {
  const a = args.allowance ?? QUILT_ALLOWANCE_PT;
  const unit = args.unit ?? "in";
  const size = args.finished + 5 * a;
  const fa = args.fabricA ?? "Fabric A";
  const fb = args.fabricB ?? "Fabric B";
  const squares = n(args.count / 4);
  return {
    kind: "qst",
    cuts: [
      {
        fabric: fa,
        name: "QST square",
        width: size,
        height: size,
        quantity: squares,
      },
      {
        fabric: fb,
        name: "QST square",
        width: size,
        height: size,
        quantity: squares,
      },
    ],
    steps: [
      {
        key: "cutSquares",
        values: { count: squares, size: fmt(size, unit), fabric: fa },
      },
      {
        key: "cutSquares",
        values: { count: squares, size: fmt(size, unit), fabric: fb },
      },
      { key: "qstSew", values: { allowance: fmt(a, unit) } },
    ],
    yields: squares * 4,
  };
}

/**
 * Flying geese by the stitch-and-flip method: one rectangle of finished
 * width/height + 2 allowances and two squares of finished height + 2
 * allowances. The finished width defaults to twice the height.
 */
export function flyingGeeseUnit(
  args: CommonArgs & { finishedHeight: number; finishedWidth?: number },
): UnitPlan {
  const a = args.allowance ?? QUILT_ALLOWANCE_PT;
  const unit = args.unit ?? "in";
  const w = (args.finishedWidth ?? args.finishedHeight * 2) + 2 * a;
  const h = args.finishedHeight + 2 * a;
  const fa = args.fabricA ?? "Fabric A";
  const fb = args.fabricB ?? "Fabric B";
  const count = n(args.count);
  return {
    kind: "geese",
    cuts: [
      {
        fabric: fa,
        name: "Goose rectangle",
        width: w,
        height: h,
        quantity: count,
      },
      {
        fabric: fb,
        name: "Sky square",
        width: h,
        height: h,
        quantity: count * 2,
      },
    ],
    steps: [
      {
        key: "cutRects",
        values: {
          count,
          width: fmt(w, unit),
          height: fmt(h, unit),
          fabric: fa,
        },
      },
      {
        key: "cutSquares",
        values: { count: count * 2, size: fmt(h, unit), fabric: fb },
      },
      { key: "gooseSew", values: {} },
    ],
    yields: count,
  };
}

/** How many sub-cuts of `length` fit across a usable fabric width. */
export function subCutsPerStrip(usableWidth: number, length: number): number {
  if (!(length > 0)) return 0;
  return Math.floor(usableWidth / length + 1e-9);
}

/**
 * Strip set with sub-cuts: strips of `cutWidth` across the fabric, each
 * sub-cut into pieces of `subLength`, until `count` pieces are made.
 */
export function stripSetUnit(args: {
  cutWidth: number;
  subLength: number;
  count: number;
  wof?: number;
  unit?: LengthUnit;
  fabric?: string;
}): UnitPlan | null {
  const wof = args.wof ?? DEFAULT_WOF_PT;
  const unit = args.unit ?? "in";
  const per = subCutsPerStrip(wof, args.subLength);
  if (per < 1 || !(args.cutWidth > 0)) return null;
  const count = n(args.count);
  const strips = Math.ceil(count / per);
  const fabric = args.fabric ?? "Fabric A";
  const steps: RotaryStep[] = [
    {
      key: "cutStrips",
      values: { count: strips, width: fmt(args.cutWidth, unit), fabric },
    },
    {
      key: "subCut",
      values: {
        per,
        width: fmt(args.cutWidth, unit),
        length: fmt(args.subLength, unit),
      },
    },
  ];
  const extra = strips * per - count;
  if (extra > 0) steps.push({ key: "surplus", values: { count: extra } });
  return {
    kind: "strips",
    cuts: [
      {
        fabric,
        name: "Strip",
        width: wof,
        height: args.cutWidth,
        quantity: strips,
        strip: true,
      },
    ],
    steps,
    yields: strips * per,
  };
}

/** Cut size of a fussy-cut window for a finished square. */
export function fussyWindowSize(
  finished: number,
  allowance = QUILT_ALLOWANCE_PT,
) {
  return { cut: finished + 2 * allowance, finished };
}

// ---------------------------------------------------------------------------
// Pieces from plans
// ---------------------------------------------------------------------------

/**
 * Dimension-only pieces for the cuts of a plan, stacked top to bottom around
 * `at` (pattern pt) with `gap` between them. Numbers continue after `existing`.
 */
export function piecesFromCuts(
  cuts: QuiltCut[],
  existing: Piece[],
  at: Pt,
  gap: number,
  now = Date.now(),
): Piece[] {
  const out: Piece[] = [];
  const heights = cuts.map((c) => c.height);
  const total = heights.reduce((s, h) => s + h, 0) + gap * (cuts.length - 1);
  let y = at.y - total / 2;
  cuts.forEach((c, i) => {
    const cy = y + c.height / 2;
    y += c.height + gap;
    const shape = c.strip
      ? ({
          type: "strip",
          width: c.height,
          length: c.width,
          bias: false,
        } as const)
      : ({ type: "rectangle", width: c.width, height: c.height } as const);
    let piece = createShapePiece({
      shape,
      at: { x: at.x, y: cy },
      pieces: [...existing, ...out],
      name: c.name,
      now: now + i,
    });
    const cut = piece.cuts[0];
    piece = setQuantity(
      {
        ...piece,
        cuts: [
          {
            ...cut,
            material: Material.Custom,
            customMaterial: c.fabric,
          },
        ],
      },
      cut.id,
      c.quantity,
    );
    out.push(piece);
  });
  return out;
}

/** A fussy-cut window piece: square outline with crosshair and finished square. */
export function fussyWindowPiece(args: {
  finished: number;
  allowance?: number;
  existing: Piece[];
  at: Pt;
  quantity?: number;
  now?: number;
}): Piece {
  const { cut } = fussyWindowSize(args.finished, args.allowance);
  let piece = createShapePiece({
    shape: { type: "rectangle", width: cut, height: cut },
    at: args.at,
    pieces: args.existing,
    name: "Fussy window",
    now: args.now,
  });
  const c = piece.cuts[0];
  piece = {
    ...piece,
    niche: { ...piece.niche, crosshair: true, finishedSize: args.finished },
    cuts: [{ ...c, mirrorRule: MirrorRule.Identical }],
  };
  return setQuantity(piece, c.id, args.quantity ?? 1);
}

/** "Cut N identical": set the first cut requirement to N identical copies. */
export function cutIdentical(piece: Piece, count: number): Piece {
  const first = piece.cuts[0];
  if (!first) return piece;
  return setQuantity(
    {
      ...piece,
      cuts: piece.cuts.map((c, i) =>
        i === 0 ? { ...c, mirrorRule: MirrorRule.Identical } : c,
      ),
    },
    first.id,
    count,
  );
}

// ---------------------------------------------------------------------------
// Yardage
// ---------------------------------------------------------------------------

export interface CutItem {
  /** Fabric key (materialKey) used to group. */
  key: string;
  material: Material;
  customMaterial?: string;
  /** Cut size in pt. */
  width: number;
  height: number;
  quantity: number;
}

/** Cut sizes of the pieces: shapes by dimensions, raster pieces by bounding box. */
export function pieceCutItems(pieces: Piece[], patternScale = 1): CutItem[] {
  const items: CutItem[] = [];
  for (const p of pieces) {
    let width: number;
    let height: number;
    if (p.source.kind === "shape") {
      const s = p.source.shape;
      if (s.type === "rectangle") {
        width = s.width;
        height = s.height;
      } else if (s.type === "strip") {
        width = s.length;
        height = s.width;
      } else {
        const b = bounds(p.outline);
        width = b.width;
        height = b.height;
      }
    } else {
      const b = bounds(p.outline);
      width = b.width * patternScale;
      height = b.height * patternScale;
    }
    for (const c of p.cuts) {
      items.push({
        key: materialKey(c),
        material: c.material,
        customMaterial: c.customMaterial,
        width,
        height,
        quantity: c.quantity,
      });
    }
  }
  return items;
}

export interface FabricYardage {
  key: string;
  material: Material;
  customMaterial?: string;
  /** Length of fabric needed along the selvage, in pt, before waste. */
  length: number;
  /** After waste, in pt. */
  lengthWithWaste: number;
  /** Rounded up to 1/8 yard (metres: 0.1 m) for buying. */
  buy: number;
  /** Some cut is wider than the fabric in both directions. */
  exceedsWidth: boolean;
  pieces: number;
}

/**
 * Length of fabric (along the selvage) needed to cut `quantity` pieces of
 * w × h across a fabric `wof` wide, cutting strips, whichever orientation
 * uses less. Returns exceeds = true if neither side fits the width.
 */
export function stripLength(
  w: number,
  h: number,
  quantity: number,
  wof: number,
): { length: number; exceeds: boolean } {
  const options: number[] = [];
  for (const [across, along] of [
    [w, h],
    [h, w],
  ]) {
    const per = Math.floor(wof / across + 1e-9);
    if (per >= 1) options.push(Math.ceil(quantity / per) * along);
  }
  if (options.length === 0) {
    return { length: quantity * Math.max(w, h), exceeds: true };
  }
  return { length: Math.min(...options), exceeds: false };
}

/**
 * Whole-quilt yardage per fabric by strip cutting. `waste` is a fraction
 * (e.g. 0.1 for 10%). `buy` is in yards for "in" and metres for "cm",
 * rounded up to 1/8 yard / 0.1 m.
 */
export function yardage(
  items: CutItem[],
  options: { wof?: number; waste?: number; unit?: LengthUnit } = {},
): FabricYardage[] {
  const wof = options.wof ?? DEFAULT_WOF_PT;
  const waste = options.waste ?? 0.1;
  const unit = options.unit ?? "in";
  const groups = new Map<string, FabricYardage>();
  for (const it of items) {
    if (!(it.width > 0) || !(it.height > 0) || it.quantity < 1) continue;
    const { length, exceeds } = stripLength(
      it.width,
      it.height,
      it.quantity,
      wof,
    );
    const g = groups.get(it.key) ?? {
      key: it.key,
      material: it.material,
      customMaterial: it.customMaterial,
      length: 0,
      lengthWithWaste: 0,
      buy: 0,
      exceedsWidth: false,
      pieces: 0,
    };
    g.length += length;
    g.exceedsWidth = g.exceedsWidth || exceeds;
    g.pieces += it.quantity;
    groups.set(it.key, g);
  }
  const result = [...groups.values()];
  for (const g of result) {
    g.lengthWithWaste = g.length * (1 + waste);
    if (unit === "in") {
      g.buy = Math.ceil((g.lengthWithWaste / PT_PER_INCH / 36) * 8 - 1e-9) / 8;
    } else {
      g.buy = Math.ceil((g.lengthWithWaste / PT_PER_CM / 100) * 10 - 1e-9) / 10;
    }
  }
  return result;
}
