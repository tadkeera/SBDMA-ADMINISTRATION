import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import 'fake-indexeddb/auto';
import { openDB, deleteDB, withTransaction } from '@/lib/db/indexedDb';
import { STORE_LIST } from '@/lib/db/constants';
import { createShipment, addInvoice, addProduct, addBatch, transitionBatch, upsertDocument, createHandover, createReceipt, transitionShipment, updateShipment } from '@/lib/services/shipmentService';
import { repos } from '@/lib/db/repositories';
import { invoiceSchema, productSchema, batchSchema, handoverSchema } from '@/lib/domain/validators';

beforeAll(async () => {
  await deleteDB();
  await openDB();
});
afterAll(async () => { await deleteDB(); });
beforeEach(async () => {
  const db = await openDB();
  await new Promise<void>((res, rej) => {
    const tx = db.transaction(STORE_LIST, 'readwrite');
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
    for (const s of STORE_LIST) tx.objectStore(s).clear();
  });
});

describe('Shipment CRUD + uniqueness', () => {
  it('creates shipment and enforces unique shipmentNumber', async () => {
    const s1 = await createShipment({ shipmentNumber: 'SHP-2026-0100', portId: 'ADEN', portNameAr: 'ميناء عدن' });
    expect(s1.shipmentNumber).toBe('SHP-2026-0100');
    expect(s1.status).toBe('DRAFT');
    await expect(createShipment({ shipmentNumber: 'SHP-2026-0100' })).rejects.toThrow(/موجود مسبقاً/);
  });
  it('update enforces uniqueness', async () => {
    await createShipment({ shipmentNumber: 'SHP-A' });
    const b = await createShipment({ shipmentNumber: 'SHP-B' });
    await expect(updateShipment(b.id, { shipmentNumber: 'SHP-A' })).rejects.toThrow(/موجود مسبقاً/);
  });
  it('transition validates state machine', async () => {
    const s = await createShipment({ shipmentNumber: 'SHP-TR1' });
    const moved = await transitionShipment(s.id, 'DOCUMENTS_RECEIVED', 'CONTROL_DUTY_OFFICER');
    expect(moved.status).toBe('DOCUMENTS_RECEIVED');
    await expect(transitionShipment(s.id, 'CLOSED', 'CONTROL_DUTY_OFFICER')).rejects.toThrow(/غير مسموح/);
  });
});

describe('Invoices', () => {
  it('add and duplicate per shipment', async () => {
    const s = await createShipment({ shipmentNumber: 'SHP-INV1' });
    const inv = await addInvoice(s.id, { invoiceNumber: 'INV-001', totalAmount: 1000 });
    expect(inv.invoiceNumber).toBe('INV-001');
    await expect(addInvoice(s.id, { invoiceNumber: 'INV-001' })).rejects.toThrow(/مكرر/);
  });
  it('invoiceSchema validates', () => {
    expect(() => invoiceSchema.parse({ id: 'x', shipmentId: 's', invoiceNumber: '', createdAt: '', updatedAt: '' })).toThrow();
  });
});

describe('Products — temp limits product-specific', () => {
  it('adds product with temp limits and validates', async () => {
    const s = await createShipment({ shipmentNumber: 'SHP-PRD1' });
    const p = await addProduct(s.id, { nameAr: 'دواء أ', productCode: 'PRD-A', tempMinC: 2, tempMaxC: 8 });
    expect(p.tempMinC).toBe(2);
    expect(p.tempMaxC).toBe(8);
    expect(p.tempUnit).toBe('C');
  });
  it('rejects inverted temp range', async () => {
    expect(() => productSchema.parse({ id: 'p1', shipmentId: 's1', nameAr: 'x', tempMinC: 10, tempMaxC: 2, createdAt: '', updatedAt: '' })).toThrow(/الحد الأدنى/);
  });
});

