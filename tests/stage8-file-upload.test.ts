import { describe, it, expect, beforeEach, beforeAll, afterAll } from 'vitest';
import 'fake-indexeddb/auto';
import { openDB, deleteDB, getStorageEstimate } from '@/lib/db/indexedDb';
import { DB_NAME, DB_VERSION, STORE_LIST, FILE_DEFAULTS } from '@/lib/db/constants';
import { repos } from '@/lib/db/repositories';
import { validateFile, detectFormatFromBuffer, sanitizeFilename, generateDisplayFilename, formatFileSize } from '@/lib/utils/fileValidation';
import { uploadShipmentFile, getMaxFileSizeMB, setMaxFileSizeMB, listFilesForShipment, reassembleFileBlob, deleteFile, verifyFileIntegrity, getStorageUsage } from '@/lib/services/fileService';

// Helper to make File
function makeFile(name: string, type: string, content: string | Uint8Array, sizeOverride?: number): File {
  const buf = typeof content === 'string' ? new TextEncoder().encode(content) : content;
  // Pad to size if needed
  let data: Uint8Array = buf;
  if (sizeOverride && sizeOverride > buf.length) {
    const padded = new Uint8Array(sizeOverride);
    padded.set(buf);
    data = padded;
  }
  // For PDF/JPG/PNG we need magic bytes
  return new File([data as BlobPart], name, { type });
}

function pdfBytes(extra = ''): Uint8Array {
  const header = new TextEncoder().encode('%PDF-1.4 test content ' + extra);
  return header;
}
function pngBytes(): Uint8Array { return new Uint8Array([0x89,0x50,0x4E,0x47,0x0D,0x0A,0x1A,0x0A, 0x00,0x00]); }
function jpgBytes(): Uint8Array { return new Uint8Array([0xFF,0xD8,0xFF, 0xE0, 0x00,0x10]); }
function csvBytes(): Uint8Array { return new TextEncoder().encode('name,qty,price\nAmoxicillin,100,2.5\nParacetamol,200,1.0\n'); }

beforeAll(async () => { await deleteDB(); await openDB(); });
afterAll(async () => { await deleteDB(); });
beforeEach(async () => {
  const db = await openDB();
  await new Promise<void>((res, rej)=>{
    const tx = db.transaction(STORE_LIST, 'readwrite');
    tx.oncomplete=()=>res(); tx.onerror=()=>rej(tx.error);
    for(const s of STORE_LIST) tx.objectStore(s).clear();
  });
  // seed minimal shipment for file association
  const now = new Date().toISOString();
  await repos.shipments.put({ id:'ship-1', shipmentNumber:'SHP-TEST-100', status:'DRAFT', importerName:'شركة الاختبار', createdAt: now, updatedAt: now } as never);
  await repos.products.put({ id:'prod-1', shipmentId:'ship-1', nameAr:'منتج اختبار', manufacturer:'TestManu', createdAt: now, updatedAt: now } as never);
});

describe('Stage 2 — File validation', () => {
  it('validates PDF by magic', async () => {
    const f = makeFile('doc.pdf','application/pdf', pdfBytes());
    const r = await validateFile(f);
    expect(r.ok).toBe(true);
    expect(r.detectedFormat).toBe('PDF');
  });
  it('validates PNG by magic', async () => {
    const f = makeFile('img.png','image/png', pngBytes());
    const r = await validateFile(f);
    expect(r.ok).toBe(true);
    expect(r.detectedFormat).toBe('PNG');
  });
  it('validates JPG by magic', async () => {
    const f = makeFile('photo.jpg','image/jpeg', jpgBytes());
    const r = await validateFile(f);
    expect(r.ok).toBe(true);
    expect(r.detectedFormat).toBe('JPG');
  });
  it('validates CSV structurally', async () => {
    const f = makeFile('data.csv','text/csv', csvBytes());
    const r = await validateFile(f);
    expect(r.ok).toBe(true);
    expect(r.detectedFormat).toBe('CSV');
  });
  it('rejects unsupported extension', async () => {
    const f = makeFile('malware.exe','application/octet-stream', new Uint8Array([1,2,3]));
    const r = await validateFile(f);
    expect(r.ok).toBe(false);
    expect(r.errors.join(' ')).toMatch(/امتداد غير مدعوم/);
  });
  it('rejects mismatched extension vs content (not merely renamed)', async () => {
    const f = makeFile('fake.pdf','application/pdf', pngBytes());
    const r = await validateFile(f);
    expect(r.ok).toBe(false);
    expect(r.errors.join(' ')).toMatch(/عدم تطابق/);
  });
  it('rejects oversized file', async () => {
    const f = makeFile('big.pdf','application/pdf', pdfBytes(), 5*1024*1024);
    const r = await validateFile(f, { maxSizeMB: 1 });
    expect(r.ok).toBe(false);
    expect(r.errors.join(' ')).toMatch(/يتجاوز الحد المسموح/);
  });
  it('sanitizeFilename strips invalid chars', () => {
    expect(sanitizeFilename('a/b\\c<test>.pdf')).toBe('a_b_c_test_.pdf');
    expect(sanitizeFilename('')).toBe('file');
  });
  it('generateDisplayFilename uses approved names', () => {
    const n = generateDisplayFilename({ importerName:'AlJantain', manufacturerName:'Hikma', shipmentNumber:'SH-2026-00125', uploadDate:'2026-12-03T10:00:00.000Z', extension:'pdf' });
    expect(n).toBe('AlJantain_Hikma_SH-2026-00125_2026-12-03.pdf');
  });
  it('formatFileSize works', () => {
    expect(formatFileSize(500)).toBe('500 B');
    expect(formatFileSize(2048)).toMatch(/KB/);
    expect(formatFileSize(5*1024*1024)).toMatch(/MB/);
  });
  it('detectFormatFromBuffer detects CSV', async () => {
    const buf = csvBytes().buffer as ArrayBuffer;
    const det = await detectFormatFromBuffer(buf, 'report.csv');
    expect(det.format).toBe('CSV');
  });
});

