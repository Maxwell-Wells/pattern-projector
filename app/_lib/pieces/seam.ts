/**
 * Seam-allowance model (EDIT-01, DISP-04) on top of the piece model.
 *
 * Non-destructive (D#8): `piece.outline` is never changed. The seam line and
 * the cut line are computed from it on demand:
 *
 *   working outline = outline + truing point adjustments (EDIT-10)
 *   seam line       = working outline moved per edge by (adjust − existing)
 *   cut line        = seam line + allowance per edge, patternmaker corners,
 *                     hem fold-back, dart caps
 *
 * All stored lengths are true measurements in pt. Raster pieces are drawn at
 * the pattern scale, so widths are divided by it in piece-local space; a
 * typed allowance is never scaled (D#1).
 */
import { Pt } from "./model";
import type { Piece } from "./model";
import {
  CORNER_STYLES,
  CornerStyle,
  EdgeOffset,
  applyDartCap,
  detectCorners,
  offsetOutline,
  polylineLength,
  splitEdges,
} from "./offset";

export type EdgeKind = "seam" | "hem" | "fold" | "none";
export const EDGE_KINDS: EdgeKind[] = ["seam", "hem", "fold", "none"];

export interface EdgeSpec {
  kind: EdgeKind;
  /** Allowance in pt; null = the piece (or project) default for the kind. */
  allowance: number | null;
  /** Allowance already included in the outline, in pt; null = piece default. */
  existing: number | null;
  /** Move this edge's seam line outward (+) or inward (−), in pt (EDIT-08). */
  adjust: number;
  /** Corner at the END of this edge. */
  corner: CornerStyle;
}

export interface DartSpec {
  id: string;
  /** End of the first leg on the seam line (piece-local). */
  legA: Pt;
  apex: Pt;
  legB: Pt;
  pressToward: "A" | "B";
}

export interface SeamSpec {
  enabled: boolean;
  /** Corner positions (piece-local), resolved to the nearest outline vertex. */
  corners: Pt[];
  /** One per corner: edges[i] runs from corners[i] to corners[i+1]. */
  edges: EdgeSpec[];
  /** Piece default seam allowance (pt); null = project default. */
  allowance: number | null;
  /** Piece default hem allowance (pt); null = project default. */
  hemAllowance: number | null;
  /** Allowance included in the outline (pt), removed first ("remove existing"). */
  existing: number;
  darts: DartSpec[];
  /** Truing adjustments: vertex at `at` (original position) moved by `d`. */
  vertexOffsets: { at: Pt; d: Pt }[];
}

/** Project-wide defaults, per file (open question E12: ask once per project). */
export interface SeamDefaults {
  allowance: number;
  hemAllowance: number;
  /** Whether the user has chosen them (otherwise the panel asks). */
  chosen: boolean;
}

export const PT_PER_MM = 72 / 25.4;

export function defaultSeamDefaults(): SeamDefaults {
  return {
    allowance: 15 * PT_PER_MM,
    hemAllowance: 40 * PT_PER_MM,
    chosen: false,
  };
}

export function seamDefaultsKey(fileName: string): string {
  return `seamDefaults:${fileName}`;
}

/** Common allowances: label and pt. */
export const ALLOWANCE_PRESETS: { label: string; pt: number }[] = [
  { label: "6 mm", pt: 6 * PT_PER_MM },
  { label: "1 cm", pt: 10 * PT_PER_MM },
  { label: "1.5 cm", pt: 15 * PT_PER_MM },
  { label: "2 cm", pt: 20 * PT_PER_MM },
  { label: "2.5 cm", pt: 25 * PT_PER_MM },
  { label: "3 cm", pt: 30 * PT_PER_MM },
  { label: "4 cm", pt: 40 * PT_PER_MM },
  { label: '1/4"', pt: 18 },
  { label: '3/8"', pt: 27 },
  { label: '1/2"', pt: 36 },
  { label: '5/8"', pt: 45 },
  { label: '1"', pt: 72 },
  { label: '1 1/4"', pt: 90 },
  { label: '1 1/2"', pt: 108 },
  { label: '2"', pt: 144 },
];

