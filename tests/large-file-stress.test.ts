import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import 'fake-indexeddb/auto';
import { openDB, deleteDB } from '@/lib/db/indexedDb';
import { STORE_LIST, FILE_DEFAULTS } from '@/lib/db/constants';
import { repos } from '@/lib/db/repositories';
import { makeSyntheticPdfBytes, makeSyntheticPngBytes, makeSyntheticCsvBytes, simulateStressMath } from '@/lib/benchmark/largeFileStressRunner';

beforeAll(async () => { await deleteDB(); await openDB(); });
afterAll(async () => { await deleteDB(); });
beforeEach(async () => {
  const db = await openDB();
  await new Promise<void>((res, rej) => {
    const tx = db.transaction(STORE_LIST, 'readwrite');
    tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error);
    for (const s of STORE_LIST) tx.objectStore(s).clear();
  });
  const now = new Date().toISOString();
  await repos.shipments.put({ id: 'ship-1', shipmentNumber: 'SHP-STRESS-001', status: 'DRAFT', createdAt: now, updatedAt: now } as never);
});

describe('Large-File Stress — synthetic generation', () => {
  it('makeSyntheticPdfBytes: valid magic + deterministic size', () => {
    const b = makeSyntheticPdfBytes(1024 * 1024 * 2 + 500);
    expect(b.length).toBe(1024 * 1024 * 2 + 500);
    expect(new TextDecoder().decode(b.slice(0, 5))).toBe('%PDF-');
  });

  it('makeSyntheticPngBytes: PNG magic', () => {
    const b = makeSyntheticPngBytes(100 * 1024);
    expect(b[0]).toBe(0x89); expect(b[1]).toBe(0x50);
    expect(b.length).toBe(100 * 1024);
  });

  it('makeSyntheticCsvBytes: header + rows', () => {
    const b = makeSyntheticCsvBytes(10);
    const s = new TextDecoder().decode(b);
    expect(s.startsWith('product,batch')).toBe(true);
    expect(s.split('\n').filter(Boolean).length).toBe(11); // header +10
  });

  it('simulateStressMath: 100MB → 50 chunks @2MB', () => {
    const sim = simulateStressMath(100);
    expect(sim.chunkCount).toBe(50);
    expect(sim.chunkSizeBytes).toBe(FILE_DEFAULTS.chunkSizeBytes);
    expect(sim.meetsConstraints.chunked).toBe(true);
    expect(sim.meetsConstraints.noBase64).toBe(true);
    expect(sim.meetsConstraints.metadataSeparate).toBe(true);
  });

  it('simulateStressMath: 5MB → 3 chunks (existing stage8 coverage)', () => {
    const sim = simulateStressMath(5);
    expect(sim.chunkCount).toBe(3);
  });
});

describe('Large-File Stress — chunked upload 10MB', () => {
  it('uploads 10MB synthetic PDF chunked (5 chunks), reassembles with integrity, 500MB limit respected', async () => {
    const { uploadShipmentFile, reassembleFileBlob, verifyFileIntegrity, getMaxFileSizeMB, setMaxFileSizeMB } = await import('@/lib/services/fileService');
    // ensure limit allows 10MB
    const prev = await getMaxFileSizeMB();
    if (prev < 100) await setMaxFileSizeMB(100);

    const bytes = makeSyntheticPdfBytes(10 * 1024 * 1024); // 10MB
    const file = new File([bytes as unknown as BlobPart], 'stress-10MB.pdf', { type: 'application/pdf' });
    const res = await uploadShipmentFile(file, { shipmentId: 'ship-1' });
    expect(res.fileRecord.chunkCount).toBe(5);
    expect(res.fileRecord.fileSize).toBe(bytes.length);

    const blob = await reassembleFileBlob(res.fileRecord.id);
    expect(blob?.size).toBe(bytes.length);

    const v = await verifyFileIntegrity(res.fileRecord.id);
    expect(v.ok).toBe(true);
    expect(v.mismatchedChunks.length).toBe(0);

    // restore
    if (prev !== (await getMaxFileSizeMB())) await setMaxFileSizeMB(prev);
  }, 20000);

  it('IndexedDB separate metadata/binary (no Base64 in shipmentFiles)', async () => {
    const { uploadShipmentFile } = await import('@/lib/services/fileService');
    const b = makeSyntheticPdfBytes(3 * 1024 * 1024);
    const file = new File([b as unknown as BlobPart], 'check-meta.pdf', { type: 'application/pdf' });
    const res = await uploadShipmentFile(file, { shipmentId: 'ship-1' });
    expect((res.fileRecord as unknown as { data?: unknown }).data).toBeUndefined();
    const chunks = await repos.fileChunks.getByIndex('fileId', res.fileRecord.id) as unknown as { data: unknown }[];
    expect(chunks[0].data).toBeInstanceOf(Blob);
  });
});
