/**
 * Persistence of layouts (per file), the fabric library (global) and saved
 * layouts (AFT-02, per file, keyed by fabric width). Defensive parsing:
 * bad entries are dropped one by one, never the whole document.
 */
import {
  FabricProfile,
  Flaw,
  LayoutDoc,
  LayoutInstance,
  LayoutSettings,
  MatchPoint,
  MaterialLayout,
  PieceLayoutOptions,
  SavedLayout,
  defaultLayoutSettings,
  defaultPieceLayoutOptions,
  defaultProduction,
  newFabricProfile,
} from "./model";

export const LAYOUT_STORAGE_VERSION = 1;
export const FABRIC_LIBRARY_KEY = "fabricProfiles";

export function layoutStorageKey(fileName: string): string {
  return `layout:${fileName}`;
}

export function savedLayoutsKey(fileName: string): string {
  return `savedLayouts:${fileName}`;
}

export function emptyLayoutDoc(fileName: string): LayoutDoc {
  return {
    version: LAYOUT_STORAGE_VERSION,
    fileName,
    settings: defaultLayoutSettings(),
    pieceOptions: {},
    layouts: {},
    activeMaterial: null,
    updatedAt: 0,
  };
}

const num = (v: unknown, d: number) =>
  typeof v === "number" && Number.isFinite(v) ? v : d;
const str = (v: unknown, d = "") => (typeof v === "string" ? v : d);
const bool = (v: unknown, d = false) => (typeof v === "boolean" ? v : d);
function oneOf<T extends string>(v: unknown, values: readonly T[], d: T): T {
  return values.includes(v as T) ? (v as T) : d;
}
const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

function parseSettings(v: unknown): LayoutSettings {
  const d = defaultLayoutSettings();
  if (!isObj(v)) return d;
  return {
    gap: Math.max(0, num(v.gap, d.gap)),
    grainTolerance: Math.min(15, Math.max(0, num(v.grainTolerance, 0))),
    sectionOverlap: Math.max(0, num(v.sectionOverlap, d.sectionOverlap)),
    showRepeat: bool(v.showRepeat, d.showRepeat),
  };
}

function parseMatchPoint(v: unknown): MatchPoint | null {
  if (!isObj(v) || typeof v.id !== "string") return null;
  return {
    id: v.id,
    x: num(v.x, 0),
    y: num(v.y, 0),
    label: str(v.label, "A"),
    axis: oneOf(v.axis, ["length", "width", "both"] as const, "both"),
  };
}

export function parsePieceOptions(v: unknown): PieceLayoutOptions {
  const d = defaultPieceLayoutOptions();
  if (!isObj(v)) return d;
  return {
    grain: oneOf(
      v.grain,
      ["lengthwise", "crosswise", "bias"] as const,
      d.grain,
    ),
    allowNapFlip: bool(v.allowNapFlip),
    hidden: bool(v.hidden),
    alignToBorder: bool(v.alignToBorder),
    matchPoints: Array.isArray(v.matchPoints)
      ? (v.matchPoints.map(parseMatchPoint).filter(Boolean) as MatchPoint[])
      : [],
  };
}

export function parseInstance(v: unknown): LayoutInstance | null {
  if (
    !isObj(v) ||
    typeof v.id !== "string" ||
    typeof v.pieceId !== "string" ||
    typeof v.cutId !== "string"
  ) {
    return null;
  }
  return {
    id: v.id,
    pieceId: v.pieceId,
    cutId: v.cutId,
    copy: Math.max(0, Math.floor(num(v.copy, 0))),
    garment: Math.max(0, Math.floor(num(v.garment, 0))),
    size: str(v.size),
    placed: bool(v.placed),
    x: num(v.x, 0),
    y: num(v.y, 0),
    flip180: bool(v.flip180),
    mirrored: bool(v.mirrored),
    unfold: bool(v.unfold),
    extraRotation: num(v.extraRotation, 0),
    locked: bool(v.locked),
  };
}

function parseMaterialLayout(key: string, v: unknown): MaterialLayout | null {
  if (!isObj(v)) return null;
  const p = isObj(v.production) ? v.production : {};
  const sizes: Record<string, number> = {};
  if (isObj(p.sizes)) {
    for (const [k, n] of Object.entries(p.sizes)) {
      if (typeof n === "number" && Number.isFinite(n) && n >= 0) sizes[k] = n;
    }
  }
  return {
    materialKey: key,
    fabricId: typeof v.fabricId === "string" ? v.fabricId : null,
    instances: Array.isArray(v.instances)
      ? (v.instances.map(parseInstance).filter(Boolean) as LayoutInstance[])
      : [],
    production: {
      ...defaultProduction(),
      enabled: bool(p.enabled),
      plies: Math.max(1, Math.floor(num(p.plies, 1))),
      sizes,
    },
    accepted: Array.isArray(v.accepted)
      ? v.accepted.filter((x): x is string => typeof x === "string")
      : [],
  };
}

export function parseLayoutDoc(
  json: string | null,
  fileName: string,
): LayoutDoc {
  const doc = emptyLayoutDoc(fileName);
  if (!json) return doc;
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return doc;
  }
  if (!isObj(raw)) return doc;
  doc.settings = parseSettings(raw.settings);
  if (isObj(raw.pieceOptions)) {
    for (const [id, o] of Object.entries(raw.pieceOptions)) {
      doc.pieceOptions[id] = parsePieceOptions(o);
    }
  }
  if (isObj(raw.layouts)) {
    for (const [k, l] of Object.entries(raw.layouts)) {
      const m = parseMaterialLayout(k, l);
      if (m) doc.layouts[k] = m;
    }
  }
  doc.activeMaterial =
    typeof raw.activeMaterial === "string" ? raw.activeMaterial : null;
  doc.updatedAt = num(raw.updatedAt, 0);
  return doc;
}

