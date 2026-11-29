import type { ExtractedPage } from '../types.ts';

const DB_NAME = 'study_buddy_pdf_cache_v1';
const DB_VERSION = 2;
const STORE_NAME = 'pdfs';
const PAGES_STORE_NAME = 'pages';

const memoryBytesCache = new Map<string, Uint8Array>();
const memoryPagesCache = new Map<string, ExtractedPage[]>();

function openCacheDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
      if (!db.objectStoreNames.contains(PAGES_STORE_NAME)) {
        db.createObjectStore(PAGES_STORE_NAME);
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
  const key = makeCacheKey(userId, docId);
  const mem = memoryBytesCache.get(key);
  if (mem && mem.length > 0) {
    return mem;
  }

  try {
    const db = await openCacheDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => {
        const val = req.result as { bytes?: ArrayBuffer } | undefined;
        if (val?.bytes) {
          const bytes = new Uint8Array(val.bytes);
          memoryBytesCache.set(key, bytes);
          resolve(bytes);
        } else {
          resolve(null);
        }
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
  const key = makeCacheKey(userId, docId);
  memoryBytesCache.set(key, bytes);
  try {
    const db = await openCacheDb();
    const copy = bytes.slice().buffer;
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put({ bytes: copy, cachedAt: Date.now() }, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Optional local cache: silently ignore storage quota or private-mode failures
  }
}

export async function getCachedDocumentPages(
  userId: string,
  docId: string
): Promise<ExtractedPage[] | null> {
  const key = makeCacheKey(userId, docId);
  const mem = memoryPagesCache.get(key);
  if (mem && mem.length > 0) {
    return mem;
  }

  try {
    const db = await openCacheDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(PAGES_STORE_NAME, 'readonly');
      const store = tx.objectStore(PAGES_STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => {
        const val = req.result as { pages?: ExtractedPage[] } | undefined;
        if (val?.pages && val.pages.length > 0) {
          memoryPagesCache.set(key, val.pages);
          resolve(val.pages);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function setCachedDocumentPages(
  userId: string,
  docId: string,
  pages: ExtractedPage[]
): Promise<void> {
  if (!pages || pages.length === 0) return;
  const key = makeCacheKey(userId, docId);
  memoryPagesCache.set(key, pages);
  try {
    const db = await openCacheDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(PAGES_STORE_NAME, 'readwrite');
      const store = tx.objectStore(PAGES_STORE_NAME);
      store.put({ pages, cachedAt: Date.now() }, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Optional local cache
  }
}

export async function removeCachedPdfBytes(userId: string, docId: string): Promise<void> {
  const key = makeCacheKey(userId, docId);
  memoryBytesCache.delete(key);
  memoryPagesCache.delete(key);
  try {
    const db = await openCacheDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction([STORE_NAME, PAGES_STORE_NAME], 'readwrite');
      tx.objectStore(STORE_NAME).delete(key);
      tx.objectStore(PAGES_STORE_NAME).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore cache cleanup errors
  }
}
