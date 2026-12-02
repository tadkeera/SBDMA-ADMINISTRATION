/**
 * Shipment-from-File — OCR → auto-populate shipment draft
 * OCR is never auto-approver: fields are flagged for human review.
 */
import { repos } from '@/lib/db/repositories';
import { withTransaction, reqToPromise } from '@/lib/db/indexedDb';
import { STORES } from '@/lib/db/constants';
import { newId } from '@/lib/utils/id';
import { processFileExtraction, getExtractionFields, getExtractionResult } from '@/lib/services/extractionService';
import { createShipment } from '@/lib/services/shipmentService';
import { ensureSectionReviews } from '@/lib/services/reviewService';
import { uploadShipmentFile } from '@/lib/services/fileService';
import type { ExtractionField, ShipmentFile } from '@/lib/db/types';

const nowIso = () => new Date().toISOString();

export function mapFieldsToShipmentDraft(fields: ExtractionField[]): {
  shipmentNumber?: string;
  importerName?: string;
  manufacturerName?: string;
  originCountry?: string;
  portNameAr?: string;
  importApprovalNumber?: string;
  importApprovalDate?: string;
  invoiceNumber?: string;
  batchNumber?: string;
  quantity?: string;
  expiryDate?: string;
} {
  const byKey = (k:string)=> fields.find(f=> f.fieldKey===k)?.normalizedValue || fields.find(f=> f.fieldKey===k)?.rawValue;
  return {
    shipmentNumber: byKey('shipmentReference'),
    importerName: byKey('importerName'),
    manufacturerName: byKey('manufacturerName'),
    originCountry: byKey('originCountry'),
    portNameAr: byKey('portOfEntry'),
    importApprovalNumber: byKey('importApprovalNumber'),
    importApprovalDate: byKey('importApprovalDate'),
    invoiceNumber: byKey('invoiceNumber'),
    batchNumber: byKey('batchNumber'),
    quantity: byKey('quantity'),
    expiryDate: byKey('expiryDate'),
  };
}

export interface CreateShipmentFromFileOptions {
  actorRole?: string;
  onProgress?: (pct:number, stage:string)=> void;
  signal?: AbortSignal;
}

export interface CreateShipmentFromFileResult {
  fileRecord: ShipmentFile;
  extractionId: string;
  fields: ExtractionField[];
  shipment: { id:string; shipmentNumber:string };
  draft: ReturnType<typeof mapFieldsToShipmentDraft>;
}

/**
 * Upload file (no shipment link) → OCR extraction → create DRAFT shipment populated from fields → link file.
 * The shipment is created as DRAFT and flagged `createdFromFileId` for audit; fields remain pending human approval.
 * If shipmentReference missing, generate SHP-AUTO-... fallback (user must edit before approval).
 */
export async function uploadAndCreateShipmentFromFile(
  file: File,
  opts: CreateShipmentFromFileOptions = {}
): Promise<CreateShipmentFromFileResult> {
  const onProgress = opts.onProgress || (()=>{});
  onProgress(0, 'رفع الملف');
  // 1. Upload as intake (no shipment yet)
  const uploaded = await uploadShipmentFile(file, {
    actorRole: opts.actorRole || 'CONTROL_DUTY_OFFICER',
    signal: opts.signal,
    onProgress: (pct, stage)=> onProgress(Math.round(pct*0.5), stage),
  });

  onProgress(50, 'استخراج البيانات OCR');
  const result = await processFileExtraction(uploaded.fileRecord.id, {
    actorRole: opts.actorRole,
    signal: opts.signal,
    onProgress: (p, _t)=> onProgress(50 + Math.round((p as number)*0.4), String(_t)),
  });

  const fields = await getExtractionFields(uploaded.fileRecord.id);
  const draft = mapFieldsToShipmentDraft(fields);

  onProgress(92, 'إنشاء مسودة الشحنة');

  // Ensure shipmentNumber — never invent silently but we need a key; mark as AUTO and require edit
  let shipmentNumber = (draft.shipmentNumber || '').trim();
  const needsEdit = !shipmentNumber;
  if (!shipmentNumber) {
    shipmentNumber = `SHP-AUTO-${new Date().toISOString().slice(0,10).replace(/-/g,'')}-${uploaded.fileRecord.id.slice(0,4).toUpperCase()}`;
  }
  // Ensure uniqueness — if collides, suffix
  const dup = await repos.shipments.getByIndexSingle('shipmentNumber', shipmentNumber);
  if (dup) shipmentNumber = `${shipmentNumber}-${Math.random().toString(36).slice(2,5).toUpperCase()}`;

  const shipment = await createShipment({
    shipmentNumber,
    importerName: draft.importerName || undefined,
    originCountry: draft.originCountry || undefined,
    portNameAr: draft.portNameAr || undefined,
    importApprovalNumber: draft.importApprovalNumber || undefined,
    importApprovalDate: draft.importApprovalDate || undefined,
    notes: `منشأة تلقائياً من ملف مرفوع ${uploaded.fileRecord.originalFilename} — OCR ${result.totalFields} حقل (${result.lowConfidenceCount} ثقة منخفضة, ${result.conflictCount} تضارب) — تتطلب موافقة بشرية على الحقول. ${needsEdit ? 'رقم الشحنة مولد تلقائياً ويحتاج تصحيح.' : ''}`.slice(0,600),
  }, opts.actorRole || 'CONTROL_DUTY_OFFICER');

  // 2. Link file to shipment (non-destructive — update metadata only, keep chunks)
  const now = nowIso();
  const linkedFile: ShipmentFile = {
    ...uploaded.fileRecord,
    shipmentId: shipment.id,
    shipmentNumber: shipment.shipmentNumber,
    updatedAt: now,
  };
  await withTransaction([STORES.shipmentFiles, STORES.fileProcessingEvents, STORES.auditEvents], 'readwrite', async (tx)=>{
    await reqToPromise(tx.objectStore(STORES.shipmentFiles).put(linkedFile));
    await reqToPromise(tx.objectStore(STORES.fileProcessingEvents).put({
      id: newId('fev-'),
      fileId: uploaded.fileRecord.id,
      shipmentId: shipment.id,
      eventType: 'COMPLETED',
      actorRole: opts.actorRole || 'CONTROL_DUTY_OFFICER',
      details: { linkedToShipment: shipment.id, autoCreated: true, fieldsExtracted: fields.length, sourceFile: uploaded.fileRecord.originalFilename },
      occurredAt: now, createdAt: now, updatedAt: now,
    }));
    await reqToPromise(tx.objectStore(STORES.auditEvents).put({
      id: newId('aud-'), entityType:'Shipment', entityId: shipment.id,
      action:'CREATE_FROM_FILE', actorRole: opts.actorRole || 'CONTROL_DUTY_OFFICER',
      occurredAt: now, before: null, after: { shipment, fileId: uploaded.fileRecord.id, draft, fieldsCount: fields.length },
      isLocalOnly:true, createdAt: now, updatedAt: now,
    }));
  });

  // 3. Ensure review sections so ReviewWorkspace is ready
  await ensureSectionReviews(uploaded.fileRecord.id, result.id);

  onProgress(100, 'جاهز للمراجعة');
  return { fileRecord: linkedFile, extractionId: result.id, fields, shipment, draft };
}
