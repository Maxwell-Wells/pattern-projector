/**
 * Project container (PRJ-01) and pattern library (PRJ-05): data model,
 * defensive parsing, migrations, per-file state snapshots, versions and
 * search. Pure: storage lives in db.ts, UI in app/_components/projects.
 *
 * Everything stays on this device (IndexedDB + localStorage). See
 * docs/projects.md.
 */
import { PiecesDoc, migrateDoc, serializeDoc } from "@/_lib/pieces/storage";
import { newId } from "@/_lib/pieces/model";

export const PROJECT_VERSION = 1;

export type FileRole = "pattern" | "instructions";

export interface ProjectFile {
  id: string;
  /** File name used by the app for all per-file state (pieces:<name> ...). */
  name: string;
  blobId: string;
  mime: string;
  size: number;
  addedAt: number;
}

export type NoteScope =
  | { kind: "project" }
  | { kind: "piece"; pieceId: string; pieceName: string }
  | { kind: "seam"; pieceId: string | null; pieceName: string; label: string };

export interface ProjectNote {
  id: string;
  scope: NoteScope;
  text: string;
  /** Blob ids of attached photos. */
  photoIds: string[];
  createdAt: number;
}

/** Per-file state that makes a "version" restorable. */
export interface FileState {
  pieces: PiecesDoc | null;
  /** Raw localStorage values by key suffix (see FILE_STATE_KEYS). */
  kv: Record<string, string>;
}

export interface ProjectVersion {
  id: string;
  name: string;
  createdAt: number;
  /** FileState by project file id. */
  state: Record<string, FileState>;
}

export interface Bundle {
  id: string;
  name: string;
  kind: "step" | "unit";
  /** Items as "pieceId:cutId". */
  items: string[];
  /** Items checked off ("pieceId:cutId" → true). */
  done: Record<string, boolean>;
}

export interface RecutRecord {
  id: string;
  at: number;
  pieceName: string;
  fromVersion: string | null;
}

export interface PieceLabelSpec {
  /** Replaces the generated chalk label text. */
  text?: string;
  /** Index into the piece's edges, sorted longest first. */
  edge?: number;
}

export interface Project {
  version: typeof PROJECT_VERSION;
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  lastOpenedAt: number;
  designer: string;
  garment: string;
  fabric: string;
  tags: string[];
  /** Chosen size(s). */
  sizes: string[];
  files: ProjectFile[];
  activeFileId: string | null;
  thumbnailBlobId: string | null;
  notes: ProjectNote[];
  versions: ProjectVersion[];
  bundles: Bundle[];
  recuts: RecutRecord[];
  pieceLabels: Record<string, PieceLabelSpec>;
  /** Instruction PDF (IMP-11). */
  instructions: ProjectFile | null;
}

/** localStorage keys that belong to one pattern file: `${suffix}:${fileName}`. */
export const FILE_STATE_KEYS = [
  "stitchSettings",
  "lineThickness",
  "svgDpi",
  "localTransform",
  "visibleLayers",
] as const;

export function newProject(name: string, now = Date.now()): Project {
  return {
    version: PROJECT_VERSION,
    id: newId(),
    name: name.trim() || "Untitled project",
    createdAt: now,
    updatedAt: now,
    lastOpenedAt: 0,
    designer: "",
    garment: "",
    fabric: "",
    tags: [],
    sizes: [],
    files: [],
    activeFileId: null,
    thumbnailBlobId: null,
    notes: [],
    versions: [],
    bundles: [],
    recuts: [],
    pieceLabels: {},
    instructions: null,
  };
}

// ---------------------------------------------------------------- parsing

function str(v: unknown, d = ""): string {
  return typeof v === "string" ? v : d;
}
function num(v: unknown, d = 0): number {
  return typeof v === "number" && Number.isFinite(v) ? v : d;
}
function strArray(v: unknown): string[] {
  return Array.isArray(v)
    ? v.filter((x): x is string => typeof x === "string")
    : [];
}

function sanitizeFile(v: any): ProjectFile | null {
  if (!v || typeof v.id !== "string" || typeof v.blobId !== "string")
    return null;
  const name = str(v.name).trim();
  if (!name) return null;
  return {
    id: v.id,
    name,
    blobId: v.blobId,
    mime: str(v.mime),
    size: num(v.size),
    addedAt: num(v.addedAt),
  };
}

