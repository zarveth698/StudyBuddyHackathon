const DB_NAME = 'study_buddy_pdf_cache_v1';
const STORE_NAME = 'pdfs';

function openCacheDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB open failed'));
  });
}

function makeCacheKey(userId: string, docId: string): string {
  return `${userId}::${docId}`;
}

export async function getCachedPdfBytes(
  userId: string,
  docId: string
): Promise<Uint8Array | null> {
  try {
    const db = await openCacheDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(makeCacheKey(userId, docId));
      req.onsuccess = () => {
        const val = req.result as { bytes?: ArrayBuffer } | undefined;
        resolve(val?.bytes ? new Uint8Array(val.bytes) : null);
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function setCachedPdfBytes(
  userId: string,
  docId: string,
  bytes: Uint8Array
): Promise<void> {
  try {
    const db = await openCacheDb();
    const copy = bytes.slice().buffer;
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put({ bytes: copy, cachedAt: Date.now() }, makeCacheKey(userId, docId));
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Optional local cache: silently ignore storage quota or private-mode failures
  }
}

export async function removeCachedPdfBytes(userId: string, docId: string): Promise<void> {
  try {
    const db = await openCacheDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(makeCacheKey(userId, docId));
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore cache cleanup errors
  }
}
