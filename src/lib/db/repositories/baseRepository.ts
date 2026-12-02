/**
 * Generic repository — all entity access goes through here.
 * Validates at boundary, handles not-found, enforces safe errors.
 */
import { StoreName } from '../constants';
import { reqToPromise, withTransaction, openDB } from '../indexedDb';
import { DbNotFoundError, DbValidationError, mapIdbError } from '../errors';
import type { BaseEntity } from '../types';

export interface RepoOptions {
  validate?: (entity: unknown) => void;
}

export class BaseRepository<T extends BaseEntity | { id: string } | { key: string }> {
  constructor(
    readonly storeName: StoreName,
    readonly options?: RepoOptions
  ) {}

  private assertValid(entity: unknown): void {
    if (this.options?.validate) {
      try {
        this.options.validate(entity);
      } catch (e) {
        throw new DbValidationError((e as Error).message);
      }
    }
  }

  async getById(id: string): Promise<T | undefined> {
    const db = await openDB();
    const tx = db.transaction(this.storeName, 'readonly');
    const store = tx.objectStore(this.storeName);
    try {
      const res = await reqToPromise<T | undefined>(store.get(id));
      return res;
    } catch (e) {
      throw mapIdbError(e);
    }
  }

  async getOrThrow(id: string): Promise<T> {
    const found = await this.getById(id);
    if (!found) throw new DbNotFoundError(this.storeName, id);
    return found;
  }

  async getAll(): Promise<T[]> {
    const db = await openDB();
    const tx = db.transaction(this.storeName, 'readonly');
    const store = tx.objectStore(this.storeName);
    return reqToPromise<T[]>(store.getAll());
  }

  async getByIndex(indexName: string, value: IDBValidKey): Promise<T[]> {
    const db = await openDB();
    const tx = db.transaction(this.storeName, 'readonly');
    const idx = tx.objectStore(this.storeName).index(indexName);
    return reqToPromise<T[]>(idx.getAll(value));
  }

  async getByIndexSingle(indexName: string, value: IDBValidKey): Promise<T | undefined> {
    const db = await openDB();
    const tx = db.transaction(this.storeName, 'readonly');
    const idx = tx.objectStore(this.storeName).index(indexName);
    return reqToPromise<T | undefined>(idx.get(value));
  }

  async put(entity: T): Promise<void> {
    this.assertValid(entity);
    await withTransaction([this.storeName], 'readwrite', async (tx) => {
      const store = tx.objectStore(this.storeName);
      await reqToPromise(store.put(entity));
    });
  }

  async add(entity: T): Promise<void> {
    this.assertValid(entity);
    await withTransaction([this.storeName], 'readwrite', async (tx) => {
      const store = tx.objectStore(this.storeName);
      await reqToPromise(store.add(entity));
    });
  }

  async delete(id: string): Promise<void> {
    await withTransaction([this.storeName], 'readwrite', async (tx) => {
      const store = tx.objectStore(this.storeName);
      await reqToPromise(store.delete(id));
    });
  }

  async count(): Promise<number> {
    const db = await openDB();
    const tx = db.transaction(this.storeName, 'readonly');
    return reqToPromise<number>(tx.objectStore(this.storeName).count());
  }

  async clear(): Promise<void> {
    await withTransaction([this.storeName], 'readwrite', async (tx) => {
      await reqToPromise(tx.objectStore(this.storeName).clear());
    });
  }

  async bulkPut(entities: T[]): Promise<void> {
    for (const e of entities) this.assertValid(e);
    await withTransaction([this.storeName], 'readwrite', async (tx) => {
      const store = tx.objectStore(this.storeName);
      for (const ent of entities) await reqToPromise(store.put(ent));
    });
  }
}
