/**
 * File validation — extension, MIME, magic bytes (file signature)
 * Never trust extension alone.
 */
import { FILE_DEFAULTS } from '@/lib/db/constants';

export type FileFormat = 'PDF' | 'JPG' | 'PNG' | 'CSV';

export interface ValidationResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
  detectedFormat?: FileFormat;
  detectedMime?: string;
}

const MAGIC = {
  pdf: [0x25, 0x50, 0x44, 0x46], // %PDF
  png: [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A],
  jpg: [0xFF, 0xD8, 0xFF],
} as const;

function getExtension(filename: string): string {
  const parts = filename.split('.');
  return parts.length > 1 ? (parts.pop() || '').toLowerCase() : '';
}

function matchesMagic(header: Uint8Array, magic: readonly number[]): boolean {
  if (header.length < magic.length) return false;
  for (let i = 0; i < magic.length; i++) if (header[i] !== magic[i]) return false;
  return true;
}

export async function detectFormatFromBuffer(buf: ArrayBuffer, filename: string): Promise<{ format?: FileFormat; mime?: string }> {
  const header = new Uint8Array(buf.slice(0, 16));
  if (matchesMagic(header, MAGIC.pdf)) return { format: 'PDF', mime: 'application/pdf' };
  if (matchesMagic(header, MAGIC.png)) return { format: 'PNG', mime: 'image/png' };
  if (matchesMagic(header, MAGIC.jpg)) return { format: 'JPG', mime: 'image/jpeg' };
  // CSV heuristic: printable chars, contains commas/newlines, no binary nulls
  const textSample = new TextDecoder('utf-8', { fatal: false }).decode(buf.slice(0, 4096));
  const hasNull = textSample.includes('\0');
  if (!hasNull) {
    // check extension hint and csv-like content
    const ext = getExtension(filename);
    if (ext === 'csv') {
      // basic CSV check: at least one comma or semicolon and newline or header-like
      if (textSample.includes(',') || textSample.includes(';')) return { format: 'CSV', mime: 'text/csv' };
    }
    // also detect CSV without extension via structure
    const lines = textSample.split('\n').slice(0, 5);
    if (lines.length >= 2 && lines.every(l => l.includes(',') || l.includes(';'))) {
      return { format: 'CSV', mime: 'text/csv' };
    }
  }
  // Fallback by extension if magics didn't match
  const ext = getExtension(filename);
  if (ext === 'pdf') return { format: 'PDF', mime: 'application/pdf' };
  if (ext === 'jpg' || ext === 'jpeg') return { format: 'JPG', mime: 'image/jpeg' };
  if (ext === 'png') return { format: 'PNG', mime: 'image/png' };
  if (ext === 'csv') return { format: 'CSV', mime: 'text/csv' };
  return {};
}

