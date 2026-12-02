/**
 * File Service — Stage 2 Upload & Storage
 * Handles validation, checksum, chunked IndexedDB storage, duplicate detection, progress/cancel, safe naming.
 */
import { repos } from '@/lib/db/repositories';
import { withTransaction, reqToPromise, getStorageEstimate } from '@/lib/db/indexedDb';
import { STORES, FILE_DEFAULTS } from '@/lib/db/constants';
import { validateFile, generateDisplayFilename, sanitizeFilename, formatFileSize } from '@/lib/utils/fileValidation';
import { sha256HexFromBlob, sha256HexBytes, computeFileChecksum } from '@/lib/utils/hash';
import { newId } from '@/lib/utils/id';
import type { ShipmentFile, FileChunk, ShipmentFileStatus } from '@/lib/db/types';

// ── Config ───────────────────────────────────────

export async function getMaxFileSizeMB(): Promise<number> {
  try {
    const rec = await repos.appSettings.getById('file.maxFileSizeMB') as unknown as { key:string; value:number } | undefined;
    if (rec && typeof rec.value === 'number') return Math.min(Math.max(rec.value, 10), FILE_DEFAULTS.maxFileSizeMBHardLimit);
  } catch {}
  return FILE_DEFAULTS.maxFileSizeMB;
}

export async function setMaxFileSizeMB(mb: number, actorRole='ADMIN'): Promise<void> {
  if (mb < 10 || mb > FILE_DEFAULTS.maxFileSizeMBHardLimit) throw new Error(`الحد يجب أن يكون بين 10 و ${FILE_DEFAULTS.maxFileSizeMBHardLimit} MB`);
  // Require quota check for >200MB
  if (mb > 200) {
    const est = await getStorageEstimate();
    if (est.quota && est.usage !== undefined) {
      const required = (mb + 100) * 1024 * 1024 * 2; // 2x margin
      if (est.quota - est.usage < required) throw new Error(`مساحة التخزين غير كافية لرفع حد إلى ${mb} MB — المتاح ~${formatFileSize(est.quota - est.usage)}، المطلوب ~${formatFileSize(required)}`);
    }
  }
  const now = new Date().toISOString();
  await repos.appSettings.put({ key: 'file.maxFileSizeMB', value: mb, updatedAt: now } as unknown as never);
  // Audit
  try { await repos.auditEvents.put({ id: newId('aud-'), entityType:'AppSettings', entityId:'file.maxFileSizeMB', action:'UPDATE:maxFileSizeMB', actorRole, occurredAt: now, before:{ mb: await getMaxFileSizeMB().catch(()=>FILE_DEFAULTS.maxFileSizeMB) }, after:{ mb }, isLocalOnly:true, createdAt: now, updatedAt: now } as never); } catch {}
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage?.persist) {
      const granted = await navigator.storage.persist();
      return granted;
    }
  } catch {}
  return false;
}

// ── Upload ───────────────────────────────────────

export interface UploadOptions {
  shipmentId?: string;
  actorRole?: string;
  actorLabel?: string;
  onProgress?: (pct: number, stage: string) => void;
  signal?: AbortSignal;
  maxSizeMB?: number;
}

export interface UploadResult {
  fileRecord: ShipmentFile;
  duplicateWarning?: { existingFileId: string; message: string };
}

/**
 * Core upload: validate → checksum → duplicate check → chunked save → metadata commit
 * Never loads entire large file into single transaction; stores chunks incrementally.
 */
