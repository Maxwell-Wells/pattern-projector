/**
 * Export scene (AFT-05): turns the pieces of the open file, as currently
 * arranged, into a flat, renderer-independent description in **pt**
 * (1/72 inch), y down, origin at the top-left of the export page. The PDF,
 * SVG, DXF and PNG writers all consume this one model, so every format shows
 * the same arrangement at the same scale.
 *
 * Pure: no DOM, no React.
 */
import {
  MirrorRule,
  Nap,
  Piece,
  PT_TO_PX,
  Pt,
  PtLine,
  PtRect,
  geometry,
  grainDecoration,
  fitFontSize,
  pieceMatrix,
  materialKey,
  Material,
} from "../pieces";

const { apply, applyAll, bounds, compose, scaling, translation } = geometry;
type Affine = geometry.Affine;

export const PT_PER_MM = 72 / 25.4;
export const PT_PER_INCH = 72;
export const MM_PER_PT = 25.4 / 72;
/** Edge of the metric test square. */
export const TEST_SQUARE_MM = 100;
/** Edge of the imperial test square. */
export const TEST_SQUARE_IN = 4;

export function mmToPt(mm: number): number {
  return mm * PT_PER_MM;
}
export function ptToMm(pt: number): number {
  return pt * MM_PER_PT;
}

/** A marking attached to a piece (notch, drill point, internal line, text). */
export interface ExportMarking {
  kind: "notch" | "point" | "line" | "text";
  /** Points in export pt. */
  points: Pt[];
  text?: string;
}

export interface ExportCut {
  material: string;
  quantity: number;
  pair: boolean;
}

export interface ExportPiece {
  id: string;
  /** 1-based position in cutting order. */
  index: number;
  name: string;
  number: string;
  size: string;
  /** Total copies over all materials. */
  quantity: number;
  cuts: ExportCut[];
  onFold: boolean;
  oneWay: boolean;
  notes: string;
  /** Placed mirrored on the table. */
  mirrored: boolean;
  /** Cut from the source page (as opposed to a dimension-only shape). */
  raster: boolean;
  /** Closed outline, export pt. */
  outline: Pt[];
  holes: Pt[][];
  /** Region of the source page to show (raster pieces), export pt. */
  clip: Pt[];
  grainline: PtLine | null;
  /** Grainline extended across the piece, with its arrowheads (triangles). */
  grain: { line: PtLine; arrows: Pt[][] } | null;
  foldLine: PtLine | null;
  markings: ExportMarking[];
  labelLines: string[];
  labelPoint: Pt;
  labelSize: number;
  /** piece-local pt (source frame) → export pt. */
  matrix: Affine;
  bounds: PtRect;
}

export interface TestSquare {
  x: number;
  y: number;
  size: number;
  label: string;
}

export interface ExportModel {
  /** Page size, pt. */
  width: number;
  height: number;
  pieces: ExportPiece[];
  testSquares: TestSquare[];
  /** Footer lines (source credit, copyright, personal-use note), pre-wrapped. */
  credits: string[];
  /** Region of the page that holds the pieces (without footer), pt. */
  content: PtRect;
  patternScale: number;
  sourceName: string;
}

export interface ModelOptions {
  patternScale: number;
  sourceName: string;
  /** Margin around everything, mm. Default 15. */
  marginMm?: number;
  testSquares?: boolean;
  /** Designer copyright detected on the source page. Always exported. */
  copyright?: string[];
  /** Extra credit typed by the user. */
  extraCredit?: string;
  exportedAt?: Date;
}

/** Read optional markings stored on a piece by later features, defensively. */
export function readMarkings(piece: Piece, m: Affine): ExportMarking[] {
  const raw = (piece as unknown as { markings?: unknown }).markings;
  if (!Array.isArray(raw)) return [];
  const out: ExportMarking[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const it = item as {
      kind?: unknown;
      points?: unknown;
      point?: unknown;
      at?: unknown;
      text?: unknown;
    };
    const kind =
      it.kind === "notch" ||
      it.kind === "point" ||
      it.kind === "line" ||
      it.kind === "text"
        ? it.kind
        : "point";
    const list = Array.isArray(it.points)
      ? it.points
      : [it.point ?? it.at].filter(Boolean);
    const pts: Pt[] = [];
    for (const p of list as { x?: unknown; y?: unknown }[]) {
      if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) {
        pts.push(apply(m, { x: p.x as number, y: p.y as number }));
      }
    }
    if (pts.length === 0) continue;
    out.push({
      kind,
      points: pts,
      text: typeof it.text === "string" ? it.text : undefined,
    });
  }
  return out;
}

