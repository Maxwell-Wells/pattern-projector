/**
 * Fabric layout data model (LAY-01…LAY-13, FAB-01/02/04/05, AFT-02).
 *
 * Fabric space: pattern points (pt, 1/72 in). x runs along the LENGTH of the
 * fabric (the lengthwise grain, parallel to the selvages), y runs ACROSS the
 * width, from one selvage (y = 0) to the other (y = width). On folded fabric
 * the canvas is the folded width: the fold is at y = 0 and the selvages
 * (lying on top of each other) at y = width / 2.
 *
 * Layout data never lives on the Piece record: it references pieces by id,
 * so other features can extend Piece without touching layouts.
 */
/** How the fabric is laid on the table. */
export type FoldType = "single" | "lengthwise";

export type NapType = "none" | "oneWay";

export type RepeatType = "straight" | "halfDrop";

export type StretchDirection = "none" | "width" | "length" | "both";

/** Flaw severity: avoid with every piece, or acceptable under hidden pieces. */
export type FlawSeverity = "avoid" | "hiddenOk";

export interface Flaw {
  id: string;
  /**
   * Centre in canvas pt: where it is on the fabric as laid on the table
   * (on folded fabric, measured from the fold).
   */
  x: number;
  y: number;
  /** Radius in pt. */
  radius: number;
  severity: FlawSeverity;
  note: string;
}

/** A border print or engineered feature running along one selvage (LAY-07). */
export interface BorderFeature {
  edge: "none" | "near" | "far";
  /** Distance of the feature line from that selvage, pt. */
  inset: number;
}

/** FAB-01: one physical fabric. Lengths in pt, percentages as numbers (5 = 5%). */
export interface FabricProfile {
  id: string;
  name: string;
  /** Usable width (selvage to selvage minus unusable selvage). */
  width: number;
  /** Length available; 0 = not limited (shopping / estimating). */
  length: number;
  fold: FoldType;
  nap: NapType;
  /** Nap/print direction: +1 = towards the end of the fabric (+x), −1 = towards the start. */
  napDirection: 1 | -1;
  /** Repeat across the width ("horizontal"), pt; 0 = none. */
  repeatH: number;
  /** Repeat along the length ("vertical"), pt; 0 = none. */
  repeatV: number;
  repeatType: RepeatType;
  stretchDirection: StretchDirection;
  stretchPercent: number;
  rightSide: "up" | "down";
  rightSideNotes: string;
  /** FAB-05: measured shrinkage after a wash test, %, per direction. */
  shrinkLength: number;
  shrinkWidth: number;
  /** FAB-05: compensate (cut larger) for shrinkage that hasn't happened yet. */
  compensateShrinkage: boolean;
  /** FAB-04: print/weave skew relative to the selvage, degrees (clockwise). */
  skewDeg: number;
  /** FAB-04: align pieces to the print instead of the true grain. */
  followPrint: boolean;
  border: BorderFeature;
  /** FAB-02 */
  flaws: Flaw[];
  notes: string;
  createdAt: number;
}

/** Grain a piece is cut on. */
export type GrainChoice = "lengthwise" | "crosswise" | "bias";

/** LAY-05: a point that must land on the same phase of the repeat. */
export interface MatchPoint {
  id: string;
  /** Piece-local pt. */
  x: number;
  y: number;
  /** Points with the same label are matched to each other (e.g. "side seam"). */
  label: string;
  /** Match bars across the fabric (along x), along it (y), or both. */
  axis: "length" | "width" | "both";
}

/** Per-piece layout options (stored in the layout doc, keyed by piece id). */
export interface PieceLayoutOptions {
  grain: GrainChoice;
  /** D#13: explicit per-piece override of the nap rule (allows 180°). */
  allowNapFlip: boolean;
  /** Piece is hidden in the garment: may sit on "hiddenOk" flaws (FAB-02). */
  hidden: boolean;
  /** LAY-07: keep this piece's edge on the border feature. */
  alignToBorder: boolean;
  matchPoints: MatchPoint[];
}

/** One placed (or still unplaced) cut of a piece on the fabric. */
export interface LayoutInstance {
  id: string;
  pieceId: string;
  cutId: string;
  /** Index of this instance among the instances of the piece's cut. */
  copy: number;
  /** Production garment (size run) index; 0 for home layouts. */
  garment: number;
  /** Size this instance is cut for (production markers). */
  size: string;
  placed: boolean;
  /** Position of the piece anchor, fabric pt. */
  x: number;
  y: number;
  /** Rotated 180° from the grain-aligned orientation. */
  flip180: boolean;
  /** Mirrored copy (the "R" of a pair on single-layer fabric). */
  mirrored: boolean;
  /** Fold piece unfolded into its full shape (single layer). */
  unfold: boolean;
  /** Extra rotation in degrees (production grain tolerance or manual override). */
  extraRotation: number;
  locked: boolean;
}