export async function uploadShipmentFile(file: File, opts: UploadOptions = {}): Promise<UploadResult> {
  const maxMB = opts.maxSizeMB ?? await getMaxFileSizeMB();
  const actorRole = opts.actorRole || 'CONTROL_DUTY_OFFICER';
  const onProgress = opts.onProgress || (()=>{});
  const signal = opts.signal;

  const checkAbort = () => { if (signal?.aborted) throw new DOMException('تم الإلغاء', 'AbortError'); };

  // 1. Validate
  onProgress(5, 'فحص الملف');
  checkAbort();
  const validation = await validateFile(file, { maxSizeMB: maxMB });
  if (!validation.ok) throw new Error(validation.errors.join(' ؛ '));
  // Warnings are surfaced via result metadata, not thrown

  // Resolve shipment info for safe naming (if shipmentId provided)
  let shipmentNumber: string | undefined;
  let importerName: string | undefined;
  let manufacturerName: string | undefined;
  if (opts.shipmentId) {
    try {
      const ship = await repos.shipments.getById(opts.shipmentId);
      if (ship) {
        shipmentNumber = (ship as unknown as { shipmentNumber:string }).shipmentNumber;
        importerName = (ship as unknown as { importerName?:string }).importerName;
      }
    } catch {}
    // Try to get first product manufacturer for naming
    try {
      const prods = await repos.products.getByIndex('shipmentId', opts.shipmentId);
      if (prods.length) manufacturerName = (prods[0] as unknown as { manufacturer?:string }).manufacturer;
    } catch {}
  }

  // 2. Check storage quota pre-flight
  onProgress(10, 'فحص المساحة');
  checkAbort();
  const estimate = await getStorageEstimate();
  if (estimate.quota && estimate.usage !== undefined) {
    const avail = estimate.quota - estimate.usage;
    if (avail < file.size * 1.5) {
      throw new Error(`مساحة التخزين غير كافية — المطلوب ~${formatFileSize(file.size * 1.5)}، المتاح ~${formatFileSize(avail)}`);
    }
  }
  // Request persistence best-effort
  await requestPersistentStorage().catch(()=>{});

  // 3. Compute checksum (with progress)
  onProgress(15, 'حساب البصمة');
  checkAbort();
  const checksum = await computeFileChecksum(file, (pct)=> onProgress(15 + Math.round(pct*0.3), 'حساب البصمة'));
  checkAbort();

  // 4. Duplicate detection
  onProgress(45, 'كشف التكرار');
  const existingByChecksum = await repos.shipmentFiles.getByIndex('checksum', checksum) as unknown as ShipmentFile[];
  let duplicateWarning: UploadResult['duplicateWarning'] | undefined;
  if (existingByChecksum.length > 0) {
    // Check same shipment vs other shipment
    const sameShipment = existingByChecksum.find(f => f.shipmentId === opts.shipmentId);
    const dupFile = sameShipment || existingByChecksum[0];
    duplicateWarning = {
      existingFileId: dupFile.id,
      message: sameShipment
        ? `تحذير: نفس الملف موجود مسبقاً لهذه الشحنة (${dupFile.displayFilename}) — لن يتم الكتابة فوقه`
        : `تنبيه: نفس الملف موجود لشحنة أخرى ${dupFile.shipmentNumber || dupFile.shipmentId} — تحقق من التكرار`,
    };
    // Do not silently overwrite — proceed but mark as duplicate
  }

  // 5. Generate safe display filename
  const ext = file.name.split('.').pop()?.toLowerCase() || validation.detectedFormat?.toLowerCase() || 'bin';
  const uploadDateIso = new Date().toISOString();
  const shortId = newId('f-').slice(0, 6);
  const displayFilename = generateDisplayFilename({
    importerName,
    manufacturerName,
    shipmentNumber,
    uploadDate: uploadDateIso,
    extension: ext,
    shortId,
  });

  // 6. Prepare metadata record (QUEUED → PROCESSING)
  const fileId = newId('sfile-');
  const now = new Date().toISOString();
  const chunkSize = FILE_DEFAULTS.chunkSizeBytes;
  const totalChunks = Math.ceil(file.size / chunkSize);
  const bundleId = opts.shipmentId ? `bundle-${opts.shipmentId}` : `bundle-${fileId}`;

  const fileRecord: ShipmentFile = {
    id: fileId,
    shipmentId: opts.shipmentId || null,
    shipmentNumber,
    originalFilename: sanitizeFilename(file.name, 200),
    displayFilename,
    fileExtension: ext,
    mimeType: validation.detectedMime || file.type || 'application/octet-stream',
    fileFormat: (validation.detectedFormat as ShipmentFile['fileFormat']) || (ext === 'pdf' ? 'PDF' : ext === 'csv' ? 'CSV' : ext === 'png' ? 'PNG' : 'JPG'),
    fileSize: file.size,
    checksum,
    chunkCount: totalChunks,
    chunkSize,
    uploadDate: now,
    uploadTime: now,
    uploadedByRole: actorRole,
    uploadedByLabel: opts.actorLabel,
    processingStatus: 'QUEUED' as ShipmentFileStatus,
    ocrEngine: undefined,
    progress: 50,
    isDuplicate: !!duplicateWarning,
    duplicateOfFileId: duplicateWarning?.existingFileId,
    bundleId,
    bundleOrder: 0,
    createdAt: now,
    updatedAt: now,
  };

  // 7. Atomic init: insert metadata + first processing event
  await withTransaction([STORES.shipmentFiles, STORES.fileProcessingEvents, STORES.auditEvents], 'readwrite', async (tx) => {
    checkAbort();
    await reqToPromise(tx.objectStore(STORES.shipmentFiles).put(fileRecord));
    await reqToPromise(tx.objectStore(STORES.fileProcessingEvents).put({
      id: newId('fev-'),
      fileId,
      shipmentId: opts.shipmentId,
      eventType: 'UPLOADED',
      actorRole,
      details: { originalFilename: file.name, fileSize: file.size, checksum, mimeType: fileRecord.mimeType },
      occurredAt: now,
      createdAt: now,
      updatedAt: now,
    }));
    if (duplicateWarning) {
      await reqToPromise(tx.objectStore(STORES.fileProcessingEvents).put({
        id: newId('fev-'),
        fileId,
        shipmentId: opts.shipmentId,
        eventType: 'DUPLICATE_DETECTED',
        actorRole,
        details: { duplicateOfFileId: duplicateWarning.existingFileId, checksum },
        occurredAt: now,
        createdAt: now,
        updatedAt: now,
      }));
    }
  });

  // 8. Chunked storage — incremental, with progress & abort & resume capability
  // Store each chunk as separate transaction to avoid huge tx and allow cancel
  const CHUNK_STORE_PROGRESS_START = 50;
  const CHUNK_STORE_PROGRESS_END = 95;

  // For restart recovery, we track lastStoredChunkIndex in metadata; on retry we resume from there+1
  // Here we do fresh upload (no resume yet) — Stage 3 will add resume UI
  try {
    for (let idx = 0; idx < totalChunks; idx++) {
      checkAbort();
      const start = idx * chunkSize;
      const end = Math.min(start + chunkSize, file.size);
      const blob = file.slice(start, end);
      const chunkChecksum = await sha256HexFromBlob(blob);
      const chunkId = `${fileId}-chunk-${idx}`;

      // Store chunk transactionally
      await withTransaction([STORES.fileChunks], 'readwrite', async (tx) => {
        checkAbort();
        const chunk: FileChunk = {
          id: chunkId,
          fileId,
          chunkIndex: idx,
          totalChunks,
          byteLength: blob.size,
          data: blob,
          chunkChecksum,
          createdAt: now,
          updatedAt: now,
        };
        await reqToPromise(tx.objectStore(STORES.fileChunks).put(chunk));
      });

      // Update progress on metadata (best-effort, throttled)
      if (idx % 5 === 0 || idx === totalChunks - 1) {
        const pct = CHUNK_STORE_PROGRESS_START + Math.round(((idx + 1) / totalChunks) * (CHUNK_STORE_PROGRESS_END - CHUNK_STORE_PROGRESS_START));
        await repos.shipmentFiles.put({ ...fileRecord, processingStatus: 'PROCESSING', progress: pct, lastStoredChunkIndex: idx, updatedAt: new Date().toISOString() } as ShipmentFile);
        onProgress(pct, 'تخزين');
      }
      // Yield to event loop to keep UI responsive
      await new Promise(r => setTimeout(r, 2));
    }
  } catch (e) {
    const isAbort = (e as DOMException)?.name === 'AbortError';
    const now2 = new Date().toISOString();
    if (isAbort) {
      await repos.shipmentFiles.put({ ...fileRecord, processingStatus: 'CANCELLED', progress: fileRecord.progress, errorMessage: 'تم إلغاء الرفع من المستخدم', updatedAt: now2 } as ShipmentFile);
      await withTransaction([STORES.fileProcessingEvents], 'readwrite', async (tx)=>{
        await reqToPromise(tx.objectStore(STORES.fileProcessingEvents).put({ id: newId('fev-'), fileId, shipmentId: opts.shipmentId, eventType:'CANCELLED', actorRole, occurredAt: now2, createdAt: now2, updatedAt: now2 }));
      });
      throw new Error('تم الإلغاء');
    } else {
      const msg = (e as Error).message || 'فشل تخزين الملف';
      const isQuota = msg.includes('QuotaExceeded') || (e as DOMException)?.name === 'QuotaExceededError';
      await repos.shipmentFiles.put({ ...fileRecord, processingStatus: 'FAILED', errorMessage: isQuota ? 'مساحة التخزين ممتلئة — حرر مساحة أو قلّل حجم الملف' : msg, updatedAt: now2 } as ShipmentFile);
      await withTransaction([STORES.fileProcessingEvents], 'readwrite', async (tx)=>{
        await reqToPromise(tx.objectStore(STORES.fileProcessingEvents).put({ id: newId('fev-'), fileId, shipmentId: opts.shipmentId, eventType:'FAILED', actorRole, details:{ error: msg }, occurredAt: now2, createdAt: now2, updatedAt: now2 }));
      });
      throw e;
    }
  }

  // 9. Finalize — mark as UPLOADED (ready for OCR queue)
  const finalAt = new Date().toISOString();
  const finalRecord: ShipmentFile = { ...fileRecord, processingStatus: 'UPLOADED', progress: 100, lastStoredChunkIndex: totalChunks - 1, updatedAt: finalAt };
  await withTransaction([STORES.shipmentFiles, STORES.fileProcessingEvents], 'readwrite', async (tx)=>{
    await reqToPromise(tx.objectStore(STORES.shipmentFiles).put(finalRecord));
    await reqToPromise(tx.objectStore(STORES.fileProcessingEvents).put({ id: newId('fev-'), fileId, shipmentId: opts.shipmentId, eventType:'COMPLETED', actorRole, details:{ checksum, totalChunks }, occurredAt: finalAt, createdAt: finalAt, updatedAt: finalAt }));
  });

  onProgress(100, 'مكتمل');
  return { fileRecord: finalRecord, duplicateWarning };
}

