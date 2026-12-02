/**
 * Shipment + related entities service layer
 * Enforces validations, uniqueness, traceability, atomic transactions, audit.
 */
import { repos } from '../db/repositories';
import { withTransaction, reqToPromise } from '../db/indexedDb';
import { STORES } from '../db/constants';
import { newId } from '../utils/id';
import { canTransitionShipment, canTransitionBatch } from '../domain/stateMachines';
import { shipmentSchema, invoiceSchema, productSchema, batchSchema, documentSchema, handoverSchema, receiptSchema } from '../domain/validators';
import type { Shipment, ShipmentInvoice, Product, Batch, ShipmentDocument, HandoverRecord, DocumentReceipt, AuditEvent } from '../db/types';

const nowIso = () => new Date().toISOString();

function audit(entityType: string, entityId: string, action: string, before: unknown, after: unknown, actorRole: string, actorLabel?: string): AuditEvent {
  const t = nowIso();
  return {
    id: newId('aud-'), entityType, entityId, action, actorRole, actorLabel, occurredAt: t, before, after, isLocalOnly: true, createdAt: t, updatedAt: t,
  };
}

// ── Shipments ──────────────────────────
export async function createShipment(input: {
  shipmentNumber: string; portId?: string; portNameAr?: string; originCountry?: string; importerName?: string;
  importApprovalNumber?: string; importApprovalDate?: string; notes?: string;
}, actorRole = 'CONTROL_DUTY_OFFICER'): Promise<Shipment> {
  const id = newId('shp-');
  const t = nowIso();
  const shipment: Shipment = {
    id, shipmentNumber: input.shipmentNumber.trim(), portId: input.portId, portNameAr: input.portNameAr, originCountry: input.originCountry,
    importerName: input.importerName, importApprovalNumber: input.importApprovalNumber, importApprovalDate: input.importApprovalDate,
    status: 'DRAFT', notes: input.notes, createdAt: t, updatedAt: t,
  };
  shipmentSchema.parse(shipment);
  // uniqueness via index check
  const existing = await repos.shipments.getByIndexSingle('shipmentNumber', shipment.shipmentNumber);
  if (existing) throw new Error(`رقم الشحنة موجود مسبقاً: ${shipment.shipmentNumber}`);
  await withTransaction([STORES.shipments, STORES.auditEvents], 'readwrite', async (tx) => {
    await reqToPromise(tx.objectStore(STORES.shipments).put(shipment));
    await reqToPromise(tx.objectStore(STORES.auditEvents).put(audit('Shipment', id, 'CREATE', null, shipment, actorRole)));
  });
  return shipment;
}

export async function updateShipment(id: string, patch: Partial<Shipment>, actorRole = 'CONTROL_DUTY_OFFICER'): Promise<Shipment> {
  const before = await repos.shipments.getOrThrow(id);
  if (patch.shipmentNumber && patch.shipmentNumber !== before.shipmentNumber) {
    const dup = await repos.shipments.getByIndexSingle('shipmentNumber', patch.shipmentNumber);
    if (dup) throw new Error(`رقم الشحنة موجود مسبقاً: ${patch.shipmentNumber}`);
  }
  const after: Shipment = { ...before, ...patch, updatedAt: nowIso() };
  shipmentSchema.parse(after);
  await withTransaction([STORES.shipments, STORES.auditEvents], 'readwrite', async (tx) => {
    await reqToPromise(tx.objectStore(STORES.shipments).put(after));
    await reqToPromise(tx.objectStore(STORES.auditEvents).put(audit('Shipment', id, 'UPDATE', before, after, actorRole)));
  });
  return after;
}

export async function transitionShipment(id: string, toStatus: Shipment['status'], actorRole: string, reason?: string): Promise<Shipment> {
  const before = await repos.shipments.getOrThrow(id);
  if (before.status === toStatus) return before;
  if (!canTransitionShipment(before.status, toStatus)) throw new Error(`انتقال شحنة غير مسموح: ${before.status} → ${toStatus}`);
  const after: Shipment = { ...before, status: toStatus, updatedAt: nowIso() };
  const t = nowIso();
  await withTransaction([STORES.shipments, STORES.auditEvents, STORES.regulatoryDecisions], 'readwrite', async (tx) => {
    await reqToPromise(tx.objectStore(STORES.shipments).put(after));
    await reqToPromise(tx.objectStore(STORES.auditEvents).put({
      id: newId('aud-'), entityType: 'Shipment', entityId: id, action: `TRANSITION:${before.status}->${toStatus}`, actorRole, occurredAt: t, before, after, reason, isLocalOnly: true, createdAt: t, updatedAt: t,
    } as AuditEvent));
  });
  return after;
}

