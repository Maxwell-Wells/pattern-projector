/**
 * Named calibration profiles (CAL-06), stored in localStorage under
 * `calibrationProfiles`. Pure functions only: the page owns the side effects.
 *
 * The live calibration keys (`points`, `canvasSettings`, `calibrationContext`)
 * stay the source of truth for the *active* profile, so older code keeps
 * working. The page copies the live state into the active profile as it
 * changes, and copies a profile into the live keys when the user switches.
 */
import { sanitizeDisplayStyle } from "@/_lib/display-style";
import { Point } from "@/_lib/point";
import CalibrationContext from "@/_lib/calibration-context";
import {
  DisplaySettings,
  getDefaultDisplaySettings,
  getDefaultOverlaySettings,
  Theme,
} from "@/_lib/display-settings";
import {
  ThicknessSettings,
  getDefaultThicknessSettings,
} from "@/_lib/calibration-corrections";

export const PROFILES_STORAGE_KEY = "calibrationProfiles";
export const PROFILES_EXPORT_FORMAT = "pattern-projector-calibration-profiles";
export const MAX_REFERENCE_MARKS = 4;

export interface ReferenceMark {
  /** A, B, C or D: what the user writes next to the dot on the table. */
  label: string;
  /** Position in calibration units, in the calibration grid's frame. */
  x: number;
  y: number;
}

export interface CalibrationProfile {
  id: string;
  name: string;
  points: Point[];
  width: string;
  height: string;
  unitOfMeasure: string;
  calibrationContext: CalibrationContext | null;
  displaySettings: DisplaySettings;
  thickness: ThicknessSettings;
  referenceMarks: ReferenceMark[];
  createdAt: number;
  updatedAt: number;
  /** When the user last confirmed the test square measured correctly. */
  lastVerifiedAt: number | null;
  /** Calibration signature at the time of verification; see isProfileVerified. */
  verifiedSignature: string | null;
}

export interface ProfileStore {
  version: 1;
  activeId: string;
  profiles: CalibrationProfile[];
}

export type IdGenerator = () => string;