function materialLabel(cut: Piece["cuts"][number]): string {
  if (cut.material === Material.Custom) {
    return cut.customMaterial?.trim() || "custom";
  }
  return cut.material;
}

export function pieceTitle(piece: Pick<Piece, "name" | "number">): string {
  const name = piece.name.trim() || "Piece";
  return piece.number ? `${piece.number}. ${name}` : name;
}

/** Text lines of a piece label: title, size, cut requirements, warnings. */
export function labelTextLines(piece: Piece, mirrored: boolean): string[] {
  const lines = [pieceTitle(piece)];
  if (piece.size.trim()) lines.push(`Size ${piece.size.trim()}`);
  for (const c of piece.cuts) {
    let s = `Cut ${c.quantity} ${materialLabel(c)}`;
    if (c.quantity > 1) s += c.mirrorRule === MirrorRule.Pair ? " (pair)" : "";
    lines.push(s);
  }
  if (piece.onFold) lines.push("Place on fold");
  if (mirrored) lines.push("(mirrored)");
  if (!piece.grainline) lines.push("No grainline");
  return lines;
}

/** Word-wrap `text` to at most `max` characters per line. */
export function wrapText(text: string, max: number): string[] {
  const out: string[] = [];
  for (const para of text.split(/\r?\n/)) {
    let line = "";
    for (const word of para.split(/\s+/).filter(Boolean)) {
      if (line && line.length + 1 + word.length > max) {
        out.push(line);
        line = word;
      } else {
        line = line ? `${line} ${word}` : word;
      }
    }
    if (line) out.push(line);
  }
  return out;
}

export const CREDIT_LINE_CHARS = 100;

/**
 * Footer lines of every export (D#26): always the source file name, the
 * designer's copyright text when it was detected, and a note that this is a
 * personal copy.
 */
export function creditLines(opts: {
  sourceName: string;
  copyright?: string[];
  extraCredit?: string;
  patternScale: number;
  exportedAt?: Date;
}): string[] {
  const lines: string[] = [];
  lines.push(...wrapText(`Source file: ${opts.sourceName}`, CREDIT_LINE_CHARS));
  for (const c of opts.copyright ?? []) {
    if (c.trim()) lines.push(...wrapText(c.trim(), CREDIT_LINE_CHARS));
  }
  if (opts.extraCredit?.trim()) {
    lines.push(...wrapText(opts.extraCredit.trim(), CREDIT_LINE_CHARS));
  }
  if (Math.abs(opts.patternScale - 1) > 1e-6) {
    lines.push(
      `Pattern scale ${(opts.patternScale * 100).toFixed(1)}%: pieces cut from the pattern are scaled by this factor.`,
    );
  }
  lines.push(
    `Personal copy exported from Pattern Projector${
      opts.exportedAt ? " on " + opts.exportedAt.toISOString().slice(0, 10) : ""
    }. Not for redistribution.`,
  );
  return lines;
}

export const FOOTER_LINE_PT = 9;
const TEST_GAP_MM = 10;
const MIN_WIDTH_MM = 170;

