/**
 * Export / import of a project as one JSON file: the project record, its
 * live per-file state and every blob (patterns, instructions, photos) as
 * base64. No zip needed. All local.
 */
import { newId } from "@/_lib/pieces/model";
import {
  FileState,
  Project,
  ProjectFile,
  parseProject,
  uniqueFileName,
} from "./model";
import { migrateDoc } from "@/_lib/pieces/storage";

export const EXPORT_FORMAT = "pattern-projector-project";
export const EXPORT_VERSION = 1;

export interface ExportedBlob {
  name: string;
  mime: string;
  base64: string;
}

export interface ProjectExport {
  format: typeof EXPORT_FORMAT;
  version: number;
  exportedAt: number;
  project: Project;
  blobs: Record<string, ExportedBlob>;
  /** Live state per project file id. */
  live: Record<string, FileState>;
}

/** Every blob id a project refers to. */
export function projectBlobIds(p: Project): string[] {
  const ids = new Set<string>();
  for (const f of p.files) ids.add(f.blobId);
  if (p.instructions) ids.add(p.instructions.blobId);
  if (p.thumbnailBlobId) ids.add(p.thumbnailBlobId);
  for (const n of p.notes) for (const id of n.photoIds) ids.add(id);
  return Array.from(ids);
}

export function buildExport(
  project: Project,
  blobs: Record<string, ExportedBlob>,
  live: Record<string, FileState>,
  now = Date.now(),
): ProjectExport {
  return {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    exportedAt: now,
    project,
    blobs,
    live,
  };
}

export type ParseResult =
  | { ok: true; data: ProjectExport }
  | { ok: false; reason: "json" | "format" | "project" };

export function parseExport(text: string): ParseResult {
  let raw: any;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, reason: "json" };
  }
  if (!raw || raw.format !== EXPORT_FORMAT)
    return { ok: false, reason: "format" };
  const project = parseProject(raw.project);
  if (!project) return { ok: false, reason: "project" };
  const blobs: Record<string, ExportedBlob> = {};
  if (raw.blobs && typeof raw.blobs === "object") {
    for (const id of Object.keys(raw.blobs)) {
      const b = raw.blobs[id];
      if (b && typeof b.base64 === "string")
        blobs[id] = {
          name: typeof b.name === "string" ? b.name : "file",
          mime: typeof b.mime === "string" ? b.mime : "",
          base64: b.base64,
        };
    }
  }
  const live: Record<string, FileState> = {};
  if (raw.live && typeof raw.live === "object") {
    for (const f of project.files) {
      const s = raw.live[f.id];
      if (!s) continue;
      const kv: Record<string, string> = {};
      if (s.kv && typeof s.kv === "object")
        for (const k of Object.keys(s.kv))
          if (typeof s.kv[k] === "string") kv[k] = s.kv[k];
      live[f.id] = {
        pieces: s.pieces ? migrateDoc(s.pieces, f.name) : null,
        kv,
      };
    }
  }
  return {
    ok: true,
    data: {
      format: EXPORT_FORMAT,
      version: EXPORT_VERSION,
      exportedAt: Number(raw.exportedAt) || 0,
      project,
      blobs,
      live,
    },
  };
}

export interface PreparedImport {
  project: Project;
  /** New blob id → blob. */
  blobs: Record<string, ExportedBlob>;
  /** Final file name by project file id (may differ from the exported one). */
  live: Record<string, FileState>;
}

/**
 * Give the imported project new ids (so it never overwrites an existing one)
 * and unique file names (the app keys state by file name).
 */
export function prepareImport(
  data: ProjectExport,
  takenFileNames: string[],
  now = Date.now(),
): PreparedImport {
  const idMap = new Map<string, string>();
  const remap = (id: string) => {
    let n = idMap.get(id);
    if (!n) {
      n = newId();
      idMap.set(id, n);
    }
    return n;
  };
  const taken = [...takenFileNames];
  const rename = (f: ProjectFile): ProjectFile => {
    const name = uniqueFileName(f.name, taken);
    taken.push(name);
    return { ...f, name, blobId: remap(f.blobId) };
  };
  const p = data.project;
  const files = p.files.map(rename);
  const project: Project = {
    ...p,
    id: newId(),
    name: p.name,
    files,
    activeFileId: p.activeFileId,
    thumbnailBlobId: p.thumbnailBlobId ? remap(p.thumbnailBlobId) : null,
    instructions: p.instructions
      ? { ...p.instructions, blobId: remap(p.instructions.blobId) }
      : null,
    notes: p.notes.map((n) => ({ ...n, photoIds: n.photoIds.map(remap) })),
    updatedAt: now,
  };
  const blobs: Record<string, ExportedBlob> = {};
  for (const [oldId, b] of Object.entries(data.blobs)) {
    const n = idMap.get(oldId);
    if (n) blobs[n] = b;
  }
  const live: Record<string, FileState> = {};
  files.forEach((f, i) => {
    const s = data.live[p.files[i].id];
    if (s)
      live[f.id] = s.pieces
        ? { ...s, pieces: { ...s.pieces, fileName: f.name } }
        : s;
  });
  return { project, blobs, live };
}
