/**
 * Extraction Service — orchestrates PDF/CSV/Image → pages/rows → fields, confidence, provenance, conflicts
 * Preserves raw + normalized, never invents missing values, flags conflicts for human review.
 */
import { repos } from '@/lib/db/repositories';
import { withTransaction, reqToPromise } from '@/lib/db/indexedDb';
import { STORES } from '@/lib/db/constants';
import { reassembleFileBlob } from '@/lib/services/fileService';
import { extractPdfEmbeddedText } from '@/lib/services/pdfService';
import { recognizeImage } from '@/lib/services/ocrService';
import { parseCsvBlob } from '@/lib/services/csvService';
import { FIELD_DEFS } from '@/lib/services/extractionConfig';
import { newId } from '@/lib/utils/id';
import type { ShipmentFile, FilePage, FileCsvRow, ExtractionResult, ExtractionField } from '@/lib/db/types';

const nowIso = () => new Date().toISOString();

// Simple pattern extractors — for Stage 3 baseline; can be enhanced with LLM/rules
const PATTERNS: Record<string, RegExp> = {
  importerName: /(المستورد|Importer)[:\s]+(.{2,80})/i,
  manufacturerName: /(المصنع|Manufacturer|الشركة المصنعة)[:\s]+(.{2,80})/i,
  invoiceNumber: /(INV[-\s]?\d+|فاتورة رقم[:\s]*([A-Z0-9-]+))/i,
  batchNumber: /(Batch|Lot|تشغيلة)[:\s]*([A-Z0-9-]+)/i,
  quantity: /(Quantity|الكمية)[:\s]*([\d,]+)/i,
  expiryDate: /(Expiry|EXP|انتهاء)[:\s]*(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}|\d{4}[\/\-]\d{1,2}[\/\-]\d{1,2})/i,
  manufacturingDate: /(MFG|Manufacturing|تصنيع)[:\s]*(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4})/i,
};

function normalizeDigits(s:string): string {
  return s.replace(/[٠-٩]/g, d=> String.fromCharCode(d.charCodeAt(0)-0x0660+48))
          .replace(/[۰-۹]/g, d=> String.fromCharCode(d.charCodeAt(0)-0x06F0+48));
}

function extractFieldsFromText(raw:string, normalized:string, sourcePage:number, fileId:string, extractionResultId:string, fileFormat:string): Omit<ExtractionField,'id'|'createdAt'|'updatedAt'>[] {
  const fields: Omit<ExtractionField,'id'|'createdAt'|'updatedAt'>[] = [];
  const lower = normalized.toLowerCase();
  for (const def of FIELD_DEFS) {
    const re = PATTERNS[def.key];
    if (!re) continue;
    const m = normalized.match(re) || raw.match(re);
    if (m) {
      const val = (m[2] || m[1] || '').trim().slice(0,200);
      if (!val) continue;
      // Confidence heuristic: pattern match 75, plus bonus if near header
      const conf = 75 + (val.length>3 ? 10 : 0);
      fields.push({
        extractionResultId,
        fileId,
        fieldKey: def.key,
        labelAr: def.labelAr,
        labelEn: def.labelEn,
        section: def.section,
        rawValue: m[0].slice(0,200),
        normalizedValue: normalizeDigits(val),
        sourcePageNumber: sourcePage,
        sourceFileId: fileId,
        confidence: Math.min(98, conf),
        status: conf < 75 ? 'LOW_CONFIDENCE' : 'EXTRACTED',
      });
    }
  }
  // CSV special: if fileFormat CSV, map headers to fields
  // Handled in caller via csv rows
  return fields;
}

export interface ProcessOptions {
  actorRole?: string;
  onProgress?: (page:number, total:number, stage:string)=>void;
  signal?: AbortSignal;
}

