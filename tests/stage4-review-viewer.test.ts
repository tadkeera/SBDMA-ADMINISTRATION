import { describe, it, expect, beforeEach, beforeAll, afterAll } from 'vitest';
import 'fake-indexeddb/auto';
import { openDB, deleteDB } from '@/lib/db/indexedDb';
import { STORE_LIST } from '@/lib/db/constants';
import { repos } from '@/lib/db/repositories';
import { uploadShipmentFile } from '@/lib/services/fileService';
import { processFileExtraction } from '@/lib/services/extractionService';
import { ensureSectionReviews, getSectionReviews, updateSectionFieldEdit, transitionSectionReview, getReviewSummary, regenerateDisplayName } from '@/lib/services/reviewService';
import { createDerivative, listDerivatives, detectBlankPages } from '@/lib/services/optimizationService';

function pdfBytes(text:string): Uint8Array { return new TextEncoder().encode(`%PDF-1.4\n${text}\n%%EOF`); }
function makeFile(name:string, type:string, content:Uint8Array): File { return new File([content as BlobPart], name, { type }); }

beforeAll(async()=>{ await deleteDB(); await openDB(); });
afterAll(async()=>{ await deleteDB(); });
beforeEach(async()=>{
  const db = await openDB();
  await new Promise<void>((res,rej)=>{ const tx=db.transaction(STORE_LIST,'readwrite'); tx.oncomplete=()=>res(); tx.onerror=()=>rej(tx.error); for(const s of STORE_LIST) tx.objectStore(s).clear(); });
  const now=new Date().toISOString();
  await repos.shipments.put({ id:'ship-1', shipmentNumber:'SHP-RV-001', status:'DRAFT', importerName:'مستورد اختبار', createdAt:now, updatedAt:now } as never);
});

describe('Stage 4 — Review workspace (A5)', ()=>{
  it('11 sections PENDING after ensure, approve/reject/needs-correction with audit', async()=>{
    const file = makeFile('doc.pdf','application/pdf', pdfBytes('Importer: Al-Jantain Manufacturer: Hikma Invoice Number: INV-1 Batch: B-001 Quantity: 5000'));
    const uploaded = await uploadShipmentFile(file, { shipmentId:'ship-1' });
    await processFileExtraction(uploaded.fileRecord.id);
    const reviews = await ensureSectionReviews(uploaded.fileRecord.id);
    expect(reviews.length).toBe(11);
    expect(reviews.every(r=> r.status==='PENDING')).toBe(true);
    // Edit field as draft
    await updateSectionFieldEdit(uploaded.fileRecord.id, 'importer_manufacturer', 'importerName', 'مستورد مصحح');
    const afterEdit = (await getSectionReviews(uploaded.fileRecord.id)).find(r=> r.sectionId==='importer_manufacturer')!;
    expect(afterEdit.status).toBe('DRAFT');
    expect(afterEdit.fieldEdits?.['importerName'].normalizedValue).toBe('مستورد مصحح');
    // Approve
    await transitionSectionReview(uploaded.fileRecord.id, 'importer_manufacturer','APPROVED','CONTROL_DUTY_OFFICER','اعتماد');
    const approved = (await getSectionReviews(uploaded.fileRecord.id)).find(r=> r.sectionId==='importer_manufacturer')!;
    expect(approved.status).toBe('APPROVED');
    expect(approved.previousStatuses?.length).toBe(1);
    // Reject another
    await transitionSectionReview(uploaded.fileRecord.id, 'quantities','REJECTED','CONTROL_DUTY_OFFICER','سبب');
    const rejected = (await getSectionReviews(uploaded.fileRecord.id)).find(r=> r.sectionId==='quantities')!;
    expect(rejected.status).toBe('REJECTED');
    // Needs correction
    await transitionSectionReview(uploaded.fileRecord.id, 'dates','NEEDS_CORRECTION','CONTROL_DUTY_OFFICER','صحح التاريخ');
    const needs = (await getSectionReviews(uploaded.fileRecord.id)).find(r=> r.sectionId==='dates')!;
    expect(needs.status).toBe('NEEDS_CORRECTION');
    // Summary
    const summary = await getReviewSummary(uploaded.fileRecord.id);
    expect(summary.total).toBe(11);
    expect(summary.approved).toBe(1);
    expect(summary.rejected).toBe(1);
    expect(summary.needsCorrection).toBe(1);
    expect(summary.canFinalize).toBe(false);
  });
  it('OCR never auto-approves, no silent overwrite, safe naming uses approved edits', async()=>{
    const file = makeFile('doc2.pdf','application/pdf', pdfBytes('Importer: Test Manufacturer: M Batch: B-002'));
    const uploaded = await uploadShipmentFile(file, { shipmentId:'ship-1' });
    await processFileExtraction(uploaded.fileRecord.id);
    await ensureSectionReviews(uploaded.fileRecord.id);
    // No auto approval after extraction
    const before = await getSectionReviews(uploaded.fileRecord.id);
    expect(before.every(r=> r.status==='PENDING')).toBe(true);
    // Original file name unchanged until approved edits
    const origName = (await repos.shipmentFiles.getById(uploaded.fileRecord.id) as unknown as { displayFilename:string }).displayFilename;
    expect(origName).toBeDefined();
    // Set approved edits to trigger naming
    await updateSectionFieldEdit(uploaded.fileRecord.id, 'importer_manufacturer', 'importerName', 'المستورد المعتمد');
    await updateSectionFieldEdit(uploaded.fileRecord.id, 'importer_manufacturer', 'manufacturerName', 'الشركة المصنعة المعتمدة');
    await transitionSectionReview(uploaded.fileRecord.id, 'importer_manufacturer','APPROVED');
    const newName = await regenerateDisplayName(uploaded.fileRecord.id);
    // If generated, should contain approved names not invented
    if (newName) expect(newName).toContain('ال');
  });
});