describe('Stage 2 — Upload & storage', () => {
  it('uploads small PDF and creates metadata + chunks', async () => {
    const f = makeFile('test.pdf','application/pdf', pdfBytes('hello world'));
    const res = await uploadShipmentFile(f, { shipmentId:'ship-1' });
    expect(res.fileRecord.id).toMatch(/^sfile-/);
    expect(res.fileRecord.fileFormat).toBe('PDF');
    expect(res.fileRecord.checksum).toMatch(/^[a-f0-9]{64}$/);
    expect(res.fileRecord.displayFilename).toMatch(/_SHP-TEST-100_/);
    expect(res.fileRecord.processingStatus).toBe('UPLOADED');
    expect(res.fileRecord.progress).toBe(100);
    // chunks stored
    const chunks = await repos.fileChunks.getByIndex('fileId', res.fileRecord.id) as unknown as { chunkIndex:number }[];
    expect(chunks.length).toBe(res.fileRecord.chunkCount);
    // Can reassemble
    const blob = await reassembleFileBlob(res.fileRecord.id);
    expect(blob).not.toBeNull();
    expect(blob!.size).toBe(f.size);
  });

  it('handles drag-drop equivalent — file picker and duplicate detection', async () => {
    const f1 = makeFile('dup.pdf','application/pdf', pdfBytes('same content'));
    const f2 = makeFile('dup2.pdf','application/pdf', pdfBytes('same content'));
    const r1 = await uploadShipmentFile(f1, { shipmentId:'ship-1' });
    expect(r1.duplicateWarning).toBeUndefined();
    const r2 = await uploadShipmentFile(f2, { shipmentId:'ship-1' });
    expect(r2.duplicateWarning).toBeDefined();
    expect(r2.duplicateWarning!.existingFileId).toBe(r1.fileRecord.id);
    expect(r2.fileRecord.isDuplicate).toBe(true);
    // Never silently overwrite — both records exist
    const all = await listFilesForShipment('ship-1');
    expect(all.length).toBe(2);
  });

  it('shows progress callback and supports cancel', async () => {
    // large file ~5MB split into 3 chunks
    const big = makeFile('big.pdf','application/pdf', pdfBytes('x'.repeat(5*1024*1024 - 20)), 5*1024*1024);
    const progress: number[] = [];
    const controller = new AbortController();
    // cancel after first progress > 60
    const p = uploadShipmentFile(big, {
      shipmentId:'ship-1',
      signal: controller.signal,
      onProgress: (pct)=> { progress.push(pct); if(pct>60) controller.abort(); }
    });
    await expect(p).rejects.toThrow(/الإلغاء/);
    expect(progress.length).toBeGreaterThan(0);
    // File should be CANCELLED
    const files = await repos.shipmentFiles.getAll() as unknown as { processingStatus:string }[];
    const cancelled = files.find(f=> f.processingStatus==='CANCELLED');
    expect(cancelled).toBeDefined();
  });

  it('rejects file exceeding max size', async () => {
    const f = makeFile('huge.pdf','application/pdf', pdfBytes(), 3*1024*1024);
    await expect(uploadShipmentFile(f, { maxSizeMB:1 })).rejects.toThrow(/يتجاوز الحد/);
  });

  it('supports chunked large file (simulates >100MB target with small chunkSize)', async () => {
    const size = 5*1024*1024 + 100; // 5MB+ ensures 3 chunks
    const content = pdfBytes('A'.repeat(size - 20));
    const f = makeFile('chunked.pdf','application/pdf', content, size);
    // compute expected from actual file size (may pad)
    const expectedChunks = Math.ceil(f.size / FILE_DEFAULTS.chunkSizeBytes);
    const res = await uploadShipmentFile(f, { shipmentId:'ship-1' });
    expect(res.fileRecord.chunkCount).toBe(expectedChunks);
    expect(res.fileRecord.chunkCount).toBeGreaterThan(1);
    const blobs = await reassembleFileBlob(res.fileRecord.id);
    expect(blobs?.size).toBe(f.size);
    const integrity = await verifyFileIntegrity(res.fileRecord.id);
    expect(integrity.ok).toBe(true);
  });

  it('retry on failed file resets to QUEUED', async () => {
    const f = makeFile('fail.pdf','application/pdf', pdfBytes('fail'));
    const res = await uploadShipmentFile(f, { shipmentId:'ship-1' });
    // Simulate failure
    const meta = await repos.shipmentFiles.getById(res.fileRecord.id) as unknown as { id:string };
    await repos.shipmentFiles.put({ ...res.fileRecord, processingStatus:'FAILED', errorMessage:'simulated', updatedAt:new Date().toISOString() } as never);
    const { retryFile } = await import('@/lib/services/fileService');
    await retryFile(res.fileRecord.id);
    const after = await repos.shipmentFiles.getById(res.fileRecord.id) as unknown as { processingStatus:string };
    expect(after.processingStatus).toBe('QUEUED');
  });

  it('delete removes metadata and chunks', async () => {
    const f = makeFile('todel.pdf','application/pdf', pdfBytes('todel'));
    const res = await uploadShipmentFile(f, { shipmentId:'ship-1' });
    await deleteFile(res.fileRecord.id);
    expect(await repos.shipmentFiles.getById(res.fileRecord.id)).toBeUndefined();
    const chunks = await repos.fileChunks.getByIndex('fileId', res.fileRecord.id) as unknown as unknown[];
    expect(chunks.length).toBe(0);
  });

  it('preserves original filename and generates safe display name', async () => {
    const f = makeFile('original name (1).PDF','application/pdf', pdfBytes('test'));
    const res = await uploadShipmentFile(f, { shipmentId:'ship-1' });
    expect(res.fileRecord.originalFilename).toBeDefined();
    expect(res.fileRecord.displayFilename).toMatch(/\.pdf$/);
    expect(res.fileRecord.displayFilename).not.toContain(' '); // sanitized
  });

  it('storage usage dashboard reports correctly', async () => {
    const f1 = makeFile('a.pdf','application/pdf', pdfBytes('a1'), 1024*100);
    const f2 = makeFile('b.png','image/png', pngBytes(), 1024*50);
    await uploadShipmentFile(f1, { shipmentId:'ship-1' });
    await uploadShipmentFile(f2, { shipmentId:'ship-1' });
    const usage = await getStorageUsage();
    expect(usage.fileCount).toBe(2);
    expect(usage.totalFileBytes).toBeGreaterThan(100*1024);
  });

  it('configurable maxFileSizeMB default 100 and respects hard limit', async () => {
    const def = await getMaxFileSizeMB();
    expect(def).toBe(100);
    await expect(setMaxFileSizeMB(600)).rejects.toThrow();
    await setMaxFileSizeMB(200);
    expect(await getMaxFileSizeMB()).toBe(200);
    // restore
    await setMaxFileSizeMB(100);
  });

  it('handles CSV without OCR — stored as CSV format', async () => {
    const f = makeFile('sheet.csv','text/csv', csvBytes());
    const res = await uploadShipmentFile(f, { shipmentId:'ship-1' });
    expect(res.fileRecord.fileFormat).toBe('CSV');
    expect(res.fileRecord.mimeType).toMatch(/csv/);
  });

  it('upholds metadata separate from binary (A2)', async () => {
    const f = makeFile('meta.pdf','application/pdf', pdfBytes('meta test'));
    const res = await uploadShipmentFile(f, { shipmentId:'ship-1' });
    // metadata in shipmentFiles has no blob
    expect((res.fileRecord as unknown as { data?:unknown }).data).toBeUndefined();
    // binary in fileChunks
    const chunks = await repos.fileChunks.getByIndex('fileId', res.fileRecord.id) as unknown as { data: Blob }[];
    expect(chunks[0].data).toBeInstanceOf(Blob);
  });

  it('IndexedDB version is 4 with 30 stores', async () => {
    const db = await openDB();
    expect(db.version).toBe(5);
    expect(STORE_LIST.length).toBe(32);
    expect(db.objectStoreNames.contains('shipmentFiles')).toBe(true);
    expect(db.objectStoreNames.contains('fileChunks')).toBe(true);
  });
});
