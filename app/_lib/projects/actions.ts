/** Browser-side project operations combining IndexedDB and localStorage. */
import { newId } from "@/_lib/pieces/model";
import {
  deleteBlob,
  getBlob,
  base64ToBlob,
  blobToBase64,
  getProject,
  listProjects,
  putBlob,
  putProject,
  requestPersistence,
} from "./db";
import { makeThumbnail } from "./media";
import {
  FileState,
  Project,
  ProjectFile,
  allFileNames,
  newProject,
  readFileState,
  uniqueFileName,
  writeFileState,
} from "./model";
import {
  ExportedBlob,
  buildExport,
  parseExport,
  prepareImport,
  projectBlobIds,
} from "./transfer";

export const PROJECT_CHANGED_EVENT = "pp-projects-changed";

function changed() {
  window.dispatchEvent(new Event(PROJECT_CHANGED_EVENT));
}

export async function saveProject(p: Project): Promise<Project> {
  const next = { ...p, updatedAt: Date.now() };
  await putProject(next);
  changed();
  return next;
}

async function storeFile(
  p: Project,
  taken: string[],
  file: File,
): Promise<ProjectFile> {
  const blobId = newId();
  await putBlob(blobId, file, file.name);
  return {
    id: newId(),
    name: uniqueFileName(file.name, taken),
    blobId,
    mime: file.type,
    size: file.size,
    addedAt: Date.now(),
  };
}

export async function addPatternFiles(
  p: Project,
  files: File[],
  keepNames = false,
): Promise<Project> {
  const all = await listProjects();
  const taken = allFileNames(all.filter((x) => x.id !== p.id));
  const next = { ...p, files: [...p.files] };
  for (const f of files) {
    const pf = await storeFile(
      next,
      keepNames ? [] : [...taken, ...next.files.map((x) => x.name)],
      f,
    );
    next.files.push(pf);
    next.activeFileId = next.activeFileId ?? pf.id;
    if (!next.thumbnailBlobId) {
      const th = await makeThumbnail(f, f.name);
      if (th) {
        const id = newId();
        await putBlob(id, th, "thumbnail.jpg");
        next.thumbnailBlobId = id;
      }
    }
  }
  return saveProject(next);
}

export async function createProject(
  name: string,
  files: File[],
  keepNames = false,
): Promise<Project> {
  await requestPersistence();
  const base = newProject(name || files[0]?.name.replace(/\.[^.]+$/, "") || "");
  return addPatternFiles(base, files, keepNames);
}

export async function attachInstructions(
  p: Project,
  file: File,
): Promise<Project> {
  if (p.instructions) await deleteBlob(p.instructions.blobId);
  const blobId = newId();
  await putBlob(blobId, file, file.name);
  return saveProject({
    ...p,
    instructions: {
      id: newId(),
      name: file.name,
      blobId,
      mime: file.type,
      size: file.size,
      addedAt: Date.now(),
    },
  });
}

export async function removeProject(p: Project): Promise<void> {
  const { deleteProject } = await import("./db");
  await deleteProject(p);
  for (const f of p.files) {
    for (const k of [
      "pieces",
      "stitchSettings",
      "lineThickness",
      "svgDpi",
      "localTransform",
      "visibleLayers",
    ]) {
      localStorage.removeItem(`${k}:${f.name}`);
    }
  }
  changed();
}

export async function loadFile(
  p: Project,
  fileId: string | null,
): Promise<File | null> {
  const pf =
    p.files.find((f) => f.id === (fileId ?? p.activeFileId)) ?? p.files[0];
  if (!pf) return null;
  const blob = await getBlob(pf.blobId);
  return blob
    ? new File([blob], pf.name, { type: pf.mime || blob.type })
    : null;
}

export async function exportProject(p: Project): Promise<Blob> {
  const blobs: Record<string, ExportedBlob> = {};
  for (const id of projectBlobIds(p)) {
    const b = await getBlob(id);
    if (b)
      blobs[id] = { name: id, mime: b.type, base64: await blobToBase64(b) };
  }
  const live: Record<string, FileState> = {};
  for (const f of p.files) live[f.id] = readFileState(localStorage, f.name);
  const data = buildExport(p, blobs, live);
  return new Blob([JSON.stringify(data)], { type: "application/json" });
}

export async function importProject(
  text: string,
): Promise<{ ok: true; project: Project } | { ok: false; reason: string }> {
  const parsed = parseExport(text);
  if (!parsed.ok) return parsed;
  const all = await listProjects();
  const prep = prepareImport(parsed.data, allFileNames(all));
  for (const [id, b] of Object.entries(prep.blobs)) {
    await putBlob(id, base64ToBlob(b), b.name);
  }
  for (const f of prep.project.files) {
    const s = prep.live[f.id];
    if (s) writeFileState(localStorage, f.name, s);
  }
  await putProject(prep.project);
  changed();
  return { ok: true, project: prep.project };
}

export { getProject, listProjects };
