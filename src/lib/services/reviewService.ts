/**
 * Review Service — Section-level human review (A5)
 * Each of 11 sections has independent approve/reject/needs-correction with history.
 * Original extraction never overwritten; edits stored as overrides.
 */
import { repos } from '@/lib/db/repositories';
import { withTransaction, reqToPromise } from '@/lib/db/indexedDb';
import { STORES } from '@/lib/db/constants';
import { newId } from '@/lib/utils/id';
import { EXTRACTION_SECTIONS } from '@/lib/services/extractionConfig';
import type { SectionReview, ExtractionField, SectionReviewStatus } from '@/lib/db/types';

const nowIso = () => new Date().toISOString();

export async function ensureSectionReviews(fileId: string, extractionResultId?: string): Promise<SectionReview[]> {
  const existing = await repos.sectionReviews.getByIndex('fileId', fileId) as unknown as SectionReview[];
  if (existing.length === EXTRACTION_SECTIONS.length) return existing;
  const now = nowIso();
  const toCreate: SectionReview[] = EXTRACTION_SECTIONS
    .filter(s => !existing.find(e => e.sectionId === s.id))
    .map(s => ({
      id: newId('srev-'),
      fileId,
      extractionResultId,
      sectionId: s.id,
      sectionLabelAr: s.labelAr,
      sectionLabelEn: s.labelEn,
      status: 'PENDING' as SectionReviewStatus,
      fieldEdits: {},
      createdAt: now,
      updatedAt: now,
    }));
  for (const r of toCreate) await repos.sectionReviews.put(r as never);
  return [...existing, ...toCreate];
}

export async function getSectionReviews(fileId: string): Promise<SectionReview[]> {
  const all = await repos.sectionReviews.getByIndex('fileId', fileId) as unknown as SectionReview[];
  return all.sort((a,b)=> EXTRACTION_SECTIONS.findIndex(s=>s.id===a.sectionId) - EXTRACTION_SECTIONS.findIndex(s=>s.id===b.sectionId));
}

export async function updateSectionFieldEdit(
  fileId: string,
  sectionId: string,
  fieldKey: string,
  normalizedValue: string,
  actorRole = 'CONTROL_DUTY_OFFICER'
): Promise<SectionReview> {
  const all = await repos.sectionReviews.getByIndex('fileId', fileId) as unknown as SectionReview[];
  let review = all.find(r=> r.sectionId===sectionId);
  if (!review) {
    const created = await ensureSectionReviews(fileId);
    review = created.find(r=> r.sectionId===sectionId)!;
  }
  const now = nowIso();
  const before = { ...review };
  review.fieldEdits = { ...(review.fieldEdits||{}), [fieldKey]: { normalizedValue, note: `edited by ${actorRole}` } };
  review.status = 'DRAFT';
  review.updatedAt = now;
  await withTransaction([STORES.sectionReviews, STORES.auditEvents], 'readwrite', async (tx)=>{
    await reqToPromise(tx.objectStore(STORES.sectionReviews).put(review));
    await reqToPromise(tx.objectStore(STORES.auditEvents).put({
      id: newId('aud-'), entityType:'SectionReview', entityId: review!.id, action:`EDIT_FIELD:${fieldKey}`, actorRole, occurredAt: now, before, after: review, isLocalOnly:true, createdAt: now, updatedAt: now,
    }));
  });
  return review;
}

