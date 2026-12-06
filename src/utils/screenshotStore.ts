/**
 * Extension-origin IndexedDB store for handing large full-page PNG Blobs
 * between `sidepanel.html` and `editor.html` without hitting storage.local quotas.
 */

export interface StoredScreenshot {
  id: string;
  blob: Blob;
  width: number;
  height: number;
  title: string;
  url: string;
  mode: 'visible' | 'fullpage' | 'region';
  createdAt: number;
}

const DB_NAME = 'devside-screenshots';
const STORE_NAME = 'captures';
const DB_VERSION = 1;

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
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

export async function saveScreenshotToDb(item: StoredScreenshot): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to save screenshot'));
    });
  } finally {
    db.close();
  }
}

export async function loadScreenshotFromDb(id = 'latest'): Promise<StoredScreenshot | null> {
  const db = await openDb();
  try {
    return await new Promise<StoredScreenshot | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve((req.result as StoredScreenshot | undefined) ?? null);
      req.onerror = () => reject(req.error ?? new Error('Failed to load screenshot'));
    });
  } finally {
    db.close();
  }
}
