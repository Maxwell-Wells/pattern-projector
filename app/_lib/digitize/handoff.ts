/**
 * Passes a finished SVG from the Digitize page to the projector page through
 * IndexedDB, so a large embedded image never goes through the network or the
 * 5 MB localStorage limit. Everything stays on this device.
 */
const DB = "pattern-projector-digitize";
const STORE = "handoff";
const KEY = "svg";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function putHandoff(name: string, svg: string): Promise<void> {
  const db = await open();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put({ name, svg }, KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

/** Returns the pending SVG as a File and clears it, or null if there is none. */
export async function takeHandoff(): Promise<File | null> {
  const db = await open();
  const value = await new Promise<{ name: string; svg: string } | undefined>(
    (resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      const store = tx.objectStore(STORE);
      const get = store.get(KEY);
      store.delete(KEY);
      tx.oncomplete = () => resolve(get.result);
      tx.onerror = () => reject(tx.error);
    },
  );
  db.close();
  return value
    ? new File([value.svg], value.name, { type: "image/svg+xml" })
    : null;
}