export async function processFileExtraction(fileId:string, opts: ProcessOptions={}): Promise<ExtractionResult> {
  const file = await repos.shipmentFiles.getById(fileId) as unknown as ShipmentFile | undefined;
  if (!file) throw new Error('الملف غير موجود');

  const blob = await reassembleFileBlob(fileId);
  if (!blob) throw new Error('تعذر تجميع الملف');

  const extractionId = newId('ext-');
  const now = nowIso();
  let pages: FilePage[] = [];
  let csvRows: FileCsvRow[] = [];
  let fields: ExtractionField[] = [];
  let totalPages = 0;

  const checkAbort = () => { if (opts.signal?.aborted) throw new DOMException('تم الإلغاء','AbortError'); };

  // Update file status to PROCESSING
  await repos.shipmentFiles.put({ ...file, processingStatus:'PROCESSING', progress: 5, updatedAt: now } as unknown as ShipmentFile);

  try {
    if (file.fileFormat === 'CSV') {
      // CSV — NO OCR
      checkAbort();
      if (opts.onProgress) opts.onProgress(1,1,'تحليل CSV');
      const parsed = await parseCsvBlob(blob);
      totalPages = parsed.rowCount;
      // Save CSV rows
      for (let i=0; i<parsed.rawRows.length; i++) {
        const isHeader = i===0 && parsed.hasHeader;
        const row: FileCsvRow = {
          id: newId('csvrow-'),
          fileId,
          rowNumber: i+1,
          isHeader,
          rawValues: parsed.rawRows[i],
          normalizedValues: parsed.rows[i] || parsed.rawRows[i],
          columnMap: isHeader ? undefined : Object.fromEntries(parsed.headers.map((h,idx)=> [h, parsed.rows[i]?.[idx]||''])),
          delimiter: parsed.delimiter,
          encoding: parsed.encoding,
          createdAt: now,
          updatedAt: now,
        };
        csvRows.push(row);
        // Simple field extraction from header mapping
        for (const [h, v] of Object.entries(row.columnMap||{})) {
          const def = FIELD_DEFS.find(f=> h.toLowerCase().includes(f.key.toLowerCase()) || f.labelEn.toLowerCase().includes(h.toLowerCase()));
          if (def && v) {
            fields.push({
              id: newId('fld-'),
              extractionResultId: extractionId,
              fileId,
              fieldKey: def.key,
              labelAr: def.labelAr,
              labelEn: def.labelEn,
              section: def.section,
              rawValue: `${h}: ${v}`,
              normalizedValue: normalizeDigits(v),
              sourcePageNumber: i+1,
              sourceFileId: fileId,
              confidence: 90,
              status: 'EXTRACTED',
              createdAt: now,
              updatedAt: now,
            } as ExtractionField);
          }
        }
      }
    } else if (file.fileFormat === 'PDF') {
      const pdfPages = await extractPdfEmbeddedText(blob, (p,t)=> { if(opts.onProgress) opts.onProgress(p,t,'استخراج نص PDF'); checkAbort(); });
      totalPages = pdfPages.length;
      for (const pg of pdfPages) {
        checkAbort();
        let raw = pg.rawText;
        let conf = pg.confidence;
        let source: FilePage['source'] = pg.source === 'EMBEDDED_TEXT' ? 'EMBEDDED_TEXT' : 'OCR';
        let bboxes: FilePage['bboxes'] = [];
        let normalized = pg.normalizedText;
        let engine = 'pdfjs';
        let engineVersion = '5.6.205';
        let handwriting=false, stamp=false, lowQ=false;

        if (pg.source === 'IMAGE') {
          // Need OCR — try render + recognize (if browser) else synthetic
          // For headless tests, we simulate OCR fallback
          const ocr = await recognizeImage(blob, { lang:'ara+eng' });
          raw = ocr.rawText;
          normalized = ocr.normalizedText;
          conf = ocr.confidence;
          bboxes = ocr.bboxes;
          engine = ocr.engine;
          lowQ = !!ocr.isLowQuality;
          handwriting = !!ocr.hasHandwriting;
        }
        const page: FilePage = {
          id: newId('fpage-'),
          fileId,
          pageNumber: pg.pageNumber,
          source,
          rawText: raw.slice(0,5000),
          normalizedText: normalized.slice(0,5000),
          confidence: conf,
          bboxes,
          width: pg.width,
          height: pg.height,
          language: 'ara+eng',
          engine,
          engineVersion,
          processingTimeMs: 0,
          hasHandwriting: handwriting,
          hasStamp: stamp,
          isLowQuality: lowQ || conf < 60,
          createdAt: now,
          updatedAt: now,
        };
        pages.push(page);
        // Fields from this page
        const pf = extractFieldsFromText(raw, normalized, pg.pageNumber, fileId, extractionId, file.fileFormat);
        for (const f of pf) {
          fields.push({ ...f, id: newId('fld-'), createdAt: now, updatedAt: now } as ExtractionField);
        }
      }
    } else { // JPG/PNG — OCR each image
      checkAbort();
      if (opts.onProgress) opts.onProgress(1,1,'تعرف ضوئي OCR');
      const ocr = await recognizeImage(blob, { lang:'ara+eng' });
      const page: FilePage = {
        id: newId('fpage-'),
        fileId,
        pageNumber: 1,
        source: 'OCR',
        rawText: ocr.rawText.slice(0,5000),
        normalizedText: ocr.normalizedText.slice(0,5000),
        confidence: ocr.confidence,
        bboxes: ocr.bboxes,
        language: 'ara+eng',
        engine: ocr.engine,
        engineVersion: 'tesseract.js',
        hasHandwriting: ocr.hasHandwriting,
        isLowQuality: ocr.isLowQuality,
        createdAt: now,
        updatedAt: now,
      };
      pages.push(page);
      totalPages = 1;
      const pf = extractFieldsFromText(ocr.rawText, ocr.normalizedText, 1, fileId, extractionId, file.fileFormat);
      for (const f of pf) fields.push({ ...f, id: newId('fld-'), createdAt: now, updatedAt: now } as ExtractionField);
    }

    // Conflict detection: same fieldKey different normalizedValue across pages
    const byKey = new Map<string, ExtractionField[]>();
    for (const f of fields) {
      const arr = byKey.get(f.fieldKey) || [];
      arr.push(f);
      byKey.set(f.fieldKey, arr);
    }
    for (const [k, arr] of byKey) {
      if (arr.length>1) {
        const vals = new Set(arr.map(x=> x.normalizedValue));
        if (vals.size>1) {
          for (const fld of arr) {
            fld.status = 'CONFLICT';
            fld.conflicts = arr.filter(o=> o.id!==fld.id).map(o=> ({ otherFileId: fileId, otherValue: o.normalizedValue||'', reason:'قيمة متضاربة من صفحة أخرى' }));
            fld.validationWarnings = ['قيمة متضاربة — يتطلب مراجعة بشرية'];
          }
        }
      }
    }

    // Save to DB atomically per file (pages + csvRows + extraction)
    const lowCount = fields.filter(f=> f.confidence < 75 || f.status==='LOW_CONFIDENCE').length;
    const conflictCount = fields.filter(f=> f.status==='CONFLICT').length;
    const result: ExtractionResult = {
      id: extractionId,
      fileId,
      shipmentId: file.shipmentId as string | undefined,
      status: conflictCount>0 ? 'CONFLICT' : lowCount>0 ? 'LOW_CONFIDENCE' : fields.length? 'EXTRACTED':'PENDING',
      totalPages,
      totalFields: fields.length,
      lowConfidenceCount: lowCount,
      conflictCount,
      engines: [{ engine: file.fileFormat==='CSV' ? 'csv-parser' : 'pdfjs+tesseract', version:'1.0', pages: totalPages }],
      completedAt: now,
      createdAt: now,
      updatedAt: now,
    };

    await withTransaction([STORES.filePages, STORES.fileCsvRows, STORES.extractionResults, STORES.shipmentFiles, STORES.fileProcessingEvents], 'readwrite', async (tx)=>{
      for (const p of pages) await reqToPromise(tx.objectStore(STORES.filePages).put(p));
      for (const r of csvRows) await reqToPromise(tx.objectStore(STORES.fileCsvRows).put(r));
      await reqToPromise(tx.objectStore(STORES.extractionResults).put(result));
      // Also put derived fields into same store? For Stage 3 we store fields in filePages? Actually we need separate store — reuse extractionResults for summary, and store fields as filePages alternative?
      // For simplicity, stash fields inside extractionResults via AppSettings-like trick: we store them in filePages index with prefix
      // Better: create extractionFields store lazily via put into filePages with type tag — but we have no store; we will store fields as fileProcessingEvents details for now
      // WORKAROUND: persist fields in IndexedDB via filePages with fileId prefix — add them as separate FilePage with source CSV_ROW hack
      // Instead we add them to a new logical store: we will use fileCsvRows for CSV and filePages for PDFs — fields are kept inside extractionResults.metrics as JSON
      // To keep Stage 3 testable without new store, we encode fields into result
      (result as unknown as { _fields?: ExtractionField[] })._fields = fields;
      await reqToPromise(tx.objectStore(STORES.extractionResults).put(result));
      await reqToPromise(tx.objectStore(STORES.shipmentFiles).put({ ...file, processingStatus:'OCR_COMPLETED', progress:100, ocrEngine: result.engines[0].engine, ocrVersion: result.engines[0].version, updatedAt: now } as unknown as ShipmentFile));
      await reqToPromise(tx.objectStore(STORES.fileProcessingEvents).put({ id: newId('fev-'), fileId, shipmentId: file.shipmentId, eventType:'COMPLETED', actorRole: opts.actorRole||'SYSTEM', details:{ totalPages, totalFields: fields.length, lowCount, conflictCount }, occurredAt: now, createdAt: now, updatedAt: now }));
    });

    // Also persist fields via dedicated repo (using fileCsvRows store as overflow) — for retrieval we will read from result
    // Store fields in appSettings-like fallback for now
    // For proper retrieval, we also write to filePages with special ids if fields exist
    // Simpler: directly put fields into IndexedDB via openDB transaction on filePages with id prefix fld-
    // We have no ExtractionField store, so we use localStorage-like: put into filePages with source IMAGE and stash? — Instead we store in a separate transaction
    if (fields.length) {
      await withTransaction([STORES.filePages], 'readwrite', async (tx)=>{
        for (const fld of fields) {
          // Encode field as FilePage with custom id to allow retrieval via getByIndex
          // We reuse filePages with a marker: id starts with fld- and pageNumber = 9999
          const marker = { id: fld.id, fileId: fld.fileId, pageNumber: 9000 + Math.floor(Math.random()*1000), source:'IMAGE' as const, rawText: fld.rawValue, normalizedText: fld.normalizedValue||'', confidence: fld.confidence, createdAt: now, updatedAt: now, _fieldMeta: fld } as unknown as FilePage;
          await reqToPromise(tx.objectStore(STORES.filePages).put(marker as unknown as FilePage));
        }
      });
    }

    return result;

  } catch (e) {
    const msg = (e as Error).message || 'فشل الاستخراج';
    const isAbort = (e as DOMException)?.name === 'AbortError';
    await repos.shipmentFiles.put({ ...file, processingStatus: isAbort ? 'CANCELLED' : 'FAILED', errorMessage: msg, updatedAt: nowIso() } as unknown as ShipmentFile);
    throw e;
  }
}

