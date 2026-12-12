/**
 * Persistence of niche-mode data: a per-file document (hide outline, quality
 * zones, flaws, direction arrows, performers, rotary lists, notes) and global
 * mode settings. Parsing is defensive. Coordinates of physical things on the
 * table are stored in table px (96 per inch).
 */
import type { Pt } from "../pieces/model";
import type { RotaryStep } from "./quilting";
import { ArrowKind, DirectionArrow, Flaw, Zone, ZONE_KINDS } from "./leather";

export const NICHE_STORAGE_VERSION = 1;
export const NICHE_SETTINGS_KEY = "nicheModeSettings";

export function nicheStorageKey(fileName: string): string {
  return `niche:${fileName}`;
}

export interface RotaryList {
  id: string;
  title: string;
  steps: RotaryStep[];
  done: boolean[];
}

export interface NicheDoc {
  version: typeof NICHE_STORAGE_VERSION;
  fileName: string;
  /** Real outline of the hide or remnant, table px (FAB-03). */
  hide: Pt[] | null;
  zones: Zone[];
  flaws: Flaw[];
  arrows: DirectionArrow[];
  /** Performers added before any piece is assigned. */
  performers: string[];
  /** Performer filter: null = all, UNASSIGNED sentinel, or a name. */
  performerFilter: string | null;
  /** Project-wide period-pattern note. */
  periodNote: string;
  rotary: RotaryList[];
}

export function emptyNicheDoc(fileName: string): NicheDoc {
  return {
    version: NICHE_STORAGE_VERSION,
    fileName,
    hide: null,
    zones: [],
    flaws: [],
    arrows: [],
    performers: [],
    performerFilter: null,
    periodNote: "",
    rotary: [],
  };
}

