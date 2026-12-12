/**
 * Projected label text for chalk or pen (TRK-03): short text such as
 * "BACK L 2/2 ↑" and where to put it (inside the cut line along a chosen
 * edge, i.e. in the seam allowance), in layout px.
 */
import {
  Affine,
  apply,
  applyAll,
  compose,
  dist,
  invert,
  normalizeDeg,
  pointInPolygon,
} from "@/_lib/pieces/geometry";
import {
  Material,
  Nap,
  Piece,
  Pt,
  isMirroredCopy,
  materialKey,
} from "@/_lib/pieces/model";
import { nextUncutCopy } from "@/_lib/pieces/cutting";
import { pieceMatrix } from "@/_lib/pieces/transform";

export interface ChalkSettings {
  enabled: boolean;
  /** Cap height of the text on the table, mm. */
  sizeMm: number;
  /** First copy of a pair (as drawn) is called L, the mirrored one R. */
  firstIsLeft: boolean;
}

export const defaultChalkSettings: ChalkSettings = {
  enabled: false,
  sizeMm: 12,
  firstIsLeft: true,
};

export const CHALK_SETTINGS_KEY = "chalkLabelSettings";

export function parseChalkSettings(json: string | null): ChalkSettings {
  const d = { ...defaultChalkSettings };
  if (!json) return d;
  try {
    const r = JSON.parse(json);
    return {
      enabled: r.enabled === true,
      sizeMm:
        typeof r.sizeMm === "number" && r.sizeMm >= 4 && r.sizeMm <= 60
          ? r.sizeMm
          : d.sizeMm,
      firstIsLeft: r.firstIsLeft !== false,
    };
  } catch {
    return d;
  }
}

const ARROWS: Record<number, string> = {
  0: "→",
  45: "↘",
  90: "↓",
  135: "↙",
  180: "←",
  [-135]: "↖",
  [-90]: "↑",
  [-45]: "↗",
};

/**
 * Arrow glyph for a grain direction, given its angle relative to the text
 * baseline (degrees, clockwise on screen, 0 = pointing along the text).
 * Two-way grain gets a double-headed arrow.
 */
export function grainGlyph(relativeDeg: number, oneWay: boolean): string {
  let a = Math.round(normalizeDeg(relativeDeg) / 45) * 45;
  if (a > 180) a -= 360;
  if (a === -180) a = 180;
  if (oneWay) return ARROWS[a] ?? "→";
  const m = ((a % 180) + 180) % 180;
  return { 0: "↔", 45: "⤡", 90: "↕", 135: "⤢" }[m] ?? "↔";
}

function shortName(name: string, max = 12): string {
  const n = name.trim().toLocaleUpperCase();
  return n.length <= max ? n : n.slice(0, max).trim();
}

/** The copy the label is about: the next uncut one, else the last. */
export function labelCopy(piece: Piece, activeMaterial: string | null) {
  const next = nextUncutCopy(piece, activeMaterial);
  const cut =
    (next && piece.cuts.find((c) => c.id === next.cutId)) ??
    (activeMaterial
      ? piece.cuts.find((c) => materialKey(c) === activeMaterial)
      : undefined) ??
    piece.cuts[piece.cuts.length - 1];
  if (!cut) return null;
  return { cut, index: next ? next.index : cut.quantity - 1 };
}

/**
 * Text without the grain glyph, e.g. "BACK L 2/2" or "FACING 1/2 INT".
 * `override` replaces the generated name.
 */
