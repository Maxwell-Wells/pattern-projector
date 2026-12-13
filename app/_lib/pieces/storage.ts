/**
 * Versioned persistence of pieces (per file) and piece display settings
 * (global) in localStorage. Parsing is defensive: invalid records are
 * dropped individually instead of losing the whole file's pieces.
 */
import {
  sanitizeAlteration,
  sanitizeDerived as sanitizeGenerated,
  sanitizeFlags,
  sanitizeMarks as sanitizeAlterMarks,
} from "./alter/sanitize";
import {
  CutRequirement,
  Material,
  MirrorRule,
  Nap,
  Piece,
  PieceNiche,
  Pt,
  PtLine,
  ShapeSpec,
  newCutRequirement,
  resizeCutAt,
} from "./model";
import { sanitizeSeamSpec } from "./seam";
import { sanitizeDerived, sanitizeMarks } from "./derive";
import { sanitizeMarkings } from "./markings";

export const PIECES_STORAGE_VERSION = 2;

export interface PiecesDoc {
  version: typeof PIECES_STORAGE_VERSION;
  fileName: string;
  /** Pieces in cutting order. */
  pieces: Piece[];
  /** Last focused/selected piece, restored on reopen. */
  currentId: string | null;
  updatedAt: number;
}

export function piecesStorageKey(fileName: string): string {
  return `pieces:${fileName}`;
}

export const PIECE_SETTINGS_KEY = "pieceDisplaySettings";

export function emptyDoc(fileName: string): PiecesDoc {
  return {
    version: PIECES_STORAGE_VERSION,
    fileName,
    pieces: [],
    currentId: null,
    updatedAt: 0,
  };
}

export function serializeDoc(doc: PiecesDoc): string {
  return JSON.stringify(doc);
}

/**
 * Migrations from older versions: MIGRATIONS[n] upgrades a version-n object
 * to version n+1. Add an entry here whenever PIECES_STORAGE_VERSION changes.
 *
 * Schema history (one version number for every feature):
 * - v1: piece model; seam allowance, alterations and layout added optional
 *   fields without bumping (they are sanitized as optional extensions).
 *   The alterations feature stored blend/grade/proportional provenance in
 *   `derived`, which seam allowance uses for derived-piece links.
 * - v2: markings, checklist progress and the wrong-side flag (marking);
 *   alteration provenance moves from `derived` to `generated`.
 */
const ALTERATION_KINDS = ["blend", "grade", "proportional"];

function migratePieceV1(p: any): any {
  if (!p || typeof p !== "object") return p;
  const out: any = {
    ...p,
    markings: Array.isArray(p.markings) ? p.markings : [],
    markingsDone: Array.isArray(p.markingsDone) ? p.markingsDone : [],
    wrongSide: !!p.wrongSide,
  };
  const d = p.derived;
  if (
    d &&
    typeof d === "object" &&
    typeof d.sourceId !== "string" &&
    ALTERATION_KINDS.includes(d.kind)
  ) {
    if (!out.generated) out.generated = d;
    delete out.derived;
  }
  return out;
}

const MIGRATIONS: Record<number, (raw: any) => any> = {
  1: (raw) => ({
    ...raw,
    version: 2,
    pieces: Array.isArray(raw.pieces)
      ? raw.pieces.map(migratePieceV1)
      : raw.pieces,
  }),
};

export function parseDoc(json: string | null, fileName: string): PiecesDoc {
  if (!json) return emptyDoc(fileName);
  let raw: any;
  try {
    raw = JSON.parse(json);
  } catch {
    return emptyDoc(fileName);
  }
  return migrateDoc(raw, fileName);
}

export function migrateDoc(raw: any, fileName: string): PiecesDoc {
  if (!raw || typeof raw !== "object") return emptyDoc(fileName);
  let v =
    typeof raw.version === "number" ? raw.version : PIECES_STORAGE_VERSION;
  if (v > PIECES_STORAGE_VERSION) {
    // Written by a newer app version: read what we understand, best effort.
    v = PIECES_STORAGE_VERSION;
  }
  while (v < PIECES_STORAGE_VERSION) {
    const m = MIGRATIONS[v];
    if (!m) break;
    raw = m(raw);
    v++;
  }
  const pieces: Piece[] = Array.isArray(raw.pieces)
    ? raw.pieces
        .map(sanitizePiece)
        .filter((p: Piece | null): p is Piece => p !== null)
    : [];
  const currentId =
    typeof raw.currentId === "string" &&
    pieces.some((p) => p.id === raw.currentId)
      ? raw.currentId
      : null;
  return {
    version: PIECES_STORAGE_VERSION,
    fileName,
    pieces,
    currentId,
    updatedAt: num(raw.updatedAt, 0),
  };
}