// ── Invoices ───────────────────────────
export async function addInvoice(shipmentId: string, data: { invoiceNumber: string; invoiceDate?: string; totalAmount?: number; currency?: string }, actorRole = 'CONTROL_DUTY_OFFICER'): Promise<ShipmentInvoice> {
  await repos.shipments.getOrThrow(shipmentId);
  const t = nowIso();
  const inv: ShipmentInvoice = { id: newId('inv-'), shipmentId, invoiceNumber: data.invoiceNumber.trim(), invoiceDate: data.invoiceDate, totalAmount: data.totalAmount, currency: data.currency || 'USD', createdAt: t, updatedAt: t };
  invoiceSchema.parse(inv);
  // uniqueness per shipment
  const siblings = await repos.invoices.getByIndex('shipmentId', shipmentId);
  if (siblings.some((s) => (s as ShipmentInvoice).invoiceNumber === inv.invoiceNumber)) throw new Error(`رقم الفاتورة مكرر في هذه الشحنة: ${inv.invoiceNumber}`);
  await withTransaction([STORES.invoices, STORES.auditEvents], 'readwrite', async (tx) => {
    await reqToPromise(tx.objectStore(STORES.invoices).put(inv));
    await reqToPromise(tx.objectStore(STORES.auditEvents).put(audit('ShipmentInvoice', inv.id, 'CREATE', null, inv, actorRole)));
  });
  return inv;
}

export async function updateInvoice(id: string, patch: Partial<ShipmentInvoice>, actorRole = 'CONTROL_DUTY_OFFICER'): Promise<ShipmentInvoice> {
  const before = await repos.invoices.getOrThrow(id);
  const after = { ...before, ...patch, updatedAt: nowIso() } as ShipmentInvoice;
  invoiceSchema.parse(after);
  await withTransaction([STORES.invoices, STORES.auditEvents], 'readwrite', async (tx) => {
    await reqToPromise(tx.objectStore(STORES.invoices).put(after));
    await reqToPromise(tx.objectStore(STORES.auditEvents).put(audit('ShipmentInvoice', id, 'UPDATE', before, after, actorRole)));
  });
  return after;
}

export async function deleteInvoice(id: string, actorRole = 'CONTROL_DUTY_OFFICER'): Promise<void> {
  const before = await repos.invoices.getOrThrow(id);
  await withTransaction([STORES.invoices, STORES.auditEvents], 'readwrite', async (tx) => {
    await reqToPromise(tx.objectStore(STORES.invoices).delete(id));
    await reqToPromise(tx.objectStore(STORES.auditEvents).put(audit('ShipmentInvoice', id, 'DELETE', before, null, actorRole)));
  });
}

// ── Products ───────────────────────────
export async function addProduct(shipmentId: string, data: { productCode?: string; nameAr: string; nameEn?: string; scientificName?: string; manufacturer?: string; tempMinC?: number; tempMaxC?: number }, actorRole = 'CONTROL_DUTY_OFFICER'): Promise<Product> {
  await repos.shipments.getOrThrow(shipmentId);
  const t = nowIso();
  const p: Product = { id: newId('prd-'), shipmentId, productCode: data.productCode?.trim(), nameAr: data.nameAr.trim(), nameEn: data.nameEn, scientificName: data.scientificName?.trim(), manufacturer: data.manufacturer, tempMinC: data.tempMinC, tempMaxC: data.tempMaxC, tempUnit: data.tempMinC != null || data.tempMaxC != null ? 'C' : undefined, createdAt: t, updatedAt: t };
  productSchema.parse(p);
  await withTransaction([STORES.products, STORES.auditEvents], 'readwrite', async (tx) => {
    await reqToPromise(tx.objectStore(STORES.products).put(p));
    await reqToPromise(tx.objectStore(STORES.auditEvents).put(audit('Product', p.id, 'CREATE', null, p, actorRole)));
  });
  return p;
}