/** Build the export model for the pieces as currently arranged. */
export function buildExportModel(
  pieces: Piece[],
  opts: ModelOptions,
): ExportModel {
  const s = opts.patternScale > 0 ? opts.patternScale : 1;
  const margin = mmToPt(opts.marginMm ?? 15);
  const toPt = scaling(1 / PT_TO_PX);

  // 1. Place everything at its natural (layout) position first.
  const raw = pieces.map((piece, i) => {
    const m = compose(toPt, pieceMatrix(piece, s));
    return { piece, m, i };
  });
  const pts: Pt[] = [];
  for (const { piece, m } of raw) {
    pts.push(...applyAll(m, piece.outline));
    if (piece.grainline) pts.push(...applyAll(m, piece.grainline));
  }
  const b: PtRect = pts.length
    ? bounds(pts)
    : { x: 0, y: 0, width: mmToPt(100), height: mmToPt(100) };
  const shift = translation(margin - b.x, margin - b.y);

  const credits = creditLines({
    sourceName: opts.sourceName,
    copyright: opts.copyright,
    extraCredit: opts.extraCredit,
    patternScale: s,
    exportedAt: opts.exportedAt,
  });

  const out: ExportPiece[] = raw.map(({ piece, m, i }) => {
    const matrix = compose(shift, m);
    const mirrored = piece.placement.mirrored;
    const outline = applyAll(matrix, piece.outline);
    const holes = (piece.holes ?? []).map((h) => applyAll(matrix, h));
    const clipSrc =
      piece.source.kind === "raster" && piece.source.clip?.length
        ? piece.source.clip
        : piece.outline;
    const lines = labelTextLines(piece, mirrored);
    const pole =
      outline.length >= 3
        ? geometry.poleOfInaccessibility(outline, holes, 0.5)
        : { point: apply(matrix, piece.anchor), distance: 0 };
    const grain = grainDecoration(piece, matrix, 0, 9);
    const cuts = piece.cuts.map((c) => ({
      material: materialLabel(c),
      quantity: c.quantity,
      pair: c.mirrorRule === MirrorRule.Pair,
    }));
    return {
      id: piece.id,
      index: i + 1,
      name: piece.name,
      number: piece.number,
      size: piece.size,
      quantity: cuts.reduce((n, c) => n + c.quantity, 0),
      cuts,
      onFold: piece.onFold,
      oneWay: piece.nap === Nap.OneWay,
      notes: piece.notes,
      mirrored,
      raster: piece.source.kind === "raster",
      outline,
      holes,
      clip: applyAll(matrix, clipSrc),
      grainline: piece.grainline
        ? (applyAll(matrix, piece.grainline) as PtLine)
        : null,
      grain: grain
        ? {
            line: grain.line,
            arrows: grain.arrows.map((a) => [a.tip, a.left, a.right]),
          }
        : null,
      foldLine:
        piece.onFold && piece.foldLine
          ? (applyAll(matrix, piece.foldLine) as PtLine)
          : null,
      markings: readMarkings(piece, matrix),
      labelLines: lines,
      labelPoint: pole.point,
      labelSize: fitFontSize(lines, 14, pole.distance, 4),
      matrix,
      bounds: bounds(outline.length ? outline : [pole.point]),
    };
  });

  const contentW = b.width;
  const contentH = b.height;
  const content: PtRect = {
    x: margin,
    y: margin,
    width: contentW,
    height: contentH,
  };

  const testSquares: TestSquare[] = [];
  let bottom = margin + contentH;
  let right = margin + contentW;
  if (opts.testSquares) {
    const gap = mmToPt(TEST_GAP_MM);
    const y = bottom + gap;
    const a = mmToPt(TEST_SQUARE_MM);
    const c = TEST_SQUARE_IN * PT_PER_INCH;
    testSquares.push({ x: margin, y, size: a, label: "10 cm" });
    testSquares.push({
      x: margin + a + gap,
      y,
      size: c,
      label: '4"',
    });
    bottom = y + Math.max(a, c) + 14; // room for the labels
    right = Math.max(right, margin + a + gap + c);
  }

  const footerH = credits.length * FOOTER_LINE_PT + 6;
  const width = Math.max(right + margin, mmToPt(MIN_WIDTH_MM));
  const height = bottom + 6 + footerH + margin / 2;

  return {
    width,
    height,
    pieces: out,
    testSquares,
    credits,
    content,
    patternScale: s,
    sourceName: opts.sourceName,
  };
}

/** Total cut copies grouped by material across the model. */
export function materialTotals(model: ExportModel): Map<string, number> {
  const totals = new Map<string, number>();
  for (const p of model.pieces) {
    for (const c of p.cuts) {
      const key = materialKey({
        material: Material.Custom,
        customMaterial: c.material,
      });
      totals.set(key, (totals.get(key) ?? 0) + c.quantity);
    }
  }
  return totals;
}

/** PDF page boxes are limited to 14400 units (200 inches). */
export const PDF_MAX_PT = 14400;
export function fitsPdfPage(model: Pick<ExportModel, "width" | "height">) {
  return model.width <= PDF_MAX_PT && model.height <= PDF_MAX_PT;
}

/** Strip characters the standard PDF fonts (WinAnsi) can't draw. */
export function latin1(text: string): string {
  let out = "";
  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 63;
    out += cp >= 32 && cp <= 255 && !(cp >= 127 && cp < 160) ? ch : "?";
  }
  return out;
}