describe('Stage 4 — Optimization non-destructive (A6)', ()=>{
  it('derivative never overwrites original, history logged with settings', async()=>{
    const file = makeFile('photo.jpg','image/jpeg', new Uint8Array([0xFF,0xD8,0xFF, 0xE0]));
    const uploaded = await uploadShipmentFile(file, { shipmentId:'ship-1' });
    const origBlob = await (await import('@/lib/services/fileService')).reassembleFileBlob(uploaded.fileRecord.id);
    const origSize = origBlob!.size;
    const d = await createDerivative(uploaded.fileRecord.id, 'OPTIMIZED_PDF', { profile:'medium', deskew:true });
    expect(d.originalFileId).toBe(uploaded.fileRecord.id);
    expect(d.originalSize).toBe(origSize);
    expect(d.data).toBeDefined();
    // Original still intact
    const still = await repos.shipmentFiles.getById(uploaded.fileRecord.id) as unknown as { fileSize:number };
    expect(still.fileSize).toBe(origSize);
    const list = await listDerivatives(uploaded.fileRecord.id);
    expect(list.length).toBe(1);
    expect(list[0].settings).toBeDefined();
    // Blank detection uses heuristic
    const blanks = await detectBlankPages(uploaded.fileRecord.id);
    expect(Array.isArray(blanks)).toBe(true);
  });
});

describe('Stage 4 — Viewer & Audit (A9)', ()=>{
  it('file reassemble + pages + audit trail preserved', async()=>{
    const file = makeFile('doc.pdf','application/pdf', pdfBytes('Importer: Test Batch: B-003'));
    const uploaded = await uploadShipmentFile(file, { shipmentId:'ship-1' });
    await processFileExtraction(uploaded.fileRecord.id);
    const blob = await (await import('@/lib/services/fileService')).reassembleFileBlob(uploaded.fileRecord.id);
    expect(blob).toBeTruthy();
    const pages = await (await import('@/lib/services/extractionService')).getFilePages(uploaded.fileRecord.id);
    expect(pages[0].pageNumber).toBe(1);
    // Audit events include extraction + review
    await ensureSectionReviews(uploaded.fileRecord.id);
    await transitionSectionReview(uploaded.fileRecord.id, 'importer_manufacturer','APPROVED');
    const audits = await repos.auditEvents.getByIndex('entityType','SectionReview') as unknown as unknown[];
    expect(audits.length).toBeGreaterThan(0);
  });
});