// ── Retrieval ────────────────────────────────────

export async function listFilesForShipment(shipmentId: string): Promise<ShipmentFile[]> {
  const all = await repos.shipmentFiles.getByIndex('shipmentId', shipmentId) as unknown as ShipmentFile[];
  return all.sort((a,b)=> (a.bundleOrder||0) - (b.bundleOrder||0) || a.uploadDate.localeCompare(b.uploadDate));
}

export async function listAllFiles(): Promise<ShipmentFile[]> {
  const all = await repos.shipmentFiles.getAll() as unknown as ShipmentFile[];
  return all.sort((a,b)=> b.uploadDate.localeCompare(a.uploadDate));
}

export async function getFileById(fileId: string): Promise<ShipmentFile | undefined> {
  return repos.shipmentFiles.getById(fileId) as Promise<ShipmentFile | undefined>;
}

export async function getFileChunks(fileId: string): Promise<FileChunk[]> {
  const chunks = await repos.fileChunks.getByIndex('fileId', fileId) as unknown as FileChunk[];
  return chunks.sort((a,b)=> a.chunkIndex - b.chunkIndex);
}

export async function reassembleFileBlob(fileId: string): Promise<Blob | null> {
  const meta = await getFileById(fileId);
  if (!meta) return null;
  const chunks = await getFileChunks(fileId);
  if (chunks.length === 0) return null;
  if (chunks.length === 1) return chunks[0].data;
  // Concatenate chunks in order
  const blobs = chunks.map(c=> c.data);
  return new Blob(blobs, { type: meta.mimeType });
}