export function parseSeamDefaults(json: string | null): SeamDefaults {
  const d = defaultSeamDefaults();
  if (!json) return d;
  try {
    const raw = JSON.parse(json);
    return {
      allowance: nonNeg(raw?.allowance, d.allowance),
      hemAllowance: nonNeg(raw?.hemAllowance, d.hemAllowance),
      chosen: !!raw?.chosen,
    };
  } catch {
    return d;
  }
}

// ---------------------------------------------------------------------------
// Display settings (DISP-04), global
// ---------------------------------------------------------------------------

export type SeamLinesShown = "both" | "cut" | "seam";

export interface SeamDisplaySettings {
  /** Which lines to project. */
  lines: SeamLinesShown;
  /** Which line is drawn bold and solid (open question E1). */
  primary: "cut" | "seam";
  /** Hide the printed page outside the cut line (and outside the original piece). */
  trimRaster: boolean;
  /** Show edge numbers and allowance widths while editing. */
  edgeLabels: boolean;
}

export const SEAM_SETTINGS_KEY = "seamDisplaySettings";

export function defaultSeamDisplaySettings(): SeamDisplaySettings {
  return { lines: "both", primary: "cut", trimRaster: true, edgeLabels: true };
}

export function parseSeamDisplaySettings(
  json: string | null,
): SeamDisplaySettings {
  const d = defaultSeamDisplaySettings();
  if (!json) return d;
  try {
    const raw = JSON.parse(json);
    return {
      lines: ["both", "cut", "seam"].includes(raw?.lines) ? raw.lines : d.lines,
      primary: raw?.primary === "seam" ? "seam" : "cut",
      trimRaster:
        typeof raw?.trimRaster === "boolean" ? raw.trimRaster : d.trimRaster,
      edgeLabels:
        typeof raw?.edgeLabels === "boolean" ? raw.edgeLabels : d.edgeLabels,
    };
  } catch {
    return d;
  }
}

/**
 * Line styles in layout px. Cut and seam differ in dash AND width, never
 * only in colour (D#19).
 */
export function seamLineStyles(s: SeamDisplaySettings): {
  cut: LineStyle | null;
  seam: LineStyle | null;
} {
  const bold: LineStyle = { width: 3, dash: null, halo: 7 };
  const thin: LineStyle = { width: 1.75, dash: "12 7", halo: 4.5 };
  const thinDot: LineStyle = { width: 1.75, dash: "3 5", halo: 4.5 };
  const cut = s.primary === "cut" ? bold : thinDot;
  const seam = s.primary === "seam" ? bold : thin;
  return {
    cut: s.lines === "seam" ? null : cut,
    seam: s.lines === "cut" ? null : seam,
  };
}

export interface LineStyle {
  width: number;
  dash: string | null;
  /** Width of the contrasting halo drawn underneath. */
  halo: number;
}

// ---------------------------------------------------------------------------
// Spec helpers
// ---------------------------------------------------------------------------

export function defaultEdgeSpec(partial: Partial<EdgeSpec> = {}): EdgeSpec {
  return {
    kind: "seam",
    allowance: null,
    existing: null,
    adjust: 0,
    corner: "auto",
    ...partial,
  };
}

/** A new spec with detected corners and default edges. */
export function newSeamSpec(
  outline: Pt[],
  partial: Partial<SeamSpec> = {},
): SeamSpec {
  const idx = detectCorners(outline);
  const corners = idx.map((i) => outline[i]);
  return {
    enabled: true,
    corners,
    edges: (corners.length ? corners : [null]).map(() => defaultEdgeSpec()),
    allowance: null,
    hemAllowance: null,
    existing: 0,
    darts: [],
    vertexOffsets: [],
    ...partial,
  };
}

function nearestIndex(poly: Pt[], p: Pt): { i: number; d: number } {
  let i = -1;
  let d = Infinity;
  poly.forEach((q, j) => {
    const dd = Math.hypot(q.x - p.x, q.y - p.y);
    if (dd < d) {
      d = dd;
      i = j;
    }
  });
  return { i, d };
}

/**
 * Corner vertex indices of `outline` for the spec's corner points, with the
 * edge specs aligned to them. Corners that can't be found (more than
 * `tolerance` pt from any vertex) are dropped together with their edge.
 */