function sanitizeScope(v: any): NoteScope {
  if (v && v.kind === "piece" && typeof v.pieceId === "string") {
    return { kind: "piece", pieceId: v.pieceId, pieceName: str(v.pieceName) };
  }
  if (v && v.kind === "seam") {
    return {
      kind: "seam",
      pieceId: typeof v.pieceId === "string" ? v.pieceId : null,
      pieceName: str(v.pieceName),
      label: str(v.label),
    };
  }
  return { kind: "project" };
}

function sanitizeNote(v: any): ProjectNote | null {
  if (!v || typeof v.id !== "string") return null;
  const note = {
    id: v.id,
    scope: sanitizeScope(v.scope),
    text: str(v.text),
    photoIds: strArray(v.photoIds),
    createdAt: num(v.createdAt),
  };
  return note.text.trim() || note.photoIds.length ? note : null;
}

function sanitizeFileState(v: any, fileName: string): FileState {
  const kv: Record<string, string> = {};
  if (v && v.kv && typeof v.kv === "object") {
    for (const k of FILE_STATE_KEYS) {
      if (typeof v.kv[k] === "string") kv[k] = v.kv[k];
    }
  }
  return {
    pieces: v && v.pieces ? migrateDoc(v.pieces, fileName) : null,
    kv,
  };
}

function sanitizeVersion(v: any, files: ProjectFile[]): ProjectVersion | null {
  if (!v || typeof v.id !== "string") return null;
  const state: Record<string, FileState> = {};
  if (v.state && typeof v.state === "object") {
    for (const f of files) {
      if (v.state[f.id]) state[f.id] = sanitizeFileState(v.state[f.id], f.name);
    }
  }
  return {
    id: v.id,
    name: str(v.name, "Version"),
    createdAt: num(v.createdAt),
    state,
  };
}

function sanitizeBundle(v: any): Bundle | null {
  if (!v || typeof v.id !== "string") return null;
  const done: Record<string, boolean> = {};
  if (v.done && typeof v.done === "object") {
    for (const k of Object.keys(v.done)) if (v.done[k] === true) done[k] = true;
  }
  return {
    id: v.id,
    name: str(v.name, "Bundle"),
    kind: v.kind === "step" ? "step" : "unit",
    items: strArray(v.items),
    done,
  };
}

/**
 * Migrations: MIGRATIONS[n] upgrades a version-n project to n+1. Add an
 * entry whenever PROJECT_VERSION changes.
 */
export const PROJECT_MIGRATIONS: Record<number, (raw: any) => any> = {};

/** Defensive parse of a stored/imported project. Returns null if unusable. */
export function parseProject(raw: any): Project | null {
  if (!raw || typeof raw !== "object" || typeof raw.id !== "string")
    return null;
  let v = typeof raw.version === "number" ? raw.version : PROJECT_VERSION;
  if (v > PROJECT_VERSION) v = PROJECT_VERSION; // newer data: best effort
  while (v < PROJECT_VERSION) {
    const m = PROJECT_MIGRATIONS[v];
    if (!m) break;
    raw = m(raw);
    v++;
  }
  const files = (Array.isArray(raw.files) ? raw.files : [])
    .map(sanitizeFile)
    .filter((f: ProjectFile | null): f is ProjectFile => f !== null);
  const activeFileId =
    typeof raw.activeFileId === "string" &&
    files.some((f: ProjectFile) => f.id === raw.activeFileId)
      ? raw.activeFileId
      : files[0]?.id ?? null;
  const labels: Record<string, PieceLabelSpec> = {};
  if (raw.pieceLabels && typeof raw.pieceLabels === "object") {
    for (const k of Object.keys(raw.pieceLabels)) {
      const s = raw.pieceLabels[k];
      if (!s || typeof s !== "object") continue;
      labels[k] = {
        text: typeof s.text === "string" ? s.text : undefined,
        edge: typeof s.edge === "number" && s.edge >= 0 ? s.edge : undefined,
      };
    }
  }
  return {
    version: PROJECT_VERSION,
    id: raw.id,
    name: str(raw.name, "Untitled project"),
    createdAt: num(raw.createdAt),
    updatedAt: num(raw.updatedAt),
    lastOpenedAt: num(raw.lastOpenedAt),
    designer: str(raw.designer),
    garment: str(raw.garment),
    fabric: str(raw.fabric),
    tags: normalizeTags(strArray(raw.tags)),
    sizes: strArray(raw.sizes),
    files,
    activeFileId,
    thumbnailBlobId:
      typeof raw.thumbnailBlobId === "string" ? raw.thumbnailBlobId : null,
    notes: (Array.isArray(raw.notes) ? raw.notes : [])
      .map(sanitizeNote)
      .filter((n: ProjectNote | null): n is ProjectNote => n !== null),
    versions: (Array.isArray(raw.versions) ? raw.versions : [])
      .map((x: any) => sanitizeVersion(x, files))
      .filter((x: ProjectVersion | null): x is ProjectVersion => x !== null),
    bundles: (Array.isArray(raw.bundles) ? raw.bundles : [])
      .map(sanitizeBundle)
      .filter((b: Bundle | null): b is Bundle => b !== null),
    recuts: (Array.isArray(raw.recuts) ? raw.recuts : [])
      .filter((r: any) => r && typeof r.id === "string")
      .map((r: any) => ({
        id: r.id,
        at: num(r.at),
        pieceName: str(r.pieceName),
        fromVersion: typeof r.fromVersion === "string" ? r.fromVersion : null,
      })),
    pieceLabels: labels,
    instructions: sanitizeFile(raw.instructions),
  };
}