export async function transitionSectionReview(
  fileId: string,
  sectionId: string,
  toStatus: SectionReviewStatus,
  actorRole = 'CONTROL_DUTY_OFFICER',
  note?: string
): Promise<SectionReview> {
  const all = await repos.sectionReviews.getByIndex('fileId', fileId) as unknown as SectionReview[];
  let review = all.find(r=> r.sectionId===sectionId);
  if (!review) throw new Error('القسم غير موجود');
  if (review.status === toStatus) return review;
  // No auto-approval of OCR — require explicit human action (already enforced by not having auto path)
  const now = nowIso();
  const before = { ...review };
  const prev = review.previousStatuses || [];
  review.previousStatuses = [...prev, { status: review.status, at: review.updatedAt, by: review.reviewedByRole || 'unknown', note: review.reviewNote }];
  review.status = toStatus;
  review.reviewedByRole = actorRole;
  review.reviewedAt = now;
  review.reviewNote = note;
  review.updatedAt = now;

  // Also update extraction fields status for this section if APPROVED
  await withTransaction([STORES.sectionReviews, STORES.auditEvents, STORES.filePages], 'readwrite', async (tx)=>{
    await reqToPromise(tx.objectStore(STORES.sectionReviews).put(review));
    await reqToPromise(tx.objectStore(STORES.auditEvents).put({
      id: newId('aud-'), entityType:'SectionReview', entityId: review!.id, action:`TRANSITION:${before.status}->${toStatus}`, actorRole, occurredAt: now, before, after: review, reason: note, isLocalOnly:true, createdAt: now, updatedAt: now,
    }));
    // If section approved, mark its fields as APPROVED (without overwriting original raw)
    if (toStatus === 'APPROVED') {
      const pages = await reqToPromise(tx.objectStore(STORES.filePages).index('fileId').getAll(fileId) as unknown as IDBRequest<unknown[]>);
      for (const p of pages as Array<Record<string,unknown>>) {
        const meta = (p as { _fieldMeta?: ExtractionField })._fieldMeta;
        if (meta && meta.section === sectionId) {
          meta.status = 'APPROVED';
          meta.approvedByRole = actorRole;
          meta.reviewedAt = now;
          meta.reviewNote = note;
          // Persist via rewrite
          (p as Record<string,unknown>)._fieldMeta = meta;
          await reqToPromise(tx.objectStore(STORES.filePages).put(p as unknown as never));
        }
      }
    }
  });
  return review;
}

export async function getReviewSummary(fileId: string): Promise<{ total:number; approved:number; rejected:number; needsCorrection:number; pending:number; draft:number; canFinalize:boolean }> {
  const reviews = await getSectionReviews(fileId);
  const approved = reviews.filter(r=> r.status==='APPROVED').length;
  const rejected = reviews.filter(r=> r.status==='REJECTED').length;
  const needs = reviews.filter(r=> r.status==='NEEDS_CORRECTION').length;
  const pending = reviews.filter(r=> r.status==='PENDING').length;
  const draft = reviews.filter(r=> r.status==='DRAFT').length;
  return { total: reviews.length, approved, rejected, needsCorrection: needs, pending, draft, canFinalize: approved + rejected === reviews.length && needs===0 };
}

// Safe naming regeneration after section approval
export async function regenerateDisplayName(fileId: string, actorRole='CONTROL_DUTY_OFFICER'): Promise<string | null> {
  const file = await repos.shipmentFiles.getById(fileId) as unknown as { id:string; shipmentId?:string; shipmentNumber?:string; displayFilename:string; fileExtension:string; uploadDate:string; createdAt:string; updatedAt:string } | undefined;
  if (!file) return null;
  // Try to read approved importer/manufacturer from sectionReviews fieldEdits
  const reviews = await getSectionReviews(fileId);
  const impSection = reviews.find(r=> r.sectionId==='importer_manufacturer');
  let importerName = impSection?.fieldEdits?.['importerName']?.normalizedValue;
  let manufacturerName = impSection?.fieldEdits?.['manufacturerName']?.normalizedValue;
  if (!importerName || !manufacturerName) {
    // fallback to shipment record
    if (file.shipmentId) {
      const ship = await repos.shipments.getById(file.shipmentId) as unknown as { importerName?:string; shipmentNumber:string } | undefined;
      if (ship) {
        importerName = importerName || ship.importerName;
        // manufacturer from product
        try { const prods = await repos.products.getByIndex('shipmentId', file.shipmentId) as unknown as { manufacturer?:string }[]; if(prods[0]) manufacturerName = manufacturerName || prods[0].manufacturer; } catch {}
      }
    }
  }
  if (!importerName || !manufacturerName) return null; // still temp name
  const { generateDisplayFilename } = await import('@/lib/utils/fileValidation');
  const newName = generateDisplayFilename({
    importerName, manufacturerName, shipmentNumber: file.shipmentNumber, uploadDate: file.uploadDate, extension: file.fileExtension, shortId: file.id.slice(0,6)
  });
  const now = nowIso();
  const before = file.displayFilename;
  await withTransaction([STORES.shipmentFiles, STORES.fileProcessingEvents], 'readwrite', async (tx)=>{
    await reqToPromise(tx.objectStore(STORES.shipmentFiles).put({ ...file, displayFilename: newName, updatedAt: now } as never));
    await reqToPromise(tx.objectStore(STORES.fileProcessingEvents).put({ id: newId('fev-'), fileId, shipmentId: file.shipmentId, eventType:'RENAMED', actorRole, details:{ before, after: newName }, occurredAt: now, createdAt: now, updatedAt: now }));
  });
  return newName;
}