export async function updateProduct(id: string, patch: Partial<Product>, actorRole = 'CONTROL_DUTY_OFFICER'): Promise<Product> {
  const before = await repos.products.getOrThrow(id);
  const after = { ...before, ...patch, updatedAt: nowIso() } as Product;
  productSchema.parse(after);
  await withTransaction([STORES.products, STORES.auditEvents], 'readwrite', async (tx) => {
    await reqToPromise(tx.objectStore(STORES.products).put(after));
    await reqToPromise(tx.objectStore(STORES.auditEvents).put(audit('Product', id, 'UPDATE', before, after, actorRole)));
  });
  return after;
}

export async function deleteProduct(id: string, actorRole = 'CONTROL_DUTY_OFFICER'): Promise<void> {
  const batches = await repos.batches.getByIndex('productId', id);
  if (batches.length > 0) throw new Error('لا يمكن حذف منتج مرتبط بتشغيلات — احذف التشغيلات أولاً');
  const before = await repos.products.getOrThrow(id);
  await withTransaction([STORES.products, STORES.auditEvents], 'readwrite', async (tx) => {
    await reqToPromise(tx.objectStore(STORES.products).delete(id));
    await reqToPromise(tx.objectStore(STORES.auditEvents).put(audit('Product', id, 'DELETE', before, null, actorRole)));
  });
}

// ── Batches ────────────────────────────
export async function addBatch(shipmentId: string, productId: string, data: { batchNumber: string; quantity: number; unit?: string; expiryDate?: string; manufacturingDate?: string }, actorRole = 'CONTROL_DUTY_OFFICER'): Promise<Batch> {
  await repos.shipments.getOrThrow(shipmentId);
  const product = await repos.products.getOrThrow(productId);
  if (product.shipmentId !== shipmentId) throw new Error('المنتج لا ينتمي لهذه الشحنة');
  const t = nowIso();
  const b: Batch = { id: newId('bat-'), shipmentId, productId, batchNumber: data.batchNumber.trim(), quantity: data.quantity, unit: data.unit, expiryDate: data.expiryDate, manufacturingDate: data.manufacturingDate, status: 'PENDING_INSPECTION', createdAt: t, updatedAt: t };
  batchSchema.parse(b);
  // uniqueness per shipment+product+batchNumber
  const siblings = await repos.batches.getByIndex('shipmentId', shipmentId);
  if (siblings.some((s) => (s as Batch).batchNumber === b.batchNumber && (s as Batch).productId === productId)) throw new Error(`رقم التشغيلة مكرر لهذا المنتج: ${b.batchNumber}`);
  await withTransaction([STORES.batches, STORES.auditEvents], 'readwrite', async (tx) => {
    await reqToPromise(tx.objectStore(STORES.batches).put(b));
    await reqToPromise(tx.objectStore(STORES.auditEvents).put(audit('Batch', b.id, 'CREATE', null, b, actorRole)));
  });
  return b;
}

export async function updateBatch(id: string, patch: Partial<Batch>, actorRole = 'CONTROL_DUTY_OFFICER'): Promise<Batch> {
  const before = await repos.batches.getOrThrow(id);
  const after = { ...before, ...patch, updatedAt: nowIso() } as Batch;
  batchSchema.parse(after);
  await withTransaction([STORES.batches, STORES.auditEvents], 'readwrite', async (tx) => {
    await reqToPromise(tx.objectStore(STORES.batches).put(after));
    await reqToPromise(tx.objectStore(STORES.auditEvents).put(audit('Batch', id, 'UPDATE', before, after, actorRole)));
  });
  return after;
}

export async function transitionBatch(id: string, toStatus: Batch['status'], actorRole: string, reason?: string): Promise<Batch> {
  const before = await repos.batches.getOrThrow(id);
  if (before.status === toStatus) return before;
  if (!canTransitionBatch(before.status, toStatus)) throw new Error(`انتقال تشغيلة غير مسموح: ${before.status} → ${toStatus}`);
  const after: Batch = { ...before, status: toStatus, updatedAt: nowIso() };
  const t = nowIso();
  await withTransaction([STORES.batches, STORES.auditEvents], 'readwrite', async (tx) => {
    await reqToPromise(tx.objectStore(STORES.batches).put(after));
    await reqToPromise(tx.objectStore(STORES.auditEvents).put({
      id: newId('aud-'), entityType: 'Batch', entityId: id, action: `TRANSITION:${before.status}->${toStatus}`, actorRole, occurredAt: t, before, after, reason, isLocalOnly: true, createdAt: t, updatedAt: t,
    } as AuditEvent));
  });
  return after;
}