describe('Batches — traceability + Packing List manual', () => {
  it('adds batch and enforces uniqueness per product', async () => {
    const s = await createShipment({ shipmentNumber: 'SHP-BAT1' });
    const p = await addProduct(s.id, { nameAr: 'دواء ب' });
    const b = await addBatch(s.id, p.id, { batchNumber: 'B-001', quantity: 100 });
    expect(b.batchNumber).toBe('B-001');
    expect(b.status).toBe('PENDING_INSPECTION');
    await expect(addBatch(s.id, p.id, { batchNumber: 'B-001', quantity: 50 })).rejects.toThrow(/مكرر/);
  });
  it('batch traceability: product must belong to shipment', async () => {
    const s1 = await createShipment({ shipmentNumber: 'SHP-BAT2' });
    const s2 = await createShipment({ shipmentNumber: 'SHP-BAT3' });
    const p = await addProduct(s2.id, { nameAr: 'دواء ج' });
    await expect(addBatch(s1.id, p.id, { batchNumber: 'B-X', quantity: 10 })).rejects.toThrow(/لا ينتمي/);
  });
  it('batch transition enforces state machine', async () => {
    const s = await createShipment({ shipmentNumber: 'SHP-BAT4' });
    const p = await addProduct(s.id, { nameAr: 'دواء د' });
    const b = await addBatch(s.id, p.id, { batchNumber: 'B-TR', quantity: 5 });
    const moved = await transitionBatch(b.id, 'PENDING_SAMPLING', 'CONTROL_INSPECTOR');
    expect(moved.status).toBe('PENDING_SAMPLING');
    await expect(transitionBatch(b.id, 'FINAL_CLEARED', 'CONTROL_INSPECTOR')).rejects.toThrow(/غير مسموح/);
  });
  it('batchSchema rejects invalid quantity', () => {
    expect(() => batchSchema.parse({ id: 'b', shipmentId: 's', productId: 'p', batchNumber: 'B', quantity: -5, status: 'PENDING_INSPECTION', createdAt: '', updatedAt: '' })).toThrow();
  });
});

describe('Documents — handover workflow', () => {
  it('upsert document and missing handling', async () => {
    const s = await createShipment({ shipmentNumber: 'SHP-DOC1' });
    const doc = await upsertDocument(s.id, 'COMMERCIAL_INVOICE', 'RECEIVED', { sourceReference: 'يدوي' });
    expect(doc.status).toBe('RECEIVED');
    const missing = await upsertDocument(s.id, 'COA', 'MISSING');
    expect(missing.status).toBe('MISSING');
    // Verify all docs retrievable
    const docs = await repos.documents.getByIndex('shipmentId', s.id);
    expect(docs.length).toBe(2);
  });
  it('physical handover — no Import API', async () => {
    const s = await createShipment({ shipmentNumber: 'SHP-HO1' });
    const h = await createHandover(s.id, { fromDept: 'IMPORT_DEPT', toDept: 'CONTROL_DEPT', physicalFileRef: 'FILE-001' });
    expect(h.fromDept).toBe('IMPORT_DEPT');
    expect(h.toDept).toBe('CONTROL_DEPT');
  });
  it('handover validates from != to', async () => {
    expect(() => handoverSchema.parse({ id: 'h1', shipmentId: 's1', fromDept: 'A', toDept: 'A', handoverAt: '', createdAt: '', updatedAt: '' })).toThrow(/تختلف/);
  });
  it('receipt — missing docs referred internally to Import, not returned to company', async () => {
    const s = await createShipment({ shipmentNumber: 'SHP-RCP1' });
    const r = await createReceipt(s.id, { completenessChecked: false, missingNotes: 'COA مفقودة — تُحال لإدارة الاستيراد داخلياً' });
    expect(r.completenessChecked).toBe(false);
    expect(r.missingNotes).toMatch(/الاستيراد/);
  });
  it('end-to-end traceability: shipment → product → batch → document', async () => {
    const s = await createShipment({ shipmentNumber: 'SHP-E2E1' });
    const p = await addProduct(s.id, { nameAr: 'دواء متكامل' });
    const b = await addBatch(s.id, p.id, { batchNumber: 'B-E2E-01', quantity: 100 });
    await upsertDocument(s.id, 'PACKING_LIST', 'RECEIVED', { sourceReference: 'أدخل يدوياً — المدخل أحمد' });
    const batches = await repos.batches.getByIndex('shipmentId', s.id);
    const products = await repos.products.getByIndex('shipmentId', s.id);
    const docs = await repos.documents.getByIndex('shipmentId', s.id);
    expect(batches.length).toBe(1);
    expect(products.length).toBe(1);
    expect(docs.length).toBe(1);
    expect((batches[0] as unknown as { productId: string }).productId).toBe(p.id);
  });
});