export function normalizeTags(tags: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of tags) {
    const n = t.trim().replace(/\s+/g, " ");
    if (!n || seen.has(n.toLowerCase())) continue;
    seen.add(n.toLowerCase());
    out.push(n);
  }
  return out;
}

/** "a, b ,c" → ["a","b","c"] */
export function parseTagInput(input: string): string[] {
  return normalizeTags(input.split(/[,;\n]/));
}

// ------------------------------------------------------------ file names

/**
 * The app keys all per-file state by file name. Two projects holding a file
 * with the same name would share pieces, so the second gets "name (2).pdf".
 */
export function uniqueFileName(name: string, taken: Iterable<string>): string {
  const used = new Set(Array.from(taken, (n) => n.toLowerCase()));
  if (!used.has(name.toLowerCase())) return name;
  const dot = name.lastIndexOf(".");
  const base = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : "";
  for (let i = 2; ; i++) {
    const candidate = `${base} (${i})${ext}`;
    if (!used.has(candidate.toLowerCase())) return candidate;
  }
}

export function allFileNames(projects: Project[], except?: string): string[] {
  const names: string[] = [];
  for (const p of projects) {
    if (p.id === except) continue;
    for (const f of p.files) names.push(f.name);
    if (p.instructions) names.push(p.instructions.name);
  }
  return names;
}

// ---------------------------------------------------------- file state IO

/** The slice of the Storage API used here (so tests can pass a fake). */
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function fileStateKey(suffix: string, fileName: string): string {
  return `${suffix}:${fileName}`;
}

export function readFileState(
  storage: KeyValueStorage,
  fileName: string,
): FileState {
  const raw = storage.getItem(`pieces:${fileName}`);
  let pieces: PiecesDoc | null = null;
  if (raw) {
    try {
      pieces = migrateDoc(JSON.parse(raw), fileName);
    } catch {
      pieces = null;
    }
  }
  const kv: Record<string, string> = {};
  for (const k of FILE_STATE_KEYS) {
    const v = storage.getItem(fileStateKey(k, fileName));
    if (v !== null) kv[k] = v;
  }
  return { pieces, kv };
}

export function writeFileState(
  storage: KeyValueStorage,
  fileName: string,
  state: FileState,
): void {
  if (state.pieces) {
    storage.setItem(
      `pieces:${fileName}`,
      serializeDoc({ ...state.pieces, fileName }),
    );
  } else {
    storage.removeItem(`pieces:${fileName}`);
  }
  for (const k of FILE_STATE_KEYS) {
    const key = fileStateKey(k, fileName);
    if (k in state.kv) storage.setItem(key, state.kv[k]);
    else storage.removeItem(key);
  }
}

// ---------------------------------------------------------------- versions

/** Snapshot the live state of every file of the project. */
export function snapshotVersion(
  project: Project,
  storage: KeyValueStorage,
  name: string,
  now = Date.now(),
): ProjectVersion {
  const state: Record<string, FileState> = {};
  for (const f of project.files) state[f.id] = readFileState(storage, f.name);
  return {
    id: newId(),
    name: name.trim() || "Version",
    createdAt: now,
    state,
  };
}

/**
 * Restore a version to localStorage. Before overwriting, the current state is
 * saved as an automatic version (named `autoName`) so nothing is ever lost.
 * Returns the updated project.
 */
export function restoreVersion(
  project: Project,
  versionId: string,
  storage: KeyValueStorage,
  autoName: string,
  now = Date.now(),
): Project {
  const v = project.versions.find((x) => x.id === versionId);
  if (!v) return project;
  const backup = snapshotVersion(project, storage, autoName, now);
  for (const f of project.files) {
    const s = v.state[f.id];
    if (s) writeFileState(storage, f.name, s);
  }
  return {
    ...project,
    versions: [...project.versions, backup],
    updatedAt: now,
  };
}

