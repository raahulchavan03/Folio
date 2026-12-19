import type { BookMeta, BookRecord } from '../types';

const DB_NAME = 'folio-library-v1';
const DB_VERSION = 1;
const STORE_NAME = 'books';
const META_KEY = 'folio-initialized-samples';

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('createdAt', 'createdAt', { unique: false });
        store.createIndex('lastOpenedAt', 'lastOpenedAt', { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB'));
  });
}

function toMeta(record: BookRecord): BookMeta {
  const { pdfData: _pdfData, ...meta } = record;
  return meta;
}

export async function getAllBookMeta(): Promise<BookMeta[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.getAll();

    req.onsuccess = () => {
      const records = (req.result as BookRecord[]) ?? [];
      records.sort((a, b) => a.createdAt - b.createdAt);
      resolve(records.map(toMeta));
    };
    req.onerror = () => reject(req.error ?? new Error('Failed to read books'));
  });
}

export async function getBookRecord(id: string): Promise<BookRecord | null> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.get(id);

    req.onsuccess = () => {
      const result = req.result as BookRecord | undefined;
      resolve(result ?? null);
    };
    req.onerror = () => reject(req.error ?? new Error('Failed to read book'));
  });
}

export async function saveBookRecord(record: BookRecord): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.put(record);

    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to save book'));
  });
}

export async function updateBookProgress(
  id: string,
  lastPage: number,
  progress?: number
): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.get(id);

    req.onsuccess = () => {
      const record = req.result as BookRecord | undefined;
      if (record) {
        record.lastPage = lastPage;
        if (typeof progress === 'number') {
          record.progress = progress;
        }
        record.lastOpenedAt = Date.now();
        store.put(record);
      }
    };

    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to update progress'));
  });
}

export async function deleteBookRecord(id: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.delete(id);

    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to delete book'));
  });
}

/** Remove all cached cloud PDFs belonging to other users (or everyone on sign-out) */
export async function clearCloudBookCache(keepUserId?: string | null): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.openCursor();

    req.onsuccess = () => {
      const cursor = req.result;
      if (!cursor) return;
      const rec = cursor.value as BookRecord;
      if (rec.isCloud && (!keepUserId || rec.userId !== keepUserId)) {
        cursor.delete();
      }
      cursor.continue();
    };

    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to clear cloud cache'));
  });
}

export function hasSeededSamples(): boolean {
  try {
    return localStorage.getItem(META_KEY) === 'true';
  } catch {
    return false;
  }
}

export function markSamplesSeeded(): void {
  try {
    localStorage.setItem(META_KEY, 'true');
  } catch {
    // ignore storage quota errors
  }
}