export function resolveCorners(
  outline: Pt[],
  spec: Pick<SeamSpec, "corners" | "edges">,
  tolerance = 3,
): { indices: number[]; edges: EdgeSpec[] } {
  const pairs: { i: number; e: EdgeSpec }[] = [];
  spec.corners.forEach((c, k) => {
    const { i, d } = nearestIndex(outline, c);
    if (i >= 0 && d <= tolerance && !pairs.some((p) => p.i === i)) {
      pairs.push({ i, e: spec.edges[k] ?? defaultEdgeSpec() });
    }
  });
  pairs.sort((a, b) => a.i - b.i);
  if (pairs.length === 0) {
    return { indices: [], edges: [spec.edges[0] ?? defaultEdgeSpec()] };
  }
  return { indices: pairs.map((p) => p.i), edges: pairs.map((p) => p.e) };
}

/** Add or remove a corner at outline vertex `vertex`. */
export function toggleCorner(
  spec: SeamSpec,
  outline: Pt[],
  vertex: number,
): SeamSpec {
  const { indices, edges } = resolveCorners(outline, spec);
  const at = indices.indexOf(vertex);
  if (at >= 0) {
    // Remove: the previous edge absorbs this one.
    const ni = indices.filter((_, k) => k !== at);
    const prev = (at - 1 + indices.length) % indices.length;
    const ne = edges.filter((_, k) => k !== at);
    if (ni.length && edges[prev] && prev !== at) {
      ne[ni.indexOf(indices[prev])] = {
        ...edges[prev],
        corner: edges[at].corner,
      };
    }
    return {
      ...spec,
      corners: ni.map((i) => outline[i]),
      edges: ni.length ? ne : [edges[0] ?? defaultEdgeSpec()],
    };
  }
  // Insert: split the edge containing `vertex`; both halves keep its spec.
  if (indices.length === 0) {
    return {
      ...spec,
      corners: [outline[vertex]],
      edges: [{ ...(edges[0] ?? defaultEdgeSpec()) }],
    };
  }
  // Edge k contains the vertex (wrapping to the last edge before corner 0).
  let k = indices.length - 1;
  for (let j = 0; j < indices.length; j++) if (indices[j] < vertex) k = j;
  const ni = [...indices, vertex].sort((x, y) => x - y);
  const ne: EdgeSpec[] = ni.map((i) => {
    // Second half keeps the original end-corner style...
    if (i === vertex) return { ...edges[k] };
    // ...first half ends at the new corner.
    if (i === indices[k]) return { ...edges[k], corner: "auto" };
    return edges[indices.indexOf(i)];
  });
  return { ...spec, corners: ni.map((i) => outline[i]), edges: ne };
}

/** Outline with truing adjustments applied. */
export function workingOutline(
  outline: Pt[],
  spec: Pick<SeamSpec, "vertexOffsets"> | undefined,
): Pt[] {
  if (!spec || spec.vertexOffsets.length === 0) return outline;
  const out = outline.slice();
  for (const o of spec.vertexOffsets) {
    const { i, d } = nearestIndex(outline, o.at);
    if (i >= 0 && d < 0.01) {
      out[i] = { x: outline[i].x + o.d.x, y: outline[i].y + o.d.y };
    }
  }
  return out;
}

/** Set the truing offset of the vertex at `index` of the original outline. */
export function setVertexOffset(
  spec: SeamSpec,
  outline: Pt[],
  index: number,
  d: Pt,
): SeamSpec {
  const at = outline[index];
  if (!at) return spec;
  const rest = spec.vertexOffsets.filter(
    (o) => Math.hypot(o.at.x - at.x, o.at.y - at.y) >= 0.01,
  );
  if (Math.hypot(d.x, d.y) < 1e-6) return { ...spec, vertexOffsets: rest };
  return { ...spec, vertexOffsets: [...rest, { at, d }] };
}

export function edgeAllowance(
  e: EdgeSpec,
  spec: SeamSpec,
  defaults: SeamDefaults,
): number {
  if (e.kind === "fold" || e.kind === "none") return 0;
  if (e.allowance !== null) return e.allowance;
  if (e.kind === "hem") return spec.hemAllowance ?? defaults.hemAllowance;
  return spec.allowance ?? defaults.allowance;
}

