import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import 'fake-indexeddb/auto';
import { DB_NAME, DB_VERSION, STORE_LIST } from '@/lib/db/constants';
import { openDB, deleteDB, withTransaction } from '@/lib/db/indexedDb';
import { repos } from '@/lib/db/repositories';
import { exportBackup, validateBackup, importBackup, sha256Hex } from '@/lib/db/backup';
import { canTransitionBatch, canTransitionShipment, oneMonthExpiry, invariantQuarantineFullQuantity, invariantNoFinalClearanceIfQuarantined } from '@/lib/domain/stateMachines';
import { fileUploadSchema } from '@/lib/domain/validators';

beforeAll(async () => {
  await deleteDB();
  await openDB();
});

afterAll(async () => {
  await deleteDB();
});

beforeEach(async () => {
  // clear all stores before each test
  const db = await openDB();
  await new Promise<void>((res, rej) => {
    const tx = db.transaction(STORE_LIST, 'readwrite');
    const pending = STORE_LIST.length;
    if (pending === 0) return res();
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
    for (const s of STORE_LIST) tx.objectStore(s).clear();
  });
});

describe('IndexedDB schema', () => {
  it('creates all 23 object stores', async () => {
    const db = await openDB();
    for (const s of STORE_LIST) {
      expect(db.objectStoreNames.contains(s), `missing store ${s}`).toBe(true);
    }
    expect(STORE_LIST.length).toBe(23);
  });

  it('has correct db name/version', async () => {
    const db = await openDB();
    expect(db.name).toBe(DB_NAME);
    expect(db.version).toBe(DB_VERSION);
  });

  it('has unique index on shipments.shipmentNumber', async () => {
    const s1 = { id: 's1', shipmentNumber: 'SHP-TEST-001', status: 'DRAFT', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    const s2 = { id: 's2', shipmentNumber: 'SHP-TEST-001', status: 'DRAFT', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    await repos.shipments.put(s1 as never);
    await expect(repos.shipments.add(s2 as never)).rejects.toThrow();
  });
});

describe('Repository CRUD', () => {
  it('put/get/delete/count', async () => {
    const s = { id: 'x1', shipmentNumber: 'SHP-CRUD-1', status: 'DRAFT', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    await repos.shipments.put(s as never);
    expect(await repos.shipments.getById('x1')).toMatchObject({ shipmentNumber: 'SHP-CRUD-1' });
    expect(await repos.shipments.count()).toBe(1);
    await repos.shipments.delete('x1');
    expect(await repos.shipments.getById('x1')).toBeUndefined();
  });

  it('getByIndex works', async () => {
    const now = new Date().toISOString();
    await repos.shipments.put({ id: 'a1', shipmentNumber: 'SHP-IDX-1', status: 'DRAFT', createdAt: now, updatedAt: now } as never);
    await repos.shipments.put({ id: 'a2', shipmentNumber: 'SHP-IDX-2', status: 'DRAFT', createdAt: now, updatedAt: now } as never);
    const byStatus = await repos.shipments.getByIndex('status', 'DRAFT');
    expect(byStatus.length).toBe(2);
  });
});

describe('Transaction atomicity', () => {
  it('atomic multi-record operation rolls back on quota/abort', async () => {
    // simulate abort inside transaction
    await expect(
      withTransaction(['shipments', 'batches'], 'readwrite', async (tx) => {
        const s = tx.objectStore('shipments');
        await new Promise<void>((res, rej) => {
          const req = s.put({ id: 'tx-s1', shipmentNumber: 'SHP-TX-1', status: 'DRAFT', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
          req.onsuccess = () => res();
          req.onerror = () => rej(req.error);
        });
        throw new Error('simulated failure');
      })
    ).rejects.toThrow();

    // Verify nothing was committed
    expect(await repos.shipments.getById('tx-s1')).toBeUndefined();
  });

  it('successful transaction commits all', async () => {
    await withTransaction(['shipments', 'batches'], 'readwrite', async (tx) => {
      await new Promise<void>((res, rej) => {
        const req = tx.objectStore('shipments').put({ id: 'tx-s2', shipmentNumber: 'SHP-TX-2', status: 'DRAFT', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
        req.onsuccess = () => res();
        req.onerror = () => rej(req.error);
      });
      await new Promise<void>((res, rej) => {
        const req = tx.objectStore('batches').put({ id: 'tx-b1', shipmentId: 'tx-s2', productId: 'p1', batchNumber: 'B1', quantity: 10, status: 'PENDING_INSPECTION', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
        req.onsuccess = () => res();
        req.onerror = () => rej(req.error);
      });
    });
    expect((await repos.shipments.getById('tx-s2'))?.shipmentNumber).toBe('SHP-TX-2');
    expect((await repos.batches.getById('tx-b1'))?.batchNumber).toBe('B1');
  });
});

describe('Backup/Restore', () => {
  it('export includes checksum and round-trips', async () => {
    await repos.shipments.put({ id: 'bk1', shipmentNumber: 'SHP-BK-1', status: 'DRAFT', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() } as never);
    const bf = await exportBackup();
    expect(bf.meta.dbName).toBe(DB_NAME);
    expect(bf.checksum).toMatch(/^[a-f0-9]{64}$/);
    const v = await validateBackup(bf);
    expect(v.ok).toBe(true);
    expect(v.preview['shipments']).toBe(1);
  });

  it('rejects tampered checksum', async () => {
    await repos.shipments.put({ id: 'bk2', shipmentNumber: 'SHP-BK-2', status: 'DRAFT', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() } as never);
    const bf = await exportBackup();
    const tampered = { ...bf, checksum: '0'.repeat(64) };
    const v = await validateBackup(tampered);
    expect(v.ok).toBe(false);
    expect(v.errors.join()).toMatch(/checksum/i);
  });

  it('rejects oversized / bad structure', async () => {
    const v = await validateBackup({ meta: {}, data: null, checksum: 'abc' });
    expect(v.ok).toBe(false);
  });

  it('rejects path traversal keys', async () => {
    const bf = await exportBackup();
    const bad = { ...bf, data: { ...bf.data, '../evil': [] } };
    // need to re-compute checksum to bypass checksum check, or test that it flags
    const { sha256Hex } = await import('@/lib/db/backup');
    // just test validate directly with bad key + recomputed checksum
    const meta = bf.meta;
    const data = bad.data as never;
    const { computeChecksum } = await import('@/lib/db/backup');
    const checksum = await computeChecksum(meta, data);
    const v = await validateBackup({ meta, data, checksum });
    expect(v.ok).toBe(false);
    expect(v.errors.join()).toMatch(/غير آمن/);
  });

  it('import with overwrite restores', async () => {
    await repos.shipments.put({ id: 'bk3', shipmentNumber: 'SHP-BK-3', status: 'DRAFT', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() } as never);
    const bf = await exportBackup();
    // clear
    await repos.shipments.clear();
    expect(await repos.shipments.count()).toBe(0);
    await importBackup(bf as never, { overwrite: true });
    expect(await repos.shipments.count()).toBe(1);
  });

  it('sha256 produces known vector', async () => {
    // sha256('hello') known
    const h = await sha256Hex('hello');
    expect(h).toBe('2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824');
  });
});

describe('State machines', () => {
  it('batch transitions', () => {
    expect(canTransitionBatch('PENDING_INSPECTION', 'QUARANTINED')).toBe(true);
    expect(canTransitionBatch('FINAL_CLEARED', 'REJECTED')).toBe(false);
    expect(canTransitionBatch('QUARANTINED', 'RELEASED_FROM_QUARANTINE')).toBe(true);
  });
  it('shipment transitions', () => {
    expect(canTransitionShipment('DRAFT', 'DOCUMENTS_RECEIVED')).toBe(true);
    expect(canTransitionShipment('CLOSED', 'DRAFT')).toBe(false);
  });
  it('oneMonthExpiry', () => {
    const e = oneMonthExpiry('2026-11-20T00:00:00.000Z');
    expect(e).toBe('2026-12-20T00:00:00.000Z');
  });
  it('quarantine invariants', () => {
    expect(invariantQuarantineFullQuantity(5000, 10000, 'IMPORT_CONDITION')).toMatch(/كامل/);
    expect(invariantQuarantineFullQuantity(10000, 10000, 'IMPORT_CONDITION')).toBeNull();
    expect(invariantNoFinalClearanceIfQuarantined(true)).toMatch(/محجورة/);
  });
});

describe('Validation', () => {
  it('rejects unsafe file name', () => {
    const bad = { name: '../etc/passwd', type: 'application/pdf', size: 1000 };
    expect(() => fileUploadSchema.parse(bad)).toThrow();
  });
  it('rejects oversized file', () => {
    const big = { name: 'a.pdf', type: 'application/pdf', size: 20 * 1024 * 1024 };
    expect(() => fileUploadSchema.parse(big)).toThrow();
  });
  it('allows valid pdf', () => {
    const ok = { name: 'report.pdf', type: 'application/pdf', size: 5000 };
    expect(() => fileUploadSchema.parse(ok)).not.toThrow();
  });
});
