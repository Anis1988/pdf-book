import type { LibraryEntry } from '../types/book';

const DB_NAME = 'aetherfolio-library-db';
const DB_VERSION = 1;
const STORE_NAME = 'books';
const MAX_STORED_BYTES = 180 * 1024 * 1024; // 180 MB safety cap per cached book

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/**
 * Converts a blob/object URL to a compact WebP/JPEG data URL for persistent bookshelf covers.
 */
export async function urlToCoverDataUrl(srcUrl: string): Promise<string | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const targetW = 240;
        const scale = targetW / Math.max(1, img.naturalWidth);
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/webp', 0.78));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = srcUrl;
  });
}

export async function listLibraryEntries(): Promise<LibraryEntry[]> {
  try {
    const db = await openDb();
    return await new Promise<LibraryEntry[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const entries = (req.result as LibraryEntry[]) || [];
        entries.sort((a, b) => b.updatedAt - a.updatedAt);
        resolve(entries);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function saveLibraryEntry(entry: LibraryEntry): Promise<void> {
  try {
    // Skip storing raw files if total payload exceeds browser safety budget
    let safeEntry = entry;
    if (entry.files && entry.files.length > 0) {
      const totalBytes = entry.files.reduce((sum, f) => sum + f.size, 0);
      if (totalBytes > MAX_STORED_BYTES) {
        safeEntry = { ...entry, files: undefined };
      }
    }

    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(safeEntry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Silently skip if browser storage quota is exceeded
  }
}

export async function updateLibraryProgress(id: string, lastPage: number): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(id);
      getReq.onsuccess = () => {
        const existing = getReq.result as LibraryEntry | undefined;
        if (existing) {
          store.put({ ...existing, lastPage, updatedAt: Date.now() });
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export async function deleteLibraryEntry(id: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}