export function chalkText(
  piece: Piece,
  settings: Pick<ChalkSettings, "firstIsLeft">,
  activeMaterial: string | null,
  override?: string,
): string {
  if (override && override.trim()) return override.trim();
  const copy = labelCopy(piece, activeMaterial);
  const parts = [shortName(piece.name || piece.number || "?")];
  if (copy) {
    const { cut, index } = copy;
    if (cut.mirrorRule === "pair" && !piece.onFold) {
      const mirrored = isMirroredCopy(cut, index);
      parts.push(mirrored === settings.firstIsLeft ? "R" : "L");
    }
    if (cut.quantity > 1) parts.push(`${index + 1}/${cut.quantity}`);
    if (piece.cuts.length > 1 && cut.material !== Material.Shell) {
      const m =
        cut.material === Material.Custom
          ? cut.customMaterial ?? ""
          : cut.material;
      parts.push(m.trim().slice(0, 3).toLocaleUpperCase());
    }
  }
  return parts.join(" ");
}

export interface Edge {
  index: number;
  a: Pt;
  b: Pt;
  length: number;
}

/** Outline edges sorted longest first (stable, independent of placement). */
export function edgesByLength(outline: Pt[]): Edge[] {
  const edges: Edge[] = outline.map((a, i) => {
    const b = outline[(i + 1) % outline.length];
    return { index: i, a, b, length: dist(a, b) };
  });
  return edges.sort((x, y) => y.length - x.length || x.index - y.index);
}

export interface ChalkPlacement {
  /** Text centre in layout px. */
  point: Pt;
  /** Baseline direction on the table, degrees in (-90, 90]. */
  tableAngle: number;
  /** Font size in layout px (shrunk to fit short edges). */
  fontPx: number;
  /** Grain direction relative to the baseline, if the piece has a grainline. */
  grainRelative: number | null;
}

/**
 * Place the text just inside the cut line along the `edgeChoice`-th longest
 * edge, reading upright on the table. `global` maps layout px to table px.
 */
export function chalkPlacement(
  piece: Piece,
  patternScale: number,
  global: Affine,
  edgeChoice: number,
  fontPx: number,
  textLength: number,
): ChalkPlacement | null {
  if (piece.outline.length < 3) return null;
  const edges = edgesByLength(piece.outline).filter((e) => e.length > 1e-6);
  if (!edges.length) return null;
  const e = edges[((edgeChoice % edges.length) + edges.length) % edges.length];
  const T = compose(global, pieceMatrix(piece, patternScale));
  const a = apply(T, e.a);
  const b = apply(T, e.b);
  const len = dist(a, b);
  let angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
  if (angle > 90) angle -= 180;
  else if (angle <= -90) angle += 180;
  const dir = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const poly = applyAll(T, piece.outline);
  const probe = Math.max(2, fontPx * 0.3);
  let n = { x: -dir.y, y: dir.x };
  const inside = (p: Pt) => pointInPolygon(p, poly);
  if (!inside({ x: mid.x + n.x * probe, y: mid.y + n.y * probe })) {
    n = { x: -n.x, y: -n.y };
  }
  // Shrink the text so it fits on short edges (never below 40%).
  const fit = Math.min(
    1,
    (len * 0.9) / Math.max(1, textLength * fontPx * 0.62),
  );
  const size = fontPx * Math.max(0.4, fit);
  const inset = size * 0.85;
  const table = { x: mid.x + n.x * inset, y: mid.y + n.y * inset };
  let grainRelative: number | null = null;
  if (piece.grainline) {
    const g0 = apply(T, piece.grainline[0]);
    const g1 = apply(T, piece.grainline[1]);
    const ga = (Math.atan2(g1.y - g0.y, g1.x - g0.x) * 180) / Math.PI;
    grainRelative = normalizeDeg(ga - angle);
  }
  return {
    point: apply(invert(global), table),
    tableAngle: angle,
    fontPx: size,
    grainRelative,
  };
}

/** Full label text including the grain glyph. */
export function chalkLabel(
  piece: Piece,
  settings: Pick<ChalkSettings, "firstIsLeft">,
  activeMaterial: string | null,
  override: string | undefined,
  grainRelative: number | null,
): string {
  const text = chalkText(piece, settings, activeMaterial, override);
  if (grainRelative === null || (override && override.trim())) return text;
  return `${text} ${grainGlyph(grainRelative, piece.nap === Nap.OneWay)}`;
}