function num(v: unknown, d: number): number {
  return typeof v === "number" && Number.isFinite(v) ? v : d;
}
function str(v: unknown, d = ""): string {
  return typeof v === "string" ? v : d;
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

export function parseNicheDoc(json: string | null, fileName: string): NicheDoc {
  const empty = emptyNicheDoc(fileName);
  if (!json) return empty;
  let raw: any;
  try {
    raw = JSON.parse(json);
  } catch {
    return empty;
  }
  if (!raw || typeof raw !== "object") return empty;
  const hide = pts(raw.hide);
  const zones: Zone[] = Array.isArray(raw.zones)
    ? raw.zones.flatMap((z: any): Zone[] => {
        const points = pts(z?.points);
        if (!points || points.length < 3 || typeof z.id !== "string") return [];
        return [
          {
            id: z.id,
            kind: ZONE_KINDS.includes(z.kind) ? z.kind : "avoid",
            points,
          },
        ];
      })
    : [];
  const flaws: Flaw[] = Array.isArray(raw.flaws)
    ? raw.flaws.flatMap((f: any): Flaw[] => {
        const at = pt(f?.at);
        if (!at || typeof f.id !== "string") return [];
        return [
          {
            id: f.id,
            at,
            radius: Math.max(1, num(f.radius, 30)),
            hiddenOk: f.hiddenOk === true,
          },
        ];
      })
    : [];
  const arrows: DirectionArrow[] = Array.isArray(raw.arrows)
    ? raw.arrows.flatMap((a: any): DirectionArrow[] => {
        const from = pt(a?.from);
        const to = pt(a?.to);
        if (!from || !to || typeof a.id !== "string") return [];
        const kind: ArrowKind = a.kind === "stretch" ? "stretch" : "backbone";
        return [{ id: a.id, kind, from, to }];
      })
    : [];
  const rotary: RotaryList[] = Array.isArray(raw.rotary)
    ? raw.rotary.flatMap((r: any): RotaryList[] => {
        if (!r || typeof r.id !== "string" || !Array.isArray(r.steps))
          return [];
        const steps = r.steps.filter(
          (s: any) =>
            s && typeof s.key === "string" && typeof s.values === "object",
        ) as RotaryStep[];
        const done = steps.map((_, i) => r.done?.[i] === true);
        return [{ id: r.id, title: str(r.title), steps, done }];
      })
    : [];
  return {
    version: NICHE_STORAGE_VERSION,
    fileName,
    hide: hide && hide.length >= 3 ? hide : null,
    zones,
    flaws,
    arrows,
    performers: Array.isArray(raw.performers)
      ? raw.performers.filter((p: unknown) => typeof p === "string" && p.trim())
      : [],
    performerFilter:
      typeof raw.performerFilter === "string" ? raw.performerFilter : null,
    periodNote: str(raw.periodNote),
    rotary,
  };
}

export function serializeNicheDoc(doc: NicheDoc): string {
  return JSON.stringify(doc);
}

// ---------------------------------------------------------------------------
// Mode settings (global)
// ---------------------------------------------------------------------------

export type ModeId = "leather" | "quilting" | "foam" | "costume" | "outline";
export const MODE_IDS: ModeId[] = [
  "leather",
  "quilting",
  "foam",
  "costume",
  "outline",
];

export interface NicheSettings {
  modes: Record<ModeId, boolean>;
  leather: {
    showZones: boolean;
    showFlaws: boolean;
    showArrows: boolean;
    noPinHints: boolean;
    showStitch: boolean;
    /** Distance of the stitch line from the edge, mm. */
    stitchInsetMm: number;
    /** Distance between stitching holes, mm (pricking iron pitch). */
    stitchPitchMm: number;
    stitchFit: "even" | "exact";
    /** Radius flagged around a flaw mark, mm. */
    flawRadiusMm: number;
  };
  quilting: {
    /** Seam allowance in mm (default 1/4 in). */
    allowanceMm: number;
    /** Usable fabric width in mm (default 42 in). */
    wofMm: number;
    wastePercent: number;
    unit: "in" | "cm";
  };
  foam: {
    thicknessMm: number;
    showBevels: boolean;
    defaultBevelDeg: number;
  };
  outline: {
    showOutline: boolean;
  };
}

export function defaultNicheSettings(): NicheSettings {
  return {
    modes: {
      leather: false,
      quilting: false,
      foam: false,
      costume: false,
      outline: false,
    },
    leather: {
      showZones: true,
      showFlaws: true,
      showArrows: true,
      noPinHints: true,
      showStitch: true,
      stitchInsetMm: 3,
      stitchPitchMm: 3.85,
      stitchFit: "even",
      flawRadiusMm: 8,
    },
    quilting: {
      allowanceMm: 6.35,
      wofMm: 1066.8,
      wastePercent: 10,
      unit: "in",
    },
    foam: { thicknessMm: 6, showBevels: true, defaultBevelDeg: 45 },
    outline: { showOutline: true },
  };
}

function bool(v: unknown, d: boolean): boolean {
  return typeof v === "boolean" ? v : d;
}
function pos(v: unknown, d: number): number {
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? v : d;
}

export function parseNicheSettings(json: string | null): NicheSettings {
  const d = defaultNicheSettings();
  if (!json) return d;
  let r: any;
  try {
    r = JSON.parse(json);
  } catch {
    return d;
  }
  if (!r || typeof r !== "object") return d;
  const modes = { ...d.modes };
  for (const id of MODE_IDS) modes[id] = bool(r.modes?.[id], false);
  const l = r.leather ?? {};
  const q = r.quilting ?? {};
  const f = r.foam ?? {};
  return {
    modes,
    leather: {
      showZones: bool(l.showZones, d.leather.showZones),
      showFlaws: bool(l.showFlaws, d.leather.showFlaws),
      showArrows: bool(l.showArrows, d.leather.showArrows),
      noPinHints: bool(l.noPinHints, d.leather.noPinHints),
      showStitch: bool(l.showStitch, d.leather.showStitch),
      stitchInsetMm: pos(l.stitchInsetMm, d.leather.stitchInsetMm),
      stitchPitchMm: pos(l.stitchPitchMm, d.leather.stitchPitchMm),
      stitchFit: l.stitchFit === "exact" ? "exact" : "even",
      flawRadiusMm: pos(l.flawRadiusMm, d.leather.flawRadiusMm),
    },
    quilting: {
      allowanceMm: pos(q.allowanceMm, d.quilting.allowanceMm),
      wofMm: pos(q.wofMm, d.quilting.wofMm),
      wastePercent:
        typeof q.wastePercent === "number" && q.wastePercent >= 0
          ? q.wastePercent
          : d.quilting.wastePercent,
      unit: q.unit === "cm" ? "cm" : "in",
    },
    foam: {
      thicknessMm:
        typeof f.thicknessMm === "number" && f.thicknessMm >= 0
          ? f.thicknessMm
          : d.foam.thicknessMm,
      showBevels: bool(f.showBevels, d.foam.showBevels),
      defaultBevelDeg: pos(f.defaultBevelDeg, d.foam.defaultBevelDeg),
    },
    outline: { showOutline: bool(r.outline?.showOutline, true) },
  };
}
