/**
 * Backup / Restore — JSON + SHA-256 checksum + preview validation
 * Local-only warning is shown in UI; this file only handles data.
 */
import { STORE_LIST, DB_NAME, DB_VERSION } from './constants';
import { withTransaction } from './indexedDb';

export interface BackupFile {
  meta: {
    app: 'sbdma-ports-clearance';
    dbName: typeof DB_NAME;
    dbVersion: number;
    exportedAt: string;
    recordCounts: Record<string, number>;
  };
  data: Record<string, unknown[]>;
  checksum: string; // hex sha256 of canonical JSON of {meta,data}
}

function canonicalStringify(obj: unknown): string {
  return JSON.stringify(obj, (_k, v) => {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      const sorted: Record<string, unknown> = {};
      for (const k of Object.keys(v as Record<string, unknown>).sort()) sorted[k] = (v as Record<string, unknown>)[k];
      return sorted;
    }
    return v;
  });
}

export async function sha256Hex(input: string): Promise<string> {
  const enc = new TextEncoder().encode(input);
  const buf = await crypto.subtle.digest('SHA-256', enc);
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function computeChecksum(meta: BackupFile['meta'], data: BackupFile['data']): Promise<string> {
  const payload = canonicalStringify({ meta, data });
  return sha256Hex(payload);
}

export async function exportBackup(): Promise<BackupFile> {
  const data: Record<string, unknown[]> = {};
  const recordCounts: Record<string, number> = {};

  await withTransaction(STORE_LIST, 'readonly', async (tx) => {
    for (const store of STORE_LIST) {
      const vals: unknown[] = await new Promise((res, rej) => {
        const req = tx.objectStore(store).getAll();
        req.onsuccess = () => res(req.result);
        req.onerror = () => rej(req.error);
      });
      data[store] = vals;
      recordCounts[store] = vals.length;
    }
  });

  const meta: BackupFile['meta'] = {
    app: 'sbdma-ports-clearance',
    dbName: DB_NAME,
    dbVersion: DB_VERSION,
    exportedAt: new Date().toISOString(),
    recordCounts,
  };
  const checksum = await computeChecksum(meta, data);
  return { meta, data, checksum };
}

export interface ValidateResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
  preview: Record<string, number>;
}

export async function validateBackup(file: unknown): Promise<ValidateResult> {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (!file || typeof file !== 'object') return { ok: false, errors: ['الملف غير صالح: ليس JSON'], warnings, preview: {} };
  const bf = file as Partial<BackupFile>;
  if (!bf.meta || !bf.data || !bf.checksum) {
    errors.push('البنية غير مكتملة: meta/data/checksum مفقودة');
  }
  if (bf.meta?.app !== 'sbdma-ports-clearance') errors.push('نوع التطبيق غير متطابق');
  if (bf.meta?.dbName !== DB_NAME) warnings.push(`اسم قاعدة البيانات مختلف: ${bf.meta?.dbName}`);
  if (typeof bf.meta?.dbVersion === 'number' && bf.meta.dbVersion > DB_VERSION) {
    errors.push(`إصدار النسخة (${bf.meta.dbVersion}) أحدث من التطبيق (${DB_VERSION}) — حدّث التطبيق أولاً`);
  }
  if (bf.data && typeof bf.data !== 'object') errors.push('حقل data غير صالح');

  // Size guard — reject absurdly large payloads (e.g. >50MB stringified)
  try {
    const size = JSON.stringify(bf).length;
    if (size > 50 * 1024 * 1024) errors.push('حجم النسخة كبير جداً (>50MB) — مرفوض لأسباب أمنية');
    if (size > 5 * 1024 * 1024) warnings.push('حجم النسخة كبير — قد يستغرق الاستيراد وقتاً');
  } catch {}

  // Checksum
  if (bf.meta && bf.data && bf.checksum) {
    const expected = await computeChecksum(bf.meta as BackupFile['meta'], bf.data as BackupFile['data']);
    if (expected !== bf.checksum) errors.push('فشل التحقق من السلامة (checksum) — الملف قد يكون تالفاً أو معدلاً');
  }

  // Reject path traversal-like keys
  if (bf.data) {
    for (const k of Object.keys(bf.data)) {
      if (k.includes('..') || k.includes('/') || k.includes('\\')) errors.push(`اسم مخزن غير آمن: ${k}`);
      if (!STORE_LIST.includes(k as typeof STORE_LIST[number]) && !['appSettings', 'localRoles'].includes(k)) {
        warnings.push(`مخزن غير معروف: ${k} — سيتم تجاهله`);
      }
    }
  }

  const preview: Record<string, number> = {};
  if (bf.data) {
    for (const [k, v] of Object.entries(bf.data as Record<string, unknown>)) {
      preview[k] = Array.isArray(v) ? v.length : 0;
    }
  }

  return { ok: errors.length === 0, errors, warnings, preview };
}

export async function importBackup(file: BackupFile, opts: { overwrite: boolean }): Promise<{ imported: number }> {
  const v = await validateBackup(file);
  if (!v.ok) throw new Error(v.errors.join(' | '));

  let imported = 0;
  await withTransaction(STORE_LIST, 'readwrite', async (tx) => {
    for (const [store, records] of Object.entries(file.data)) {
      if (!STORE_LIST.includes(store as typeof STORE_LIST[number])) continue;
      const os = tx.objectStore(store);
      if (opts.overwrite) {
        await new Promise<void>((res, rej) => {
          const r = os.clear();
          r.onsuccess = () => res();
          r.onerror = () => rej(r.error);
        });
      }
      for (const rec of records as unknown[]) {
        // Basic id/key check
        const r = rec as Record<string, unknown>;
        if (!r.id && !r.key) throw new Error(`سجل بلا مفتاح في ${store}`);
        await new Promise<void>((res, rej) => {
          const req = os.put(rec);
          req.onsuccess = () => res();
          req.onerror = () => rej(req.error);
        });
        imported++;
      }
    }
  });
  return { imported };
}
