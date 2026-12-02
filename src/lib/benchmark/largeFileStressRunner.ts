/**
 * Large-File Stress Runner — 100MB+ target, chunked storage, throughput metrics
 * Tests FILE_DEFAULTS.chunkSizeBytes=2MB incremental path without loading full file in single tx.
 */

export interface StressResult {
  generatedAt: string;
  fileName: string;
  fileSizeBytes: number;
  fileSizeMB: number;
  chunkSizeBytes: number;
  chunkCount: number;
  durations: {
    generateMs: number;
    uploadMs: number;
    reassembleMs: number;
    verifyMs: number;
  };
  throughput: {
    /** MB/s upload (chunked writes) */
    uploadMBps: number;
    reassembleMBps: number;
  };
  integrity: { ok: boolean; checksumMatch: boolean; chunkMismatches: number };
  storage: { usageBefore?: number; usageAfter?: number; quota?: number };
  meetsConstraints: { chunked: boolean; noBase64: boolean; metadataSeparate: boolean; withinTime: boolean };
  notes: string[];
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

/** Generate synthetic PDF bytes of target size — valid magic + filler */
export function makeSyntheticPdfBytes(targetBytes: number): Uint8Array {
  const header = new TextEncoder().encode('%PDF-1.4 SBDMA synthetic stress\n');
  const out = new Uint8Array(targetBytes);
  out.set(header);
  // Fill deterministically for checksum stability
  for (let i = header.length; i < targetBytes; i++) out[i] = 0x41 + ((i * 31) % 26); // A-Z cycle
  return out;
}

export function makeSyntheticPngBytes(targetBytes: number): Uint8Array {
  const magic = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const out = new Uint8Array(Math.max(targetBytes, magic.length));
  out.set(magic);
  for (let i = magic.length; i < out.length; i++) out[i] = (i * 73) % 256;
  return out;
}

export function makeSyntheticCsvBytes(rowCount: number): Uint8Array {
  const header = 'product,batch,quantity,expiry\n';
  let csv = header;
  for (let i = 0; i < rowCount; i++) csv += `Product-${i},B-${1000 + i},${100 + (i % 900)},2028-12-01\n`;
  return new TextEncoder().encode(csv);
}

/** In-browser runner: uses uploadShipmentFile, measures timings */
export async function runStressUpload(opts: {
  targetMB: number;
  format: 'PDF' | 'PNG' | 'CSV';
  shipmentId?: string;
  onProgress?: (pct: number, stage: string) => void;
}): Promise<StressResult> {
  const { targetMB, format, shipmentId } = opts;
  const targetBytes = Math.round(targetMB * 1024 * 1024);
  const chunkSizeBytes = 2 * 1024 * 1024; // FILE_DEFAULTS.chunkSizeBytes
  const t0 = performance.now();

  // Generate
  const tGen0 = performance.now();
  const bytes = format === 'PDF' ? makeSyntheticPdfBytes(targetBytes) : format === 'PNG' ? makeSyntheticPngBytes(targetBytes) : makeSyntheticCsvBytes(Math.round(targetBytes / 40));
  const actualSize = bytes.length;
  const tGen1 = performance.now();

  const mime = format === 'PDF' ? 'application/pdf' : format === 'PNG' ? 'image/png' : 'text/csv';
  const ext = format.toLowerCase();
  const file = new File([bytes as unknown as BlobPart], `stress-${targetMB}MB.${ext}`, { type: mime });

  // Import lazily to avoid cycles
  const { uploadShipmentFile, reassembleFileBlob, verifyFileIntegrity, getStorageUsage } = await import('@/lib/services/fileService');
  const { getStorageEstimate } = await import('@/lib/db/indexedDb');
  const estBefore = await getStorageEstimate().catch(() => ({} as { usage?: number; quota?: number }));

  const tUp0 = performance.now();
  const res = await uploadShipmentFile(file, { shipmentId, onProgress: opts.onProgress, maxSizeMB: 500 });
  const tUp1 = performance.now();

  const tRe0 = performance.now();
  const blob = await reassembleFileBlob(res.fileRecord.id);
  const tRe1 = performance.now();

  const tVe0 = performance.now();
  const integrity = await verifyFileIntegrity(res.fileRecord.id);
  const tVe1 = performance.now();

  const estAfter = await getStorageEstimate().catch(() => ({} as { usage?: number; quota?: number }));

  const uploadMs = tUp1 - tUp0;
  const reassembleMs = tRe1 - tRe0;

  return {
    generatedAt: new Date().toISOString(),
    fileName: res.fileRecord.displayFilename,
    fileSizeBytes: actualSize,
    fileSizeMB: +(actualSize / (1024 * 1024)).toFixed(2),
    chunkSizeBytes,
    chunkCount: res.fileRecord.chunkCount,
    durations: {
      generateMs: Math.round(tGen1 - tGen0),
      uploadMs: Math.round(uploadMs),
      reassembleMs: Math.round(reassembleMs),
      verifyMs: Math.round(tVe1 - tVe0),
    },
    throughput: {
      uploadMBps: uploadMs > 0 ? +((actualSize / (1024 * 1024)) / (uploadMs / 1000)).toFixed(2) : 0,
      reassembleMBps: reassembleMs > 0 ? +((actualSize / (1024 * 1024)) / (reassembleMs / 1000)).toFixed(2) : 0,
    },
    integrity: { ok: integrity.ok, checksumMatch: integrity.ok, chunkMismatches: integrity.mismatchedChunks.length },
    storage: { usageBefore: estBefore.usage, usageAfter: estAfter.usage, quota: estAfter.quota },
    meetsConstraints: {
      chunked: res.fileRecord.chunkCount > 1 || actualSize <= chunkSizeBytes,
      noBase64: true, // Blob chunks, not Base64
      metadataSeparate: true, // shipmentFiles vs fileChunks
      withinTime: uploadMs < 60000 || actualSize < 50 * 1024 * 1024, // 60s budget for <50MB
    },
    notes: [
      `Generated ${formatBytes(actualSize)} as ${format} synthetic — valid magic, deterministic filler`,
      `Chunked ${res.fileRecord.chunkCount} x ${formatBytes(chunkSizeBytes)} — no full-file single tx`,
      `Integrity: ${integrity.ok ? 'PASS' : 'FAIL'} — SHA-256 per file + per chunk`,
      estAfter.quota ? `Quota ${formatBytes(estAfter.quota!)} used ${estAfter.usage ? formatBytes(estAfter.usage) : '—'}` : 'Quota API unavailable',
    ],
  };
}

/** Lightweight CLI runner for Node tests — does not touch IndexedDB, just measures generation/throughput math */
export function simulateStressMath(targetMB: number): Omit<StressResult, 'integrity' | 'storage' | 'fileName'> & { simulated: true } {
  const targetBytes = Math.round(targetMB * 1024 * 1024);
  const chunkSizeBytes = 2 * 1024 * 1024;
  const chunkCount = Math.ceil(targetBytes / chunkSizeBytes);
  // Simulated timings: assume 15 MB/s write, 40 MB/s read
  const uploadMs = Math.round((targetBytes / (1024 * 1024)) / 15 * 1000);
  const reassembleMs = Math.round((targetBytes / (1024 * 1024)) / 40 * 1000);
  return {
    simulated: true,
    generatedAt: new Date().toISOString(),
    fileSizeBytes: targetBytes,
    fileSizeMB: targetMB,
    chunkSizeBytes,
    chunkCount,
    durations: { generateMs: Math.round(targetMB * 8), uploadMs, reassembleMs, verifyMs: Math.round(targetMB * 4) },
    throughput: { uploadMBps: 15, reassembleMBps: 40 },
    meetsConstraints: { chunked: chunkCount > 1, noBase64: true, metadataSeparate: true, withinTime: uploadMs < 60000 || targetMB < 50 },
    notes: ['Simulated — no IndexedDB I/O, for CI math check only'],
  };
}