export function serializeLayoutDoc(doc: LayoutDoc): string {
  return JSON.stringify({ ...doc, version: LAYOUT_STORAGE_VERSION });
}

function parseFlaw(v: unknown): Flaw | null {
  if (!isObj(v) || typeof v.id !== "string") return null;
  return {
    id: v.id,
    x: num(v.x, 0),
    y: num(v.y, 0),
    radius: Math.max(1, num(v.radius, 14)),
    severity: oneOf(v.severity, ["avoid", "hiddenOk"] as const, "avoid"),
    note: str(v.note),
  };
}

export function parseFabric(v: unknown): FabricProfile | null {
  if (!isObj(v) || typeof v.id !== "string") return null;
  const d = newFabricProfile({ id: v.id });
  const border = isObj(v.border) ? v.border : {};
  const pct = (x: unknown) => Math.min(49, Math.max(0, num(x, 0)));
  return {
    ...d,
    name: str(v.name),
    width: Math.max(1, num(v.width, d.width)),
    length: Math.max(0, num(v.length, 0)),
    fold: oneOf(v.fold, ["single", "lengthwise"] as const, d.fold),
    nap: oneOf(v.nap, ["none", "oneWay"] as const, "none"),
    napDirection: v.napDirection === -1 ? -1 : 1,
    repeatH: Math.max(0, num(v.repeatH, 0)),
    repeatV: Math.max(0, num(v.repeatV, 0)),
    repeatType: oneOf(
      v.repeatType,
      ["straight", "halfDrop"] as const,
      "straight",
    ),
    stretchDirection: oneOf(
      v.stretchDirection,
      ["none", "width", "length", "both"] as const,
      "none",
    ),
    stretchPercent: Math.max(0, num(v.stretchPercent, 0)),
    rightSide: oneOf(v.rightSide, ["up", "down"] as const, "up"),
    rightSideNotes: str(v.rightSideNotes),
    shrinkLength: pct(v.shrinkLength),
    shrinkWidth: pct(v.shrinkWidth),
    compensateShrinkage: bool(v.compensateShrinkage),
    skewDeg: Math.min(45, Math.max(-45, num(v.skewDeg, 0))),
    followPrint: bool(v.followPrint),
    border: {
      edge: oneOf(border.edge, ["none", "near", "far"] as const, "none"),
      inset: Math.max(0, num(border.inset, 0)),
    },
    flaws: Array.isArray(v.flaws)
      ? (v.flaws.map(parseFlaw).filter(Boolean) as Flaw[])
      : [],
    notes: str(v.notes),
    createdAt: num(v.createdAt, d.createdAt),
  };
}

export function parseFabricLibrary(json: string | null): FabricProfile[] {
  if (!json) return [];
  try {
    const raw = JSON.parse(json);
    if (!Array.isArray(raw)) return [];
    return raw.map(parseFabric).filter(Boolean) as FabricProfile[];
  } catch {
    return [];
  }
}

export function parseSavedLayouts(json: string | null): SavedLayout[] {
  if (!json) return [];
  try {
    const raw = JSON.parse(json);
    if (!Array.isArray(raw)) return [];
    const out: SavedLayout[] = [];
    for (const v of raw) {
      if (!isObj(v) || typeof v.id !== "string") continue;
      out.push({
        id: v.id,
        name: str(v.name),
        materialKey: str(v.materialKey, "shell"),
        fabricWidth: num(v.fabricWidth, 0),
        fabricName: str(v.fabricName),
        fold: oneOf(v.fold, ["single", "lengthwise"] as const, "lengthwise"),
        instances: Array.isArray(v.instances)
          ? (v.instances.map(parseInstance).filter(Boolean) as LayoutInstance[])
          : [],
        savedAt: num(v.savedAt, 0),
      });
    }
    return out;
  } catch {
    return [];
  }
}

/**
 * AFT-02: saved layouts for a material, closest width first; those within
 * `tolerance` of the current width and with the same fold are "matching".
 */
export function rankSavedLayouts(
  saved: SavedLayout[],
  materialKey: string,
  width: number,
  fold: string,
  tolerance: number,
): { layout: SavedLayout; matches: boolean }[] {
  return saved
    .filter((s) => s.materialKey === materialKey)
    .map((layout) => ({
      layout,
      matches:
        Math.abs(layout.fabricWidth - width) <= tolerance &&
        layout.fold === fold,
      d: Math.abs(layout.fabricWidth - width),
    }))
    .sort((a, b) => Number(b.matches) - Number(a.matches) || a.d - b.d)
    .map(({ layout, matches }) => ({ layout, matches }));
}

/**
 * Restore a saved layout onto the current instances: positions are copied
 * by (piece, cut, copy); instances without a saved position stay unplaced.
 */
export function applySavedLayout(
  current: LayoutInstance[],
  saved: SavedLayout,
): LayoutInstance[] {
  const byKey = new Map(
    saved.instances.map((i) => [`${i.pieceId}|${i.cutId}|${i.copy}`, i]),
  );
  return current.map((inst) => {
    const s = byKey.get(`${inst.pieceId}|${inst.cutId}|${inst.copy}`);
    if (!s) return { ...inst, placed: false };
    return {
      ...inst,
      placed: s.placed,
      x: s.x,
      y: s.y,
      flip180: s.flip180,
      mirrored: s.mirrored,
      unfold: s.unfold,
      extraRotation: s.extraRotation,
      locked: s.locked,
    };
  });
}