export function edgeExisting(e: EdgeSpec, spec: SeamSpec): number {
  if (e.kind === "fold") return 0;
  return e.existing ?? spec.existing;
}

export interface SeamGeometry {
  /** Outline with truing adjustments (piece-local). */
  working: Pt[];
  /** Seam (stitching) line, piece-local. */
  seam: Pt[];
  /** Cut line, piece-local. */
  cut: Pt[];
  /** Seam line split into edges (aligned with `edges`). */
  seamEdges: Pt[][];
  /** Corner indices into `working`. */
  corners: number[];
  edges: EdgeSpec[];
  /** True allowance per edge (pt). */
  allowances: number[];
  /** Seam-line length per edge, true pt. */
  lengths: number[];
  /** Darts whose cap couldn't be shaped. */
  dartIssues: string[];
  /** Whether the cut line differs from the original outline. */
  changed: boolean;
}

/**
 * Compute the seam and cut lines of a piece. `sizeScale` is the factor from
 * piece-local pt to true pt (the pattern scale for raster pieces, else 1).
 */
export function seamGeometry(
  outline: Pt[],
  spec: SeamSpec,
  defaults: SeamDefaults,
  sizeScale = 1,
): SeamGeometry {
  const k = sizeScale > 0 ? sizeScale : 1;
  const working = workingOutline(outline, spec);
  const { indices, edges } = resolveCorners(working, spec, 3 / k);
  const allowances = edges.map((e) => edgeAllowance(e, spec, defaults));
  const shifts = edges.map((e) => (e.adjust - edgeExisting(e, spec)) / k);
  let seam = working;
  let seamCorners = indices;
  if (shifts.some((s) => Math.abs(s) > 1e-9)) {
    const r = offsetOutline(
      working,
      indices,
      shifts.map((w) => ({ width: w, corner: "miter" as CornerStyle })),
    );
    seam = r.polygon;
    seamCorners = increasing(
      r.cornerPoints.map((p) => nearestIndex(seam, p).i),
    );
  }
  const offs: EdgeOffset[] = edges.map((e, i) => ({
    width: allowances[i] / k,
    hem: e.kind === "hem",
    corner: e.corner,
  }));
  let cut = seam;
  if (allowances.some((a) => a > 1e-9)) {
    cut = offsetOutline(seam, seamCorners, offs).polygon;
  }
  const dartIssues: string[] = [];
  for (const d of spec.darts) {
    const capped = applyDartCap(cut, d);
    if (capped) cut = capped;
    else dartIssues.push(d.id);
  }
  const seamEdges = splitEdges(seam, seamCorners);
  return {
    working,
    seam,
    cut,
    seamEdges,
    corners: seamCorners,
    edges,
    allowances,
    lengths: seamEdges.map((e) => polylineLength(e) * k),
    dartIssues,
    changed: cut !== outline,
  };
}

/**
 * Corner indices must increase to keep edge i ↔ spec i. A loop removed at
 * the start can rotate them; then sort (rare, edges may shift).
 */
export function increasing(idx: number[]): number[] {
  const ok = idx.every((v, i) => i === 0 || v > idx[i - 1]);
  return ok ? idx : Array.from(new Set(idx)).sort((a, b) => a - b);
}

/** Seam geometry of a piece, or null when it has no (enabled) spec. */
export function pieceSeamGeometry(
  piece: Pick<Piece, "outline" | "seam">,
  defaults: SeamDefaults,
  sizeScale: number,
): SeamGeometry | null {
  if (!piece.seam?.enabled) return null;
  return seamGeometry(piece.outline, piece.seam, defaults, sizeScale);
}

/**
 * The piece as it is cut: with a seam allowance on, its outline is the cut
 * line. Used by the fabric layout (nesting, collisions, yardage) and the
 * export, so they include the allowance. A raster piece keeps its original
 * outline as the clip, so no extra page area shows inside the allowance.
 * Returns the piece itself when there is no seam geometry.
 */
export function withCutLine(
  piece: Piece,
  geometry: SeamGeometry | null | undefined,
): Piece {
  if (!geometry || geometry.cut.length < 3) return piece;
  const source =
    piece.source.kind === "raster" && !piece.source.clip?.length
      ? { ...piece.source, clip: piece.outline }
      : piece.source;
  return { ...piece, outline: geometry.cut, source };
}