export const defaultIdGenerator: IdGenerator = () =>
  `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

export interface LiveCalibration {
  points: Point[];
  width: string;
  height: string;
  unitOfMeasure: string;
  calibrationContext: CalibrationContext | null;
  displaySettings: DisplaySettings;
}

/**
 * A string that changes whenever the geometry of the calibration changes.
 * Verification only counts for the calibration that was actually verified.
 */
export function calibrationSignature(p: {
  points: Point[];
  width: string;
  height: string;
  unitOfMeasure: string;
}): string {
  const pts = p.points
    .map((pt) => `${pt.x.toFixed(2)},${pt.y.toFixed(2)}`)
    .join(";");
  return `${pts}|${Number(p.width)}x${Number(p.height)}${p.unitOfMeasure}`;
}

export function isProfileVerified(profile: CalibrationProfile): boolean {
  return (
    profile.lastVerifiedAt !== null &&
    profile.verifiedSignature !== null &&
    profile.verifiedSignature === calibrationSignature(profile)
  );
}

export function createProfile(
  name: string,
  live: LiveCalibration,
  now: number,
  idGen: IdGenerator = defaultIdGenerator,
): CalibrationProfile {
  return {
    id: idGen(),
    name: cleanName(name) || "Profile",
    points: live.points.map((p) => ({ x: p.x, y: p.y })),
    width: live.width,
    height: live.height,
    unitOfMeasure: live.unitOfMeasure,
    calibrationContext: live.calibrationContext,
    displaySettings: live.displaySettings,
    thickness: getDefaultThicknessSettings(live.unitOfMeasure),
    referenceMarks: [],
    createdAt: now,
    updatedAt: now,
    lastVerifiedAt: null,
    verifiedSignature: null,
  };
}

/** First run with profiles: wrap whatever calibration the user already has. */
export function createStoreFromLive(
  live: LiveCalibration,
  now: number,
  name = "Default",
  idGen: IdGenerator = defaultIdGenerator,
): ProfileStore {
  const profile = createProfile(name, live, now, idGen);
  return { version: 1, activeId: profile.id, profiles: [profile] };
}

export function getActiveProfile(store: ProfileStore): CalibrationProfile {
  return (
    store.profiles.find((p) => p.id === store.activeId) ?? store.profiles[0]
  );
}

export function getProfile(
  store: ProfileStore,
  id: string,
): CalibrationProfile | undefined {
  return store.profiles.find((p) => p.id === id);
}

function cleanName(name: string): string {
  return name.replace(/\s+/g, " ").trim().slice(0, 80);
}

/** Returns `name`, or `name (2)`, `name (3)`... so that it is unique. */
export function uniqueName(
  store: ProfileStore,
  name: string,
  ignoreId?: string,
): string {
  const base = cleanName(name) || "Profile";
  const taken = new Set(
    store.profiles
      .filter((p) => p.id !== ignoreId)
      .map((p) => p.name.toLocaleLowerCase()),
  );
  if (!taken.has(base.toLocaleLowerCase())) {
    return base;
  }
  for (let i = 2; ; i++) {
    const candidate = `${base} (${i})`;
    if (!taken.has(candidate.toLocaleLowerCase())) {
      return candidate;
    }
  }
}

export function addProfile(
  store: ProfileStore,
  name: string,
  live: LiveCalibration,
  now: number,
  idGen: IdGenerator = defaultIdGenerator,
): ProfileStore {
  const profile = createProfile(uniqueName(store, name), live, now, idGen);
  return { ...store, profiles: [...store.profiles, profile] };
}

export function renameProfile(
  store: ProfileStore,
  id: string,
  name: string,
  now: number,
): ProfileStore {
  if (!cleanName(name)) {
    return store;
  }
  const unique = uniqueName(store, name, id);
  return mapProfile(store, id, (p) => ({ ...p, name: unique, updatedAt: now }));
}

export function duplicateProfile(
  store: ProfileStore,
  id: string,
  copySuffix: string,
  now: number,
  idGen: IdGenerator = defaultIdGenerator,
): ProfileStore {
  const source = getProfile(store, id);
  if (!source) {
    return store;
  }
  const copy: CalibrationProfile = {
    ...structuredCloneProfile(source),
    id: idGen(),
    name: uniqueName(store, `${source.name} ${copySuffix}`),
    createdAt: now,
    updatedAt: now,
  };
  const index = store.profiles.findIndex((p) => p.id === id);
  const profiles = [...store.profiles];
  profiles.splice(index + 1, 0, copy);
  return { ...store, profiles };
}

/** Deletes a profile. The last profile can't be deleted. */
export function deleteProfile(store: ProfileStore, id: string): ProfileStore {
  if (store.profiles.length <= 1 || !getProfile(store, id)) {
    return store;
  }
  const index = store.profiles.findIndex((p) => p.id === id);
  const profiles = store.profiles.filter((p) => p.id !== id);
  const activeId =
    store.activeId === id
      ? profiles[Math.min(index, profiles.length - 1)].id
      : store.activeId;
  return { ...store, activeId, profiles };
}

export function setActiveProfile(
  store: ProfileStore,
  id: string,
): ProfileStore {
  if (!getProfile(store, id)) {
    return store;
  }
  return { ...store, activeId: id };
}

/** Copies the live calibration into the active profile. */
export function syncActiveProfile(
  store: ProfileStore,
  live: LiveCalibration,
  now: number,
): ProfileStore {
  const active = getActiveProfile(store);
  if (
    sameLive(active, live) &&
    JSON.stringify(active.calibrationContext) ===
      JSON.stringify(live.calibrationContext)
  ) {
    return store;
  }
  return mapProfile(store, active.id, (p) => ({
    ...p,
    points: live.points.map((pt) => ({ x: pt.x, y: pt.y })),
    width: live.width,
    height: live.height,
    unitOfMeasure: live.unitOfMeasure,
    calibrationContext: live.calibrationContext,
    displaySettings: live.displaySettings,
    updatedAt: now,
  }));
}

function sameLive(p: CalibrationProfile, live: LiveCalibration): boolean {
  return (
    calibrationSignature(p) === calibrationSignature(live) &&
    p.width === live.width &&
    p.height === live.height &&
    JSON.stringify(p.displaySettings) === JSON.stringify(live.displaySettings)
  );
}

export function updateThickness(
  store: ProfileStore,
  id: string,
  thickness: ThicknessSettings,
  now: number,
): ProfileStore {
  return mapProfile(store, id, (p) => ({ ...p, thickness, updatedAt: now }));
}

export function updateReferenceMarks(
  store: ProfileStore,
  id: string,
  marks: ReferenceMark[],
  now: number,
): ProfileStore {
  return mapProfile(store, id, (p) => ({
    ...p,
    referenceMarks: marks.slice(0, MAX_REFERENCE_MARKS),
    updatedAt: now,
  }));
}

/** Records that the user measured the test square and it was correct. */
export function markVerified(
  store: ProfileStore,
  id: string,
  now: number,
): ProfileStore {
  return mapProfile(store, id, (p) => ({
    ...p,
    lastVerifiedAt: now,
    verifiedSignature: calibrationSignature(p),
  }));
}

/** Returns the next free mark label (A-D), or null if all are used. */
export function nextMarkLabel(marks: ReferenceMark[]): string | null {
  const labels = ["A", "B", "C", "D"];
  const used = new Set(marks.map((m) => m.label));
  return labels.find((l) => !used.has(l)) ?? null;
}

/**
 * Suggested default position for a new reference mark: just inside the
 * corners of the calibration grid, in the order A = top-left,
 * B = bottom-right, C = top-right, D = bottom-left (far apart pairs first,
 * which gives the most accurate rotation).
 */
export function suggestMarkPosition(
  label: string,
  width: number,
  height: number,
): Point {
  const inset = Math.min(width, height) * 0.08;
  switch (label) {
    case "B":
      return { x: width - inset, y: height - inset };
    case "C":
      return { x: width - inset, y: inset };
    case "D":
      return { x: inset, y: height - inset };
    default:
      return { x: inset, y: inset };
  }
}

function mapProfile(
  store: ProfileStore,
  id: string,
  fn: (p: CalibrationProfile) => CalibrationProfile,
): ProfileStore {
  if (!getProfile(store, id)) {
    return store;
  }
  return {
    ...store,
    profiles: store.profiles.map((p) => (p.id === id ? fn(p) : p)),
  };
}

function structuredCloneProfile(p: CalibrationProfile): CalibrationProfile {
  return JSON.parse(JSON.stringify(p));
}

// ---------------------------------------------------------------------------
// Persistence, export and import
// ---------------------------------------------------------------------------

export function serializeStore(store: ProfileStore): string {
  return JSON.stringify(store);
}

/** Parses a stored profile store. Returns null if missing or unusable. */
export function parseStore(json: string | null): ProfileStore | null {
  if (!json) {
    return null;
  }
  try {
    const raw = JSON.parse(json);
    if (!raw || !Array.isArray(raw.profiles)) {
      return null;
    }
    const profiles = raw.profiles
      .map((p: unknown) => sanitizeProfile(p))
      .filter((p: CalibrationProfile | null): p is CalibrationProfile => !!p);
    if (profiles.length === 0) {
      return null;
    }
    const activeId = profiles.some(
      (p: CalibrationProfile) => p.id === raw.activeId,
    )
      ? raw.activeId
      : profiles[0].id;
    return { version: 1, activeId, profiles };
  } catch (e) {
    return null;
  }
}

export interface ProfilesExport {
  format: typeof PROFILES_EXPORT_FORMAT;
  version: 1;
  exportedAt: string;
  profiles: CalibrationProfile[];
}

export function exportProfiles(
  store: ProfileStore,
  ids: string[] | null,
  now: number,
): string {
  const profiles = store.profiles.filter((p) => !ids || ids.includes(p.id));
  const data: ProfilesExport = {
    format: PROFILES_EXPORT_FORMAT,
    version: 1,
    exportedAt: new Date(now).toISOString(),
    profiles,
  };
  return JSON.stringify(data, null, 2);
}

export interface ImportResult {
  store: ProfileStore;
  importedIds: string[];
  skipped: number;
  error: "invalidFile" | "noProfiles" | null;
}

/**
 * Adds the profiles from an export file. Imported profiles get new ids, unique
 * names, and are *not* considered verified: the physical setup has to be
 * checked with a ruler before it is trusted.
 */
export function importProfiles(
  store: ProfileStore,
  json: string,
  now: number,
  idGen: IdGenerator = defaultIdGenerator,
): ImportResult {
  let raw: any;
  try {
    raw = JSON.parse(json);
  } catch (e) {
    return { store, importedIds: [], skipped: 0, error: "invalidFile" };
  }
  // Accept a full export, a bare array, or a single profile.
  let list: unknown[];
  if (raw && Array.isArray(raw.profiles)) {
    list = raw.profiles;
  } else if (Array.isArray(raw)) {
    list = raw;
  } else if (raw && typeof raw === "object" && Array.isArray(raw.points)) {
    list = [raw];
  } else {
    return { store, importedIds: [], skipped: 0, error: "invalidFile" };
  }
  let next = store;
  const importedIds: string[] = [];
  let skipped = 0;
  for (const item of list) {
    const p = sanitizeProfile(item);
    if (!p) {
      skipped++;
      continue;
    }
    const imported: CalibrationProfile = {
      ...p,
      id: idGen(),
      name: uniqueName(next, p.name),
      lastVerifiedAt: null,
      verifiedSignature: null,
      updatedAt: now,
    };
    next = { ...next, profiles: [...next.profiles, imported] };
    importedIds.push(imported.id);
  }
  return {
    store: next,
    importedIds,
    skipped,
    error: importedIds.length === 0 ? "noProfiles" : null,
  };
}

function isNum(n: unknown): n is number {
  return typeof n === "number" && Number.isFinite(n);
}

function sanitizePoint(p: any): Point | null {
  return p && isNum(p.x) && isNum(p.y) ? { x: p.x, y: p.y } : null;
}

function sanitizeDimension(d: unknown): string | null {
  const s = typeof d === "number" ? String(d) : d;
  return typeof s === "string" && Number(s) > 0 ? s : null;
}

/** Validates an untrusted profile object. Returns null if it is unusable. */
export function sanitizeProfile(raw: any): CalibrationProfile | null {
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.points)) {
    return null;
  }
  const points = raw.points.map(sanitizePoint);
  if (points.length !== 4 || points.some((p: Point | null) => p === null)) {
    return null;
  }
  const width = sanitizeDimension(raw.width);
  const height = sanitizeDimension(raw.height);
  if (!width || !height) {
    return null;
  }
  const unitOfMeasure = raw.unitOfMeasure === "CM" ? "CM" : "IN";
  const defaults = getDefaultDisplaySettings();
  const ds = raw.displaySettings ?? {};
  const theme = Object.values(Theme).includes(ds.theme)
    ? (ds.theme as Theme)
    : defaults.theme;
  const overlay = { ...getDefaultOverlaySettings() };
  if (ds.overlay && typeof ds.overlay === "object") {
    for (const key of Object.keys(overlay) as (keyof typeof overlay)[]) {
      if (typeof ds.overlay[key] === "boolean") {
        overlay[key] = ds.overlay[key];
      }
    }
  }
  const th = raw.thickness ?? {};
  const thicknessDefaults = getDefaultThicknessSettings(unitOfMeasure);
  const thickness: ThicknessSettings = {
    enabled: th.enabled === true,
    lensHeight:
      isNum(th.lensHeight) && th.lensHeight >= 0
        ? th.lensHeight
        : thicknessDefaults.lensHeight,
    materialThickness:
      isNum(th.materialThickness) && th.materialThickness >= 0
        ? th.materialThickness
        : thicknessDefaults.materialThickness,
    unit:
      th.unit === "IN" || th.unit === "MM" ? th.unit : thicknessDefaults.unit,
    center: sanitizePoint(th.center),
  };
  const marks: ReferenceMark[] = Array.isArray(raw.referenceMarks)
    ? raw.referenceMarks
        .filter(
          (m: any) =>
            m && typeof m.label === "string" && isNum(m.x) && isNum(m.y),
        )
        .slice(0, MAX_REFERENCE_MARKS)
        .map((m: any) => ({ label: m.label.slice(0, 2), x: m.x, y: m.y }))
    : [];
  const ctx = raw.calibrationContext;
  const calibrationContext =
    ctx && typeof ctx === "object" && isNum(ctx.windowInnerWidth)
      ? (ctx as CalibrationContext)
      : null;
  const now = Date.now();
  return {
    id: typeof raw.id === "string" && raw.id ? raw.id : defaultIdGenerator(),
    name: cleanName(String(raw.name ?? "")) || "Profile",
    points: points as Point[],
    width,
    height,
    unitOfMeasure,
    calibrationContext,
    displaySettings: {
      theme,
      overlay,
      style: sanitizeDisplayStyle(raw.displaySettings?.style),
    },
    thickness,
    referenceMarks: marks,
    createdAt: isNum(raw.createdAt) ? raw.createdAt : now,
    updatedAt: isNum(raw.updatedAt) ? raw.updatedAt : now,
    lastVerifiedAt: isNum(raw.lastVerifiedAt) ? raw.lastVerifiedAt : null,
    verifiedSignature:
      typeof raw.verifiedSignature === "string" ? raw.verifiedSignature : null,
  };
}