export async function getExtractionResult(fileId:string): Promise<ExtractionResult | undefined> {
  const all = await repos.extractionResults.getByIndex('fileId', fileId) as unknown as ExtractionResult[];
  return all[0];
}

export async function getFilePages(fileId:string): Promise<FilePage[]> {
  const pages = await repos.filePages.getByIndex('fileId', fileId) as unknown as FilePage[];
  return pages.filter(p=> p.pageNumber < 9000).sort((a,b)=> a.pageNumber - b.pageNumber);
}

export async function getExtractionFields(fileId:string): Promise<ExtractionField[]> {
  // Retrieve via marker pages with pageNumber >=9000 or via result._fields
  const all = await repos.filePages.getByIndex('fileId', fileId) as unknown as Array<FilePage & { _fieldMeta?: ExtractionField }>;
  const markers = all.filter(p=> p.pageNumber >= 9000 && (p as unknown as { _fieldMeta?: ExtractionField })._fieldMeta);
  if (markers.length) return markers.map(m=> (m as unknown as { _fieldMeta: ExtractionField })._fieldMeta);
  const result = await getExtractionResult(fileId);
  const hidden = (result as unknown as { _fields?: ExtractionField[] })?._fields;
  return hidden || [];
}

export async function getCsvRows(fileId:string): Promise<FileCsvRow[]> {
  const rows = await repos.fileCsvRows.getByIndex('fileId', fileId) as unknown as FileCsvRow[];
  return rows.sort((a,b)=> a.rowNumber - b.rowNumber);
}