function num(v: unknown, fallback: number): number {
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}

function str(v: unknown, fallback = ""): string {
  return typeof v === "string" ? v : fallback;
}

function pt(v: any): Pt | null {
  if (!v || typeof v !== "object") return null;
  const x = num(v.x, NaN);
  const y = num(v.y, NaN);
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
}

function pts(v: unknown): Pt[] | null {
  if (!Array.isArray(v)) return null;
  const out = v.map(pt);
  return out.every((p) => p !== null) ? (out as Pt[]) : null;
}

function line(v: unknown): PtLine | null {
  const p = pts(v);
  return p && p.length === 2 ? [p[0], p[1]] : null;
}

function oneOf<T extends string>(v: unknown, values: T[], fallback: T): T {
  return values.includes(v as T) ? (v as T) : fallback;
}

function sanitizeShape(v: any): ShapeSpec | null {
  if (!v || typeof v !== "object") return null;
  switch (v.type) {
    case "rectangle":
      return {
        type: "rectangle",
        width: num(v.width, 0),
        height: num(v.height, 0),
      };
    case "strip":
      return {
        type: "strip",
        width: num(v.width, 0),
        length: num(v.length, 0),
        bias: !!v.bias,
      };
    case "circle":
      return { type: "circle", radius: num(v.radius, 0) };
    case "ring":
      return {
        type: "ring",
        innerRadius: num(v.innerRadius, 0),
        length: num(v.length, 0),
        sweep: ([360, 180, 90].includes(v.sweep) ? v.sweep : 360) as
          | 360
          | 180
          | 90,
      };
  }
  return null;
}

function sanitizeCut(v: any): CutRequirement | null {
  if (!v || typeof v !== "object") return null;
  const quantity = Math.max(1, Math.floor(num(v.quantity, 1)));
  const cutAt = Array.isArray(v.cutAt)
    ? v.cutAt.map((t: unknown) => (typeof t === "number" ? t : null))
    : [];
  return {
    ...newCutRequirement({
      id: str(v.id) || undefined,
      material: oneOf(v.material, Object.values(Material), Material.Shell),
      customMaterial:
        typeof v.customMaterial === "string" ? v.customMaterial : undefined,
      quantity,
      mirrorRule: oneOf(
        v.mirrorRule,
        Object.values(MirrorRule),
        MirrorRule.Identical,
      ),
    }),
    // Keep cut marks even if the quantity shrank (never lose cut progress).
    cutAt: resizeCutAt(
      cutAt,
      Math.max(quantity, cutAt.filter((t: unknown) => t !== null).length),
    ),
    quantity: Math.max(
      quantity,
      cutAt.filter((t: unknown) => t !== null).length,
    ),
  };
}

function sanitizeMarkingState(
  v: any,
): Pick<Piece, "markings" | "markingsDone" | "wrongSide"> {
  const markings = sanitizeMarkings(v.markings);
  const ids = new Set(markings.map((m) => m.id));
  const done: string[] = Array.isArray(v.markingsDone)
    ? v.markingsDone.filter(
        (x: unknown): x is string => typeof x === "string" && ids.has(x),
      )
    : [];
  // Only keep the optional fields when they carry information.
  const out: Pick<Piece, "markings" | "markingsDone" | "wrongSide"> = {};
  if (markings.length) out.markings = markings;
  const keep = Array.from(new Set(done));
  if (keep.length) out.markingsDone = keep;
  if (v.wrongSide) out.wrongSide = true;
  return out;
}

