/**
 * IndexedDB wrapper — centralized access, transactions, error mapping
 * UI must never access indexedDB directly.
 */
import { DB_NAME, DB_VERSION, StoreName } from './constants';
import { applyMigrations } from './migrations';
import { DbNotAvailableError, DbVersionBlockedError, DbQuotaExceededError, DbTransactionAbortedError, isQuotaError, mapIdbError } from './errors';

let dbPromise: Promise<IDBDatabase> | null = null;

function isIndexedDBAvailable(): boolean {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

export async function openDB(): Promise<IDBDatabase> {
  if (!isIndexedDBAvailable()) throw new DbNotAvailableError();
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = (ev) => {
      const db = (ev.target as IDBOpenDBRequest).result;
      applyMigrations(db, ev.oldVersion, ev.newVersion ?? DB_VERSION);
    };

    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
        // Inform app — caller should reload or handle
        console.warn('[DB] versionchange — closing old connection');
      };
      db.onclose = () => {
        dbPromise = null;
      };
      resolve(db);
    };

    req.onerror = () => reject(mapIdbError(req.error, 'فشل فتح قاعدة البيانات'));
    req.onblocked = () => reject(new DbVersionBlockedError());
  });

  // Extra safety: map quota during open too
  try {
    return await dbPromise;
  } catch (e) {
    dbPromise = null;
    if (isQuotaError(e)) throw new DbQuotaExceededError();
    throw e;
  }
}

export async function closeDB(): Promise<void> {
  if (dbPromise) {
    const db = await dbPromise.catch(() => null);
    if (db) db.close();
    dbPromise = null;
  }
}

/** For tests: delete DB */
export async function deleteDB(): Promise<void> {
  await closeDB();
  if (!isIndexedDBAvailable()) return;
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(mapIdbError(req.error));
    req.onblocked = () => reject(new DbVersionBlockedError());
  });
}

/** Run transaction across stores — atomicity guaranteed by IDB */
export async function withTransaction<T>(
  stores: StoreName[],
  mode: IDBTransactionMode,
  fn: (tx: IDBTransaction) => Promise<T>
): Promise<T> {
  const db = await openDB();
  return new Promise<T>((resolve, reject) => {
    let result: T;
    let fnError: unknown = null;
    const tx = db.transaction(stores, mode);
    tx.oncomplete = () => {
      if (fnError) reject(mapIdbError(fnError));
      else resolve(result);
    };
    tx.onerror = () => reject(mapIdbError(tx.error, 'فشلت المعاملة'));
    tx.onabort = () => {
      if (fnError) reject(mapIdbError(fnError));
      else reject(new DbTransactionAbortedError(tx.error?.message));
    };
    (async () => {
      try {
        result = await fn(tx);
      } catch (e) {
        fnError = e;
        try { tx.abort(); } catch {}
        // error will surface via onabort/oncomplete
        if (isQuotaError(e)) fnError = new DbQuotaExceededError((e as Error).message);
      }
    })();
  });
}

/** Promisify helpers */
export function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(mapIdbError(req.error));
  });
}

export function cursorToArray<T>(req: IDBRequest<IDBCursorWithValue | null>): Promise<T[]> {
  return new Promise<T[]>((resolve, reject) => {
    const out: T[] = [];
    req.onsuccess = () => {
      const cur = req.result;
      if (cur) {
        out.push(cur.value as T);
        cur.continue();
      } else resolve(out);
    };
    req.onerror = () => reject(mapIdbError(req.error));
  });
}

/** Estimate storage quota (best-effort) */
export async function getStorageEstimate(): Promise<{ usage?: number; quota?: number; usageRatio?: number }> {
  try {
    if (navigator.storage?.estimate) {
      const est = await navigator.storage.estimate();
      const ratio = est.quota && est.usage ? est.usage / est.quota : undefined;
      return { usage: est.usage, quota: est.quota, usageRatio: ratio };
    }
  } catch {}
  return {};
}

/** Check if persistent storage is available (best-effort) */
export async function isPersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage?.persisted) return await navigator.storage.persisted();
  } catch {}
  return false;
}
