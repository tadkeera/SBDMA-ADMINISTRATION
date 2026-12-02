import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import 'fake-indexeddb/auto';
import { openDB, deleteDB } from '@/lib/db/indexedDb';
import { STORE_LIST } from '@/lib/db/constants';
import { repos } from '@/lib/db/repositories';
import { uploadAndCreateShipmentFromFile, mapFieldsToShipmentDraft } from '@/lib/services/shipmentFromFileService';

function pdfBytes(text:string): Uint8Array { return new TextEncoder().encode(`%PDF-1.4\n${text}\n%%EOF`); }
function makeFile(name:string, content:Uint8Array): File { return new File([content as BlobPart], name, { type:'application/pdf' }); }

beforeAll(async()=>{ await deleteDB(); await openDB(); });
afterAll(async()=>{ await deleteDB(); });
beforeEach(async()=>{
  const db = await openDB();
  await new Promise<void>((res,rej)=>{ const tx=db.transaction(STORE_LIST,'readwrite'); tx.oncomplete=()=>res(); tx.onerror=()=>rej(tx.error); for(const s of STORE_LIST) tx.objectStore(s).clear(); });
});

describe('Create shipment by uploaded file (OCR → draft)', ()=>{
  it('uploads PDF, OCR extracts, creates shipment DRAFT with link and audit — no auto-approve', async()=>{
    const file = makeFile('invoice.pdf', pdfBytes('Importer: Al-Jantain Manufacturer: Hikma Invoice Number: INV-2026-1001 Batch: B-24001 Shipment Reference: SHP-FILE-001'));
    const res = await uploadAndCreateShipmentFromFile(file);
    expect(res.shipment.shipmentNumber).toBeTruthy();
    expect(res.fileRecord.shipmentId).toBe(res.shipment.id);
    expect(res.fields.length).toBeGreaterThan(0);
    // Shipment exists as DRAFT
    const shp = await repos.shipments.getById(res.shipment.id) as unknown as { status:string };
    expect(shp.status).toBe('DRAFT');
    // Audit
    const audits = await repos.auditEvents.getByIndex('entityType','Shipment') as unknown as Array<{ action:string }>;
    expect(audits.some(a=> a.action==='CREATE_FROM_FILE')).toBe(true);
    // Review sections pending
    const reviews = await repos.sectionReviews.getByIndex('fileId', res.fileRecord.id) as unknown as Array<{ status:string }>;
    expect(reviews.length).toBe(11);
    expect(reviews.every(r=> r.status==='PENDING')).toBe(true);
    // File linked event
    const fevs = await repos.fileProcessingEvents.getByIndex('fileId', res.fileRecord.id) as unknown as Array<{ eventType:string }>;
    expect(fevs.some(e=> e.eventType==='COMPLETED')).toBe(true);
  });

  it('generates fallback SHP-AUTO when no shipment reference in doc', async()=>{
    const file = makeFile('random.pdf', pdfBytes('Random content without shipment reference but Importer: Test Co'));
    const res = await uploadAndCreateShipmentFromFile(file);
    expect(res.shipment.shipmentNumber.startsWith('SHP-AUTO')).toBe(true);
    expect(res.draft.shipmentNumber).toBeUndefined();
  });

  it('mapFieldsToShipmentDraft respects field keys', ()=>{
    const fields = [
      { fieldKey:'importerName', normalizedValue:'مستورد', rawValue:'Importer: مستورد' },
      { fieldKey:'shipmentReference', normalizedValue:'SHP-123', rawValue:'Shipment: SHP-123' },
    ] as unknown as never;
    const d = mapFieldsToShipmentDraft(fields as never);
    expect(d.importerName).toBe('مستورد');
    expect(d.shipmentNumber).toBe('SHP-123');
  });
});