export function sanitizePiece(v: any): Piece | null {
  if (!v || typeof v !== "object" || typeof v.id !== "string") return null;
  const outline = pts(v.outline);
  if (!outline || outline.length < 3) return null;
  let source: Piece["source"];
  const s = v.source ?? {};
  if (s.kind === "shape") {
    const shape = sanitizeShape(s.shape);
    if (!shape) return null;
    source = { kind: "shape", shape };
  } else if (s.kind === "vector") {
    source = { kind: "vector", origin: str(s.origin) };
  } else {
    source = {
      kind: "raster",
      fileName: str(s.fileName),
      method: oneOf(s.method, ["lasso", "polygon", "autodetect"], "polygon"),
      layoutSignature: str(s.layoutSignature),
      clip: pts(s.clip) ?? undefined,
    };
  }
  const holes = Array.isArray(v.holes)
    ? v.holes
        .map(pts)
        .filter((h: Pt[] | null): h is Pt[] => h !== null && h.length >= 3)
    : [];
  const cuts = Array.isArray(v.cuts)
    ? v.cuts
        .map(sanitizeCut)
        .filter((c: CutRequirement | null): c is CutRequirement => c !== null)
    : [];
  const p = v.placement ?? {};
  return {
    id: v.id,
    source,
    outline,
    holes,
    anchor: pt(v.anchor) ?? { x: 0, y: 0 },
    placement: {
      x: num(p.x, 0),
      y: num(p.y, 0),
      rotation: num(p.rotation, 0),
      mirrored: !!p.mirrored,
    },
    name: str(v.name),
    number: str(v.number),
    size: str(v.size),
    cuts: cuts.length ? cuts : [newCutRequirement()],
    onFold: !!v.onFold,
    foldLine: line(v.foldLine),
    grainline: line(v.grainline),
    nap: oneOf(v.nap, Object.values(Nap), Nap.Any),
    notes: str(v.notes),
    ...sanitizeMarkingState(v),
    ...(typeof v.recutOf === "string" ? { recutOf: v.recutOf } : {}),
    ...(sanitizeNiche(v.niche) ? { niche: sanitizeNiche(v.niche) } : {}),
    createdAt: num(v.createdAt, 0),
    ...optionalExtensions(v),
  };
}

/**
 * Optional fields added by later features; omitted when absent so old data
 * round-trips unchanged.
 *
 * `derived` is shared history: the seam-allowance branch stores a link to a
 * source piece there (`DerivedSpec`, has `sourceId`), while the alterations
 * branch stored blend/grade/proportional provenance there before the schema
 * merge. That provenance now lives in `generated`; old records are told apart
 * by their `kind`.
 */
function optionalExtensions(v: any): Partial<Piece> {
  const out: Partial<Piece> = {};
  // Seam allowances and derived pieces (EDIT-01, EDIT-07/08)
  const seam = sanitizeSeamSpec(v.seam);
  if (seam) out.seam = seam;
  const derived = sanitizeDerived(v.derived);
  if (derived) out.derived = derived;
  const designMarks = sanitizeMarks(v.designMarks);
  if (designMarks && designMarks.length) out.designMarks = designMarks;
  // Alterations (EDIT-02..06, SIZE-*)
  const marks = sanitizeAlterMarks(v.marks);
  if (marks.length) out.marks = marks;
  const alteration = sanitizeAlteration(v.alteration);
  if (alteration) out.alteration = alteration;
  const flags = sanitizeFlags(v.reviewFlags);
  if (flags.length) out.reviewFlags = flags;
  const generated =
    sanitizeGenerated(v.generated) ??
    (derived ? undefined : sanitizeGenerated(v.derived));
  if (generated) out.generated = generated;
  return out;
}

/** Defensive parse of the optional niche-mode data. */
export function sanitizeNiche(v: any): PieceNiche | undefined {
  if (!v || typeof v !== "object") return undefined;
  const n: PieceNiche = {};
  if (str(v.performer).trim()) n.performer = str(v.performer).trim();
  if (str(v.periodNote)) n.periodNote = str(v.periodNote);
  if (v.side === "L" || v.side === "R") n.side = v.side;
  if (str(v.pairId)) n.pairId = str(v.pairId);
  if (Array.isArray(v.bevels)) {
    n.bevels = v.bevels
      .filter(
        (b: any) =>
          b &&
          Number.isInteger(b.edge) &&
          b.edge >= 0 &&
          Number.isFinite(b.deg) &&
          b.deg > 0 &&
          b.deg < 90,
      )
      .map((b: any) => ({
        edge: b.edge,
        deg: b.deg,
        dir: b.dir === "in" ? "in" : "out",
      }));
  }
  if (v.crosshair === true) n.crosshair = true;
  if (typeof v.finishedSize === "number" && v.finishedSize > 0)
    n.finishedSize = v.finishedSize;
  if (v.hidden === true) n.hidden = true;
  if (typeof v.stitch === "boolean") n.stitch = v.stitch;
  // `recuts` is the pre-integration name of the costume "cut again" counter.
  const cutAgain = Number.isInteger(v.cutAgainCount)
    ? v.cutAgainCount
    : v.recuts;
  if (Number.isInteger(cutAgain) && cutAgain > 0) n.cutAgainCount = cutAgain;
  return Object.keys(n).length ? n : undefined;
}

