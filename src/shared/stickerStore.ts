/**
 * Where the custom stickers live. They are pictures, so they go in IndexedDB (chrome.storage.local is
 * capped at about 10 MB). The content script runs on facebook.com, so the database belongs to that
 * origin: clearing the site's data in Chrome clears the stickers too.
 */

export interface StickerRecord {
  id: string;
  blob: Blob;
  width: number;
  height: number;
  createdAt: number;
}

export interface StickerStore {
  /** Newest first. */
  list: () => Promise<StickerRecord[]>;
  add: (input: { blob: Blob; width: number; height: number }) => Promise<StickerRecord>;
  remove: (id: string) => Promise<void>;
}

export const STICKER_DB_NAME = 'mui_stickers';
export const STICKER_DB_VERSION = 1;
export const STICKER_STORE_NAME = 'stickers';
/** Stops a runaway import from filling the disk. */
export const STICKER_LIMIT = 300;

function newId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    // fall through
  }
  return `st-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
  });
}

function sortNewestFirst(records: StickerRecord[]): StickerRecord[] {
  return [...records].sort((a, b) => b.createdAt - a.createdAt);
}

export function createIndexedDbStickerStore(
  factory: IDBFactory | undefined = typeof indexedDB === 'undefined' ? undefined : indexedDB,
): StickerStore {
  let dbPromise: Promise<IDBDatabase> | null = null;

  const open = (): Promise<IDBDatabase> => {
    if (!factory) return Promise.reject(new Error('IndexedDB is not available'));
    if (!dbPromise) {
      dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
        const request = factory.open(STICKER_DB_NAME, STICKER_DB_VERSION);
        request.onupgradeneeded = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains(STICKER_STORE_NAME)) {
            db.createObjectStore(STICKER_STORE_NAME, { keyPath: 'id' });
          }
        };
        request.onsuccess = () => {
          const db = request.result;
          // Another tab upgrading or the browser closing the connection: reopen on next use.
          db.onclose = () => {
            dbPromise = null;
          };
          db.onversionchange = () => {
            db.close();
            dbPromise = null;
          };
          resolve(db);
        };
        request.onerror = () => {
          dbPromise = null;
          reject(request.error ?? new Error('Could not open the sticker database'));
        };
      });
    }
    return dbPromise;
  };

  return {
    async list() {
      const db = await open();
      const tx = db.transaction(STICKER_STORE_NAME, 'readonly');
      const records = await requestToPromise(
        tx.objectStore(STICKER_STORE_NAME).getAll() as IDBRequest<StickerRecord[]>,
      );
      return sortNewestFirst(records);
    },

    async add({ blob, width, height }) {
      const db = await open();
      const count = await requestToPromise(
        db.transaction(STICKER_STORE_NAME, 'readonly').objectStore(STICKER_STORE_NAME).count(),
      );
      if (count >= STICKER_LIMIT) throw new Error('Sticker limit reached');
      const record: StickerRecord = { id: newId(), blob, width, height, createdAt: Date.now() };
      const tx = db.transaction(STICKER_STORE_NAME, 'readwrite');
      tx.objectStore(STICKER_STORE_NAME).put(record);
      await transactionDone(tx);
      return record;
    },

    async remove(id) {
      const db = await open();
      const tx = db.transaction(STICKER_STORE_NAME, 'readwrite');
      tx.objectStore(STICKER_STORE_NAME).delete(id);
      await transactionDone(tx);
    },
  };
}

/** Same contract as the real store, kept in memory. For tests and for pages without IndexedDB. */
export function createMemoryStickerStore(initial: StickerRecord[] = []): StickerStore {
  const records = new Map<string, StickerRecord>(initial.map((r) => [r.id, r]));
  let clock = initial.reduce((max, r) => Math.max(max, r.createdAt), 0);
  return {
    async list() {
      return sortNewestFirst([...records.values()]);
    },
    async add({ blob, width, height }) {
      if (records.size >= STICKER_LIMIT) throw new Error('Sticker limit reached');
      // Strictly increasing so "newest first" stays deterministic when two adds share a millisecond.
      clock = Math.max(clock + 1, Date.now());
      const record: StickerRecord = { id: newId(), blob, width, height, createdAt: clock };
      records.set(record.id, record);
      return record;
    },
    async remove(id) {
      records.delete(id);
    },
  };
}