export async function deleteBatch(id: string, actorRole = 'CONTROL_DUTY_OFFICER'): Promise<void> {
  const before = await repos.batches.getOrThrow(id);
  await withTransaction([STORES.batches, STORES.auditEvents], 'readwrite', async (tx) => {
    await reqToPromise(tx.objectStore(STORES.batches).delete(id));
    await reqToPromise(tx.objectStore(STORES.auditEvents).put(audit('Batch', id, 'DELETE', before, null, actorRole)));
  });
}

// ── Documents ──────────────────────────
export const DOCUMENT_TYPES: { value: ShipmentDocument['type']; labelAr: string; required: boolean }[] = [
  { value: 'COMMERCIAL_INVOICE', labelAr: 'الفاتورة التجارية', required: true },
  { value: 'PACKING_LIST', labelAr: 'قائمة التعبئة (Packing List)', required: true },
  { value: 'CERTIFICATE_OF_ORIGIN', labelAr: 'شهادة المنشأ', required: true },
  { value: 'COA', labelAr: 'شهادة التحليل (CoA)', required: true },
  { value: 'SHIPPING_DOCUMENT', labelAr: 'مستندات الشحن', required: false },
  { value: 'CONTAINER_DOCUMENT', labelAr: 'مستند الحاوية', required: false },
  { value: 'IMPORT_REQUEST', labelAr: 'طلب الاستيراد', required: false },
  { value: 'DIRECTOR_INSTRUCTION', labelAr: 'توجيه المدير', required: false },
  { value: 'OTHER', labelAr: 'أخرى', required: false },
];

export async function upsertDocument(shipmentId: string, type: ShipmentDocument['type'], status: ShipmentDocument['status'], data: Partial<ShipmentDocument> = {}, actorRole = 'CONTROL_DUTY_OFFICER'): Promise<ShipmentDocument> {
  await repos.shipments.getOrThrow(shipmentId);
  const existing = (await repos.documents.getByIndex('shipmentId', shipmentId) as ShipmentDocument[]).find((d) => d.type === type);
  const t = nowIso();
  const doc: ShipmentDocument = {
    id: existing?.id || newId('doc-'),
    shipmentId, type, titleAr: data.titleAr, status,
    receivedAt: status === 'RECEIVED' || status === 'VERIFIED' ? (data.receivedAt || t) : data.receivedAt,
    verifiedByRole: data.verifiedByRole, sourceReference: data.sourceReference || actorRole,
    checklistItems: data.checklistItems, createdAt: existing?.createdAt || t, updatedAt: t,
  };
  documentSchema.parse(doc);
  await withTransaction([STORES.documents, STORES.auditEvents], 'readwrite', async (tx) => {
    await reqToPromise(tx.objectStore(STORES.documents).put(doc));
    await reqToPromise(tx.objectStore(STORES.auditEvents).put(audit('ShipmentDocument', doc.id, existing ? 'UPSERT_UPDATE' : 'UPSERT_CREATE', existing || null, doc, actorRole)));
  });
  return doc;
}

export async function verifyDocument(docId: string, verified: boolean, actorRole: string): Promise<ShipmentDocument> {
  const before = await repos.documents.getOrThrow(docId);
  const after: ShipmentDocument = { ...before, status: verified ? 'VERIFIED' : 'REJECTED', verifiedByRole: actorRole, updatedAt: nowIso() };
  documentSchema.parse(after);
  await withTransaction([STORES.documents, STORES.auditEvents], 'readwrite', async (tx) => {
    await reqToPromise(tx.objectStore(STORES.documents).put(after));
    await reqToPromise(tx.objectStore(STORES.auditEvents).put(audit('ShipmentDocument', docId, verified ? 'VERIFY' : 'REJECT', before, after, actorRole)));
  });
  return after;
}