export async function deleteFile(fileId: string, actorRole='ADMIN'): Promise<void> {
  const meta = await repos.shipmentFiles.getById(fileId) as unknown as ShipmentFile | undefined;
  if (!meta) throw new Error('الملف غير موجود');
  // Delete chunks + metadata atomically
  await withTransaction([STORES.shipmentFiles, STORES.fileChunks, STORES.fileProcessingEvents, STORES.auditEvents], 'readwrite', async (tx)=>{
    const chunks = await reqToPromise<FileChunk[]>(tx.objectStore(STORES.fileChunks).index('fileId').getAll(fileId) as unknown as IDBRequest<FileChunk[]>);
    for (const ch of chunks) await reqToPromise(tx.objectStore(STORES.fileChunks).delete(ch.id));
    await reqToPromise(tx.objectStore(STORES.shipmentFiles).delete(fileId));
    const now = new Date().toISOString();
    await reqToPromise(tx.objectStore(STORES.fileProcessingEvents).put({ id: newId('fev-'), fileId, shipmentId: meta.shipmentId, eventType:'DELETED', actorRole, occurredAt: now, createdAt: now, updatedAt: now }));
    await reqToPromise(tx.objectStore(STORES.auditEvents).put({ id: newId('aud-'), entityType:'ShipmentFile', entityId: fileId, action:'DELETE', actorRole, occurredAt: now, before: meta, isLocalOnly:true, createdAt: now, updatedAt: now }));
  });
}