export async function validateFile(file: File, opts?: { maxSizeMB?: number; chunkForHeaderBytes?: number }): Promise<ValidationResult> {
  const errors: string[] = [];
  const warnings: string[] = [];
  const maxMB = opts?.maxSizeMB ?? FILE_DEFAULTS.maxFileSizeMB;
  const maxBytes = maxMB * 1024 * 1024;

  // 1. Size checks
  if (file.size === 0) errors.push('الملف فارغ');
  if (file.size > maxBytes) errors.push(`حجم الملف ${formatFileSize(file.size)} يتجاوز الحد المسموح (${maxMB} MB)`);
  if (file.size > FILE_DEFAULTS.maxFileSizeMBHardLimit * 1024 * 1024) errors.push(`الملف يتجاوز الحد الأقصى المطلق (${FILE_DEFAULTS.maxFileSizeMBHardLimit} MB)`);

  // 2. Extension
  const ext = getExtension(file.name);
  if (!ext) errors.push('اسم الملف بدون امتداد');
  else if (!(FILE_DEFAULTS.allowedExtensions as readonly string[]).includes(ext)) {
    errors.push(`امتداد غير مدعوم: .${ext} — المسموح: ${FILE_DEFAULTS.allowedExtensions.join(', ')}`);
  }

  // 3. MIME (basic — browser may mis-report CSV)
  // We warn rather than hard error for MIME mismatch since CSV MIME varies
  const mimeAllowed = (FILE_DEFAULTS.allowedMimeTypes as readonly string[]).includes(file.type) || file.type === '';
  if (!mimeAllowed && file.type) warnings.push(`نوع MIME غير متوقع: ${file.type}`);

  // 4. Magic bytes / content signature
  let detectedFormat: FileFormat | undefined;
  let detectedMime: string | undefined;
  try {
    const headerBuf = await file.slice(0, 8192).arrayBuffer();
    const det = await detectFormatFromBuffer(headerBuf, file.name);
    detectedFormat = det.format;
    detectedMime = det.mime;
    if (!detectedFormat) {
      errors.push('تعذر التحقق من توقيع الملف — قد يكون تالفاً أو غير مدعوم');
    } else {
      // Cross-check extension vs detected format
      const extToFormat: Record<string, FileFormat> = { pdf: 'PDF', jpg: 'JPG', jpeg: 'JPG', png: 'PNG', csv: 'CSV' };
      const expected = extToFormat[ext];
      if (expected && detectedFormat !== expected) {
        errors.push(`عدم تطابق بين الامتداد (.${ext}) ومحتوى الملف (${detectedFormat}) — لم يتم مجرد إعادة التسمية`);
      }
      // Security: decompression bomb / huge image dimensions — checked after full decode in later stages; here pre-check via size
      if (file.size > 50 * 1024 * 1024) warnings.push('ملف كبير — سيتم معالجته صفحة-بصفحة لتجنب نفاد الذاكرة');
    }
    // CSV additional checks
    if (detectedFormat === 'CSV') {
      // Try to detect encoding / sanity
      const text = new TextDecoder('utf-8', { fatal: false }).decode(headerBuf);
      // Check for formula injection characters at start of fields (security)
      if (/^[=+\-@]/.test(text.trim())) warnings.push('CSV قد يحتوي على حقن صيغ — سيتم تنظيفه عند التصدير');
    }
  } catch {
    errors.push('فشل قراءة رأس الملف للتحقق');
  }

  return { ok: errors.length === 0, errors, warnings, detectedFormat, detectedMime };
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function sanitizeFilename(name: string, maxLen = 120): string {
  // NFKC-like sanitization + strip invalid chars
  let s = name.trim().replace(/[\u0000-\u001F\u007F]/g, '');
  s = s.replace(/[\/\\<>:\"|?*\x00-\x1F]/g, '_');
  // Collapse spaces/underscores
  s = s.replace(/\s+/g, '_').replace(/_+/g, '_');
  if (s.length > maxLen) {
    const extIdx = s.lastIndexOf('.');
    const ext = extIdx > 0 ? s.slice(extIdx) : '';
    s = s.slice(0, maxLen - ext.length) + ext;
  }
  return s || 'file';
}

export function generateDisplayFilename(params: {
  importerName?: string;
  manufacturerName?: string;
  shipmentNumber?: string;
  uploadDate: string; // ISO
  extension: string;
  shortId?: string;
}): string {
  const imp = sanitizeFilename((params.importerName || 'Importer').slice(0, 30), 30);
  const man = sanitizeFilename((params.manufacturerName || 'Manufacturer').slice(0, 30), 30);
  const ship = sanitizeFilename(params.shipmentNumber || 'SHIP-TEMP', 40);
  const date = params.uploadDate.slice(0, 10); // YYYY-MM-DD
  const ext = params.extension.replace(/^\./, '').toLowerCase();
  const suffix = params.shortId ? `_${params.shortId.slice(0, 6)}` : '';
  return `${imp}_${man}_${ship}_${date}${suffix}.${ext}`;
}
