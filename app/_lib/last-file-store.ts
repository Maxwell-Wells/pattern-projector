/**
 * Keeps a local copy of the last opened pattern file in IndexedDB so that a
 * reload or browser crash can reopen it without the user picking it again.
 *
 * The copy never leaves the device and the original file is never modified.
 */
const DB_NAME = "pattern-projector";
const STORE = "files";
const LAST_FILE_KEY = "last";
/** Don't keep very large files around. */
export const MAX_STORED_FILE_BYTES = 200 * 1024 * 1024;

interface StoredFile {
  name: string;
  type: string;
  lastModified: number;
  data: Blob;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function run<T>(
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest,
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const request = fn(tx.objectStore(STORE));
        tx.oncomplete = () => {
          db.close();
          resolve(request.result as T);
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error);
        };
      }),
  );
}

export async function saveLastFile(file: File): Promise<void> {
  if (file.size > MAX_STORED_FILE_BYTES) {
    await clearLastFile();
    return;
  }
  const stored: StoredFile = {
    name: file.name,
    type: file.type,
    lastModified: file.lastModified,
    data: file,
  };
  await run("readwrite", (store) => store.put(stored, LAST_FILE_KEY));
}

export async function loadLastFile(): Promise<File | null> {
  const stored = await run<StoredFile | undefined>("readonly", (store) =>
    store.get(LAST_FILE_KEY),
  );
  if (!stored || !stored.data) {
    return null;
  }
  return new File([stored.data], stored.name, {
    type: stored.type,
    lastModified: stored.lastModified,
  });
}

export async function clearLastFile(): Promise<void> {
  await run("readwrite", (store) => store.delete(LAST_FILE_KEY));
}