// ---------------------------------------------------------------------------
// Display settings (global, not per file)
// ---------------------------------------------------------------------------

export type SourcePageDisplay = "show" | "faint" | "hide";

export interface PieceDisplaySettings {
  /** How the full source page is shown when pieces exist. */
  sourcePage: SourcePageDisplay;
  /** On-fabric labels (DISP-05). The grainline is never hideable. */
  showLabels: boolean;
  /** Label cap height in inches on the table. */
  labelSize: number;
  /** Keep labels upright on the table, or rotate them with the piece. */
  labelOrientation: "upright" | "piece";
  /** How far the emphasised grainline extends beyond the piece, in inches. */
  grainExtension: number;
  /** How cut pieces look (TRK-01). */
  cutStyle: "hatch" | "ghost";
  /** Focus mode: what happens to the other pieces (DISP-07). */
  focusOthers: "dim" | "hide";
  /** Focus mode: bring the current piece to the centre on next/previous. */
  focusRecenter: boolean;
  /** After "mark cut", automatically go to the next uncut piece. */
  autoAdvance: boolean;
  /** POS-01: restrict rotation to 180° steps so the grain stays parallel. */
  grainLock: boolean;
  /** Free rotation step in degrees. */
  rotateStep: number;
  /** Nudge step in mm. */
  nudgeMm: number;
  /** Table grain axis: 0 = horizontal (like the line tool), 90 = vertical. */
  grainAxis: 0 | 90;
  /** Auto-detect gap tolerance in pt. */
  detectGap: number;
}

export function defaultPieceDisplaySettings(): PieceDisplaySettings {
  return {
    sourcePage: "hide",
    showLabels: true,
    labelSize: 0.75,
    labelOrientation: "upright",
    grainExtension: 4,
    cutStyle: "hatch",
    focusOthers: "dim",
    focusRecenter: true,
    autoAdvance: false,
    grainLock: true,
    rotateStep: 15,
    nudgeMm: 5,
    grainAxis: 0,
    detectGap: 1.5,
  };
}

export function parseSettings(json: string | null): PieceDisplaySettings {
  const d = defaultPieceDisplaySettings();
  if (!json) return d;
  let raw: any;
  try {
    raw = JSON.parse(json);
  } catch {
    return d;
  }
  if (!raw || typeof raw !== "object") return d;
  return {
    sourcePage: oneOf(raw.sourcePage, ["show", "faint", "hide"], d.sourcePage),
    showLabels:
      typeof raw.showLabels === "boolean" ? raw.showLabels : d.showLabels,
    labelSize: clamp(num(raw.labelSize, d.labelSize), 0.2, 4),
    labelOrientation: oneOf(
      raw.labelOrientation,
      ["upright", "piece"],
      d.labelOrientation,
    ),
    grainExtension: clamp(num(raw.grainExtension, d.grainExtension), 0, 120),
    cutStyle: oneOf(raw.cutStyle, ["hatch", "ghost"], d.cutStyle),
    focusOthers: oneOf(raw.focusOthers, ["dim", "hide"], d.focusOthers),
    focusRecenter:
      typeof raw.focusRecenter === "boolean"
        ? raw.focusRecenter
        : d.focusRecenter,
    autoAdvance:
      typeof raw.autoAdvance === "boolean" ? raw.autoAdvance : d.autoAdvance,
    grainLock: typeof raw.grainLock === "boolean" ? raw.grainLock : d.grainLock,
    rotateStep: clamp(num(raw.rotateStep, d.rotateStep), 0.1, 90),
    nudgeMm: clamp(num(raw.nudgeMm, d.nudgeMm), 0.5, 100),
    grainAxis: raw.grainAxis === 90 ? 90 : 0,
    detectGap: clamp(num(raw.detectGap, d.detectGap), 0, 10),
  };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}
