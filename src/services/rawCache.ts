const DB_NAME = 'chroma-raw-cache-v1';
const DB_VERSION = 1;
const STORE_NAME = 'activeRaw';
const ACTIVE_KEY = 'active';

export interface CachedRawRecord {
  id: string;
  name: string;
  type: string;
  size: number;
  lastModified: number;
  buffer: ArrayBuffer;
  savedAt: number;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open RAW cache database.'));
  });
}

/**
 * Cache strictly ONE raw photo in IndexedDB.
 * Uploading a new photo clears the previous cached record so storage never grows.
 */
export async function saveCachedRaw(file: File, buffer?: ArrayBuffer): Promise<void> {
  const bytes = buffer ?? (await file.arrayBuffer());
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.clear();
      const record: CachedRawRecord = {
        id: ACTIVE_KEY,
        name: file.name,
        type: file.type,
        size: file.size,
        lastModified: file.lastModified,
        buffer: bytes,
        savedAt: Date.now(),
      };
      store.put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to save RAW photo to cache.'));
      tx.onabort = () => reject(tx.error ?? new Error('RAW cache transaction aborted.'));
    });
  } finally {
    db.close();
  }
}

export async function loadCachedRaw(): Promise<CachedRawRecord | null> {
  try {
    const db = await openDb();
    try {
      return await new Promise<CachedRawRecord | null>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(ACTIVE_KEY);
        req.onsuccess = () => resolve((req.result as CachedRawRecord | undefined) ?? null);
        req.onerror = () => reject(req.error ?? new Error('Failed to read RAW cache.'));
      });
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}

export async function clearCachedRaw(): Promise<void> {
  try {
    const db = await openDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        store.clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('Failed to clear RAW cache.'));
      });
    } finally {
      db.close();
    }
  } catch {
    // Ignore errors when clearing empty or unavailable DB
  }
}