export async function retryFile(fileId: string, actorRole='ADMIN'): Promise<void> {
  const meta = await repos.shipmentFiles.getById(fileId) as unknown as ShipmentFile | undefined;
  if (!meta) throw new Error('الملف غير موجود');
  if (meta.processingStatus !== 'FAILED' && meta.processingStatus !== 'CANCELLED') throw new Error('يمكن إعادة المحاولة فقط للملفات الفاشلة أو الملغاة');
  const now = new Date().toISOString();
  await repos.shipmentFiles.put({ ...meta, processingStatus:'QUEUED', errorMessage: undefined, progress: 0, updatedAt: now } as ShipmentFile);
  await repos.fileProcessingEvents.put({ id: newId('fev-'), fileId, shipmentId: meta.shipmentId, eventType:'RETRY', actorRole, occurredAt: now, createdAt: now, updatedAt: now } as never);
}

export async function getStorageUsage(): Promise<{ usage?: number; quota?: number; usageRatio?: number; fileCount: number; totalFileBytes: number }> {
  const est = await getStorageEstimate();
  const files = await repos.shipmentFiles.getAll() as unknown as ShipmentFile[];
  const totalFileBytes = files.reduce((a,f)=> a + (f.fileSize||0), 0);
  return { ...est, fileCount: files.length, totalFileBytes };
}

export async function verifyFileIntegrity(fileId: string): Promise<{ ok:boolean; recomputedChecksum?: string; storedChecksum?: string; mismatchedChunks: number[] }> {
  const meta = await getFileById(fileId);
  if (!meta) throw new Error('الملف غير موجود');
  const blob = await reassembleFileBlob(fileId);
  if (!blob) return { ok:false, mismatchedChunks: [] };
  const recomputed = await sha256HexFromBlob(blob);
  const mismatched: number[] = [];
  const chunks = await getFileChunks(fileId);
  for (const ch of chunks) {
    const h = await sha256HexFromBlob(ch.data);
    if (h !== ch.chunkChecksum) mismatched.push(ch.chunkIndex);
  }
  return { ok: recomputed === meta.checksum && mismatched.length===0, recomputedChecksum: recomputed, storedChecksum: meta.checksum, mismatchedChunks: mismatched };
}