export interface VersionDiff {
  added: string[];
  removed: string[];
  changed: { name: string; what: string[] }[];
}

/** What changed between two versions (all files), by piece id. */
export function diffVersions(
  a: ProjectVersion,
  b: ProjectVersion,
): VersionDiff {
  const pieces = (v: ProjectVersion) => {
    const m = new Map<string, import("@/_lib/pieces/model").Piece>();
    for (const s of Object.values(v.state))
      for (const p of s.pieces?.pieces ?? []) m.set(p.id, p);
    return m;
  };
  const pa = pieces(a);
  const pb = pieces(b);
  const diff: VersionDiff = { added: [], removed: [], changed: [] };
  for (const [id, p] of Array.from(pb))
    if (!pa.has(id)) diff.added.push(p.name || p.number || id);
  for (const [id, p] of Array.from(pa))
    if (!pb.has(id)) diff.removed.push(p.name || p.number || id);
  for (const [id, q] of Array.from(pb)) {
    const p = pa.get(id);
    if (!p) continue;
    const what: string[] = [];
    if (p.name !== q.name) what.push("name");
    if (p.size !== q.size) what.push("size");
    if (JSON.stringify(p.outline) !== JSON.stringify(q.outline))
      what.push("outline");
    if (JSON.stringify(p.placement) !== JSON.stringify(q.placement))
      what.push("placement");
    if (JSON.stringify(p.grainline) !== JSON.stringify(q.grainline))
      what.push("grainline");
    if (
      JSON.stringify(
        p.cuts.map((c) => [c.material, c.quantity, c.mirrorRule]),
      ) !==
      JSON.stringify(q.cuts.map((c) => [c.material, c.quantity, c.mirrorRule]))
    )
      what.push("cuts");
    if (p.onFold !== q.onFold || p.nap !== q.nap) what.push("fold/nap");
    if (what.length)
      diff.changed.push({ name: q.name || q.number || id, what });
  }
  return diff;
}

// ------------------------------------------------------------------ search

export interface LibraryQuery {
  text: string;
  /** Only projects having all of these tags (case-insensitive). */
  tags: string[];
}

function haystack(p: Project): string {
  return [
    p.name,
    p.designer,
    p.garment,
    p.fabric,
    p.sizes.join(" "),
    p.tags.join(" "),
    p.files.map((f) => f.name).join(" "),
    p.notes.map((n) => n.text).join(" "),
  ]
    .join("\n")
    .toLowerCase();
}

/** All tags of the library: explicit tags plus designer/garment/fabric. */
export function libraryTags(projects: Project[]): string[] {
  const set = new Map<string, string>();
  for (const p of projects)
    for (const t of projectTags(p)) set.set(t.toLowerCase(), t);
  return Array.from(set.values()).sort((a, b) => a.localeCompare(b));
}

/** Explicit tags plus designer, garment type and fabric as tags. */
export function projectTags(p: Project): string[] {
  return normalizeTags([...p.tags, p.designer, p.garment, p.fabric]);
}

export function searchProjects(
  projects: Project[],
  query: LibraryQuery,
): Project[] {
  const words = query.text.toLowerCase().split(/\s+/).filter(Boolean);
  const tags = query.tags.map((t) => t.toLowerCase());
  return projects
    .filter((p) => {
      const h = haystack(p);
      if (!words.every((w) => h.includes(w))) return false;
      const have = projectTags(p).map((t) => t.toLowerCase());
      return tags.every((t) => have.includes(t));
    })
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

// ------------------------------------------------------------------ notes

export function addNote(
  project: Project,
  scope: NoteScope,
  text: string,
  photoIds: string[] = [],
  now = Date.now(),
): Project {
  if (!text.trim() && photoIds.length === 0) return project;
  const note: ProjectNote = {
    id: newId(),
    scope,
    text: text.trim(),
    photoIds,
    createdAt: now,
  };
  return { ...project, notes: [...project.notes, note], updatedAt: now };
}

export function notesForPiece(
  project: Project,
  pieceId: string,
): ProjectNote[] {
  return project.notes.filter(
    (n) => n.scope.kind !== "project" && n.scope.pieceId === pieceId,
  );
}

export function touch(project: Project, now = Date.now()): Project {
  return { ...project, updatedAt: now };
}