// ── Handover ───────────────────────────
export async function createHandover(shipmentId: string, data: { fromDept: string; toDept: string; physicalFileRef?: string; notes?: string; handoverAt?: string }, actorRole = 'CONTROL_DUTY_OFFICER'): Promise<HandoverRecord> {
  await repos.shipments.getOrThrow(shipmentId);
  const t = nowIso();
  const handoverAt = data.handoverAt || t;
  const rec: HandoverRecord = { id: newId('hov-'), shipmentId, fromDept: data.fromDept.trim(), toDept: data.toDept.trim(), handoverAt, handedByRole: actorRole, physicalFileRef: data.physicalFileRef, notes: data.notes, createdAt: t, updatedAt: t };
  handoverSchema.parse(rec);
  await withTransaction([STORES.handoverRecords, STORES.auditEvents], 'readwrite', async (tx) => {
    await reqToPromise(tx.objectStore(STORES.handoverRecords).put(rec));
    await reqToPromise(tx.objectStore(STORES.auditEvents).put(audit('HandoverRecord', rec.id, 'CREATE', null, rec, actorRole)));
  });
  return rec;
}

// ── Receipt ────────────────────────────
export async function createReceipt(shipmentId: string, data: { physicalRefNumber?: string; fromDept?: string; toDept?: string; documentIds?: string[]; completenessChecked: boolean; missingNotes?: string; receivedAt?: string }, actorRole = 'CONTROL_DUTY_OFFICER'): Promise<DocumentReceipt> {
  await repos.shipments.getOrThrow(shipmentId);
  const t = nowIso();
  const rec: DocumentReceipt = {
    id: newId('rcp-'), shipmentId, physicalRefNumber: data.physicalRefNumber, receivedAt: data.receivedAt || t, receivedByRole: actorRole,
    fromDept: data.fromDept, toDept: data.toDept, documentIds: data.documentIds || [], completenessChecked: data.completenessChecked, missingNotes: data.missingNotes, createdAt: t, updatedAt: t,
  };
  receiptSchema.parse(rec);
  // If missing, enforce business rule: missing goes to Import internally, not back to company — just store note, no auto-return
  await withTransaction([STORES.documentReceipts, STORES.auditEvents], 'readwrite', async (tx) => {
    await reqToPromise(tx.objectStore(STORES.documentReceipts).put(rec));
    await reqToPromise(tx.objectStore(STORES.auditEvents).put(audit('DocumentReceipt', rec.id, 'CREATE', null, rec, actorRole)));
  });
  return rec;
}

// ── Helpers ────────────────────────────
export async function getShipmentBundle(shipmentId: string) {
  const [shipment, invoices, products, batches, documents, handovers, receipts, audits] = await Promise.all([
    repos.shipments.getOrThrow(shipmentId),
    repos.invoices.getByIndex('shipmentId', shipmentId) as Promise<ShipmentInvoice[]>,
    repos.products.getByIndex('shipmentId', shipmentId) as Promise<Product[]>,
    repos.batches.getByIndex('shipmentId', shipmentId) as Promise<Batch[]>,
    repos.documents.getByIndex('shipmentId', shipmentId) as Promise<ShipmentDocument[]>,
    repos.handoverRecords.getByIndex('shipmentId', shipmentId) as Promise<HandoverRecord[]>,
    repos.documentReceipts.getByIndex('shipmentId', shipmentId) as Promise<DocumentReceipt[]>,
    repos.auditEvents.getByIndex('entityId', shipmentId),
  ]);
  return { shipment, invoices, products, batches, documents, handovers, receipts, audits };
}

export async function getAllShipmentsWithCounts() {
  const shipments = await repos.shipments.getAll() as Shipment[];
  const allBatches = await repos.batches.getAll() as Batch[];
  const allProducts = await repos.products.getAll() as Product[];
  const allDocs = await repos.documents.getAll() as ShipmentDocument[];
  return shipments.map((s) => ({
    ...s,
    _counts: {
      products: allProducts.filter((p) => p.shipmentId === s.id).length,
      batches: allBatches.filter((b) => b.shipmentId === s.id).length,
      documents: allDocs.filter((d) => d.shipmentId === s.id).length,
      missingDocs: allDocs.filter((d) => d.shipmentId === s.id && d.status === 'MISSING').length,
    },
  }));
}