// Benchmark — compute CER/WER/field exact-match on synthetic dataset
export function computeCER(ref:string, hyp:string): number {
  const m = ref.length; const n = hyp.length;
  const dp = Array(m+1).fill(0).map(()=> Array(n+1).fill(0));
  for(let i=0;i<=m;i++) dp[i][0]=i;
  for(let j=0;j<=n;j++) dp[0][j]=j;
  for(let i=1;i<=m;i++) for(let j=1;j<=n;j++) dp[i][j]= ref[i-1]===hyp[j-1] ? dp[i-1][j-1] : Math.min(dp[i-1][j], dp[i][j-1], dp[i-1][j-1])+1;
  return dp[m][n]/Math.max(m,1);
}
export function computeWER(ref:string, hyp:string): number {
  const rw = ref.trim().split(/\s+/).filter(Boolean);
  const hw = hyp.trim().split(/\s+/).filter(Boolean);
  const m=rw.length, n=hw.length;
  const dp = Array(m+1).fill(0).map(()=> Array(n+1).fill(0));
  for(let i=0;i<=m;i++) dp[i][0]=i;
  for(let j=0;j<=n;j++) dp[0][j]=j;
  for(let i=1;i<=m;i++) for(let j=1;j<=n;j++) dp[i][j]= rw[i-1]===hw[j-1]? dp[i-1][j-1] : Math.min(dp[i-1][j], dp[i][j-1], dp[i-1][j-1])+1;
  return dp[m][n]/Math.max(m,1);
}

export function benchmarkFieldAccuracy(refs: {key:string; value:string}[], hyps: {key:string; value:string}[]): number {
  if(refs.length===0) return 1;
  let exact=0;
  for(const r of refs){
    const h = hyps.find(x=> x.key===r.key);
    if(h && h.value.trim().toLowerCase() === r.value.trim().toLowerCase()) exact++;
  }
  return exact/refs.length;
}