export interface ProductionSettings {
  enabled: boolean;
  /** Number of plies in the spread. */
  plies: number;
  /** Garments per size, e.g. { S: 2, M: 3 }. */
  sizes: Record<string, number>;
}

export interface DiagramUnderlay {
  /** Downscaled image data URL. */
  dataUrl: string;
  /** Length of fabric the diagram shows, pt. */
  length: number;
  opacity: number;
}

/** LAY-08: one material's layout. */
export interface MaterialLayout {
  materialKey: string;
  fabricId: string | null;
  instances: LayoutInstance[];
  production: ProductionSettings;
  /** LAY-13: keys of issues the user accepted knowingly. */
  accepted: string[];
}

export interface LayoutSettings {
  /** D#14: blade gap between pieces, pt. */
  gap: number;
  /** Grain tolerance for auto-nesting, degrees (0 = exact). */
  grainTolerance: number;
  /** Overlap between projected sections, pt. */
  sectionOverlap: number;
  showRepeat: boolean;
}

export interface LayoutDoc {
  version: number;
  fileName: string;
  settings: LayoutSettings;
  pieceOptions: Record<string, PieceLayoutOptions>;
  layouts: Record<string, MaterialLayout>;
  activeMaterial: string | null;
  updatedAt: number;
}

/** AFT-02: a named layout saved for a fabric width. */
export interface SavedLayout {
  id: string;
  name: string;
  materialKey: string;
  fabricWidth: number;
  fabricName: string;
  fold: FoldType;
  instances: LayoutInstance[];
  savedAt: number;
}

export const PT_PER_MM = 72 / 25.4;

export function defaultLayoutSettings(): LayoutSettings {
  return {
    gap: 3 * PT_PER_MM,
    grainTolerance: 0,
    sectionOverlap: 50 * PT_PER_MM,
    showRepeat: true,
  };
}

export function defaultPieceLayoutOptions(): PieceLayoutOptions {
  return {
    grain: "lengthwise",
    allowNapFlip: false,
    hidden: false,
    alignToBorder: false,
    matchPoints: [],
  };
}

export function defaultProduction(): ProductionSettings {
  return { enabled: false, plies: 1, sizes: {} };
}

export function newMaterialLayout(materialKey: string): MaterialLayout {
  return {
    materialKey,
    fabricId: null,
    instances: [],
    production: defaultProduction(),
    accepted: [],
  };
}

export function newFabricProfile(
  partial: Partial<FabricProfile> = {},
): FabricProfile {
  return {
    id: partial.id ?? newLayoutId(),
    name: partial.name ?? "",
    width: partial.width ?? 150 * 10 * PT_PER_MM,
    length: partial.length ?? 0,
    fold: partial.fold ?? "lengthwise",
    nap: partial.nap ?? "none",
    napDirection: partial.napDirection ?? 1,
    repeatH: partial.repeatH ?? 0,
    repeatV: partial.repeatV ?? 0,
    repeatType: partial.repeatType ?? "straight",
    stretchDirection: partial.stretchDirection ?? "none",
    stretchPercent: partial.stretchPercent ?? 0,
    rightSide: partial.rightSide ?? "up",
    rightSideNotes: partial.rightSideNotes ?? "",
    shrinkLength: partial.shrinkLength ?? 0,
    shrinkWidth: partial.shrinkWidth ?? 0,
    compensateShrinkage: partial.compensateShrinkage ?? false,
    skewDeg: partial.skewDeg ?? 0,
    followPrint: partial.followPrint ?? false,
    border: partial.border ?? { edge: "none", inset: 0 },
    flaws: partial.flaws ?? [],
    notes: partial.notes ?? "",
    createdAt: partial.createdAt ?? Date.now(),
  };
}

export function newLayoutId(): string {
  const c = (globalThis as { crypto?: Crypto }).crypto;
  if (c && typeof c.randomUUID === "function") return c.randomUUID();
  return Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
}

/** Height of the layout canvas: the folded width on folded fabric. */
export function canvasWidth(fabric: FabricProfile): number {
  return fabric.fold === "lengthwise" ? fabric.width / 2 : fabric.width;
}

/**
 * FAB-05: scale factors that compensate for shrinkage still to come
 * (cut larger so the piece ends up the right size). 1 when not active.
 */
export function shrinkFactors(fabric: FabricProfile | null): {
  length: number;
  width: number;
} {
  if (!fabric || !fabric.compensateShrinkage) return { length: 1, width: 1 };
  const f = (pct: number) =>
    Number.isFinite(pct) && pct > 0 && pct < 50 ? 1 / (1 - pct / 100) : 1;
  return { length: f(fabric.shrinkLength), width: f(fabric.shrinkWidth) };
}

/** Whether any non-1 shrinkage scale is in effect (must be shown, D#1). */
export function shrinkageActive(fabric: FabricProfile | null): boolean {
  const s = shrinkFactors(fabric);
  return s.length !== 1 || s.width !== 1;
}
