/**
 * IndexedDB storage for projects and their blobs (patterns, instruction
 * PDFs, photos, thumbnails). Local only. Browser-only module.
 */
import { Project, parseProject } from "./model";
import { ExportedBlob, projectBlobIds } from "./transfer";

const DB_NAME = "pattern-projector-projects";
const DB_VERSION = 1;

interface BlobRecord {
  id: string;
  name: string;
  mime: string;
  data: ArrayBuffer;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains("projects"))
          db.createObjectStore("projects", { keyPath: "id" });
        if (!db.objectStoreNames.contains("blobs"))
          db.createObjectStore("blobs", { keyPath: "id" });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        dbPromise = null;
        reject(req.error);
      };
    });
  }
  return dbPromise;
}

function wrap<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function store(name: "projects" | "blobs", mode: IDBTransactionMode) {
  const db = await open();
  return db.transaction(name, mode).objectStore(name);
}

export async function listProjects(): Promise<Project[]> {
  const all = await wrap((await store("projects", "readonly")).getAll());
  return all
    .map((r) => parseProject(r))
    .filter((p): p is Project => p !== null);
}

export async function getProject(id: string): Promise<Project | null> {
  return parseProject(
    await wrap((await store("projects", "readonly")).get(id)),
  );
}

export async function putProject(p: Project): Promise<void> {
  await wrap((await store("projects", "readwrite")).put(p));
}

export async function putBlob(
  id: string,
  blob: Blob,
  name: string,
): Promise<void> {
  const rec: BlobRecord = {
    id,
    name,
    mime: blob.type,
    data: await blob.arrayBuffer(),
  };
  await wrap((await store("blobs", "readwrite")).put(rec));
}

export async function getBlob(id: string): Promise<Blob | null> {
  const rec = (await wrap((await store("blobs", "readonly")).get(id))) as
    | BlobRecord
    | undefined;
  return rec ? new Blob([rec.data], { type: rec.mime }) : null;
}

export async function deleteBlob(id: string): Promise<void> {
  await wrap((await store("blobs", "readwrite")).delete(id));
}

/** Delete a project, its blobs and the per-file localStorage state. */
export async function deleteProject(p: Project): Promise<void> {
  for (const id of projectBlobIds(p)) await deleteBlob(id);
  await wrap((await store("projects", "readwrite")).delete(p.id));
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => {
      const s = String(r.result);
      resolve(s.slice(s.indexOf(",") + 1));
    };
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

export function base64ToBlob(b: ExportedBlob): Blob {
  const bin = atob(b.base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: b.mime });
}

/** Persistent storage request, so the browser doesn't evict patterns. */
export async function requestPersistence(): Promise<void> {
  try {
    await navigator.storage?.persist?.();
  } catch {}
}