// ---------------------------------------------------------------------------
// Parsing
// ---------------------------------------------------------------------------

function nonNeg(v: unknown, fallback: number): number {
  return typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : fallback;
}
function finite(v: unknown, fallback: number): number {
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}
function pt(v: any): Pt | null {
  if (!v || typeof v !== "object") return null;
  const x = finite(v.x, NaN);
  const y = finite(v.y, NaN);
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
}
function ptList(v: unknown): Pt[] {
  return Array.isArray(v) ? v.map(pt).filter((p): p is Pt => p !== null) : [];
}
function nullableNonNeg(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null;
}

export function sanitizeEdgeSpec(v: any): EdgeSpec {
  return defaultEdgeSpec({
    kind: EDGE_KINDS.includes(v?.kind) ? v.kind : "seam",
    allowance: nullableNonNeg(v?.allowance),
    existing: nullableNonNeg(v?.existing),
    adjust: finite(v?.adjust, 0),
    corner: CORNER_STYLES.includes(v?.corner) ? v.corner : "auto",
  });
}

export function sanitizeSeamSpec(v: any): SeamSpec | undefined {
  if (!v || typeof v !== "object") return undefined;
  const corners = ptList(v.corners);
  const rawEdges = Array.isArray(v.edges) ? v.edges : [];
  const edges = (corners.length ? corners : [null]).map((_, i) =>
    sanitizeEdgeSpec(rawEdges[i]),
  );
  const darts: DartSpec[] = Array.isArray(v.darts)
    ? v.darts
        .map((d: any) => {
          const legA = pt(d?.legA);
          const apex = pt(d?.apex);
          const legB = pt(d?.legB);
          if (!legA || !apex || !legB) return null;
          return {
            id: typeof d.id === "string" ? d.id : String(Math.random()),
            legA,
            apex,
            legB,
            pressToward: d.pressToward === "B" ? "B" : "A",
          };
        })
        .filter((d: DartSpec | null): d is DartSpec => d !== null)
    : [];
  const vertexOffsets = Array.isArray(v.vertexOffsets)
    ? v.vertexOffsets
        .map((o: any) => {
          const at = pt(o?.at);
          const d = pt(o?.d);
          return at && d ? { at, d } : null;
        })
        .filter((o: unknown): o is { at: Pt; d: Pt } => o !== null)
    : [];
  return {
    enabled: v.enabled !== false,
    corners,
    edges,
    allowance: nullableNonNeg(v.allowance),
    hemAllowance: nullableNonNeg(v.hemAllowance),
    existing: nonNeg(v.existing, 0),
    darts,
    vertexOffsets,
  };
}

// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------

const FRACTIONS: [number, string][] = [
  [0, ""],
  [1 / 8, "1/8"],
  [1 / 4, "1/4"],
  [3 / 8, "3/8"],
  [1 / 2, "1/2"],
  [5 / 8, "5/8"],
  [3 / 4, "3/4"],
  [7 / 8, "7/8"],
];

/** "1.5 cm", "6 mm", '5/8"', '1 1/4"', '0.3"'. */
export function formatLength(ptValue: number, unit: "in" | "cm"): string {
  const sign = ptValue < 0 ? "−" : "";
  const v = Math.abs(ptValue);
  if (unit === "cm") {
    const mm = v / PT_PER_MM;
    if (mm < 10 && Math.abs(mm - Math.round(mm)) < 0.05)
      return `${sign}${Math.round(mm)} mm`;
    return `${sign}${Number((mm / 10).toFixed(2))} cm`;
  }
  const inches = v / 72;
  const whole = Math.floor(inches + 1e-6);
  const frac = inches - whole;
  const match = FRACTIONS.find(([f]) => Math.abs(frac - f) < 0.004);
  if (Math.abs(frac - 1) < 0.004) return `${sign}${whole + 1}"`;
  if (match) {
    if (!match[1]) return `${sign}${whole}"`;
    return `${sign}${whole ? `${whole} ` : ""}${match[1]}"`;
  }
  return `${sign}${Number(inches.toFixed(3))}"`;
}
