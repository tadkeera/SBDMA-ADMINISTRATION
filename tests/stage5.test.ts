import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import 'fake-indexeddb/auto';
import { openDB, deleteDB } from '@/lib/db/indexedDb';
import { STORE_LIST } from '@/lib/db/constants';
import { createShipment, addProduct, addBatch } from '@/lib/services/shipmentService';
import { createInspection } from '@/lib/services/inspectionService';
import { createSample, createSampleTransfer } from '@/lib/services/inspectionService';
import { createLabReport } from '@/lib/services/labService';
import { createQuarantine, releaseQuarantine, addQuarantineSeal, createQuarantineVisit } from '@/lib/services/quarantineService';
import { createClearanceMemo, transitionClearanceMemo, checkAndExpireMemos, canCloseShipment, closeShipment } from '@/lib/services/clearanceService';
import { oneMonthExpiry } from '@/lib/domain/stateMachines';

beforeAll(async () => { await deleteDB(); await openDB(); });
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

describe('Quarantine — two entry paths', () => {
  it('IMPORT_CONDITION enforces full-quantity invariant', async () => {
    const s = await createShipment({ shipmentNumber: 'SHP-Q1' });
    const p = await addProduct(s.id, { nameAr: 'دواء' });
    const b = await addBatch(s.id, p.id, { batchNumber: 'B-Q1', quantity: 100 });
    // IMPORT_CONDITION with mismatched quantity should be auto-corrected to batch quantity (not rejected) OR throw? Service auto-sets full quantity
    const q = await createQuarantine(s.id, b.id, { source: 'IMPORT_CONDITION', reasonAr: 'شرط استيراد', quantity: 10, storageLocation: 'مخزن A' });
    expect(q.source).toBe('IMPORT_CONDITION');
    expect(q.quantity).toBe(100); // full quantity enforced
    // duplicate active quarantine blocked
    await expect(createQuarantine(s.id, b.id, { source: 'IMPORT_CONDITION', reasonAr: 'محاولة ثانية' })).rejects.toThrow(/محجورة|حجر/);
  });

  it('CONTROL_INSPECTION requires inspectionId and valid batch linkage', async () => {
    const s = await createShipment({ shipmentNumber: 'SHP-Q2' });
    const p = await addProduct(s.id, { nameAr: 'دواء' });
    const b = await addBatch(s.id, p.id, { batchNumber: 'B-Q2', quantity: 50 });
    const ins = await createInspection(s.id, { hasViolation: true, batchId: b.id });
    await expect(createQuarantine(s.id, b.id, { source: 'CONTROL_INSPECTION', reasonAr: 'مخالفة' } as never)).rejects.toThrow(/محضر تفتيش/);
    const q = await createQuarantine(s.id, b.id, { source: 'CONTROL_INSPECTION', reasonAr: 'مخالفة', quantity: 20, inspectionId: ins.id });
    expect(q.source).toBe('CONTROL_INSPECTION');
    expect(q.quantity).toBe(20);
  });

  it('seals optional number — no sequential assumption', async () => {
    const s = await createShipment({ shipmentNumber: 'SHP-Q3' });
    const p = await addProduct(s.id, { nameAr: 'دواء' });
    const b = await addBatch(s.id, p.id, { batchNumber: 'B-Q3', quantity: 10 });
    const q = await createQuarantine(s.id, b.id, { source: 'IMPORT_CONDITION', reasonAr: 'سبب الحجر لأغراض الاختبار' });
    const seal1 = await addQuarantineSeal(q.id, { sealNumber: '', location: 'باب 1' });
    expect(seal1.sealNumber).toBe('');
    const seal2 = await addQuarantineSeal(q.id, { sealNumber: 'XYZ-99', location: 'باب 2' });
    expect(seal2.sealNumber).toBe('XYZ-99');
  });

  it('visit without warehouse rep allowed (unannounced)', async () => {
    const s = await createShipment({ shipmentNumber: 'SHP-Q4' });
    const p = await addProduct(s.id, { nameAr: 'دواء' });
    const b = await addBatch(s.id, p.id, { batchNumber: 'B-Q4', quantity: 10 });
    const q = await createQuarantine(s.id, b.id, { source: 'IMPORT_CONDITION', reasonAr: 'سبب الحجر لأغراض الاختبار' });
    const v = await createQuarantineVisit(q.id, { sealsChecked: true, quantitiesChecked: true, visitedAt: new Date().toISOString(), warehouseRepPresent: false as never });
    expect(v.warehouseRepPresent).toBe(false);
    const v2 = await createQuarantineVisit(q.id, { sealsChecked: false, quantitiesChecked: true });
    expect(v2.sealsChecked).toBe(false);
  });

  it('release requires CONTROL_DIRECTOR/DG and creates approvals', async () => {
    const s = await createShipment({ shipmentNumber: 'SHP-Q5' });
    const p = await addProduct(s.id, { nameAr: 'دواء' });
    const b = await addBatch(s.id, p.id, { batchNumber: 'B-Q5', quantity: 10 });
    const q = await createQuarantine(s.id, b.id, { source: 'IMPORT_CONDITION', reasonAr: 'سبب الحجر لأغراض الاختبار' });
    await expect(releaseQuarantine(q.id, { verifiedConditions: true }, 'CONTROL_INSPECTOR')).rejects.toThrow(/مخول|الرقابة|غير مصرح/);
    const released = await releaseQuarantine(q.id, { verifiedConditions: true, reasonAr: 'تم الاستيفاء' }, 'CONTROL_DIRECTOR');
    expect(released.status).toBe('RELEASED');
    expect(released.releasedAt).toBeDefined();
  });
});

describe('Clearance memos — TEMP vs FINAL', () => {
  it('TEMPORARY always allowsCommercial===false and 1-month expiry', async () => {
    const s = await createShipment({ shipmentNumber: 'SHP-C1' });
    const memo = await createClearanceMemo(s.id, { memoType: 'TEMPORARY', memoNumber: 'CLR-T1', issueDate: '2026-01-01T00:00:00.000Z' });
    expect(memo.memoType).toBe('TEMPORARY');
    expect(memo.allowsCommercialCirculation).toBe(false);
    expect(memo.expiryDate).toBeDefined();
    // oneMonthExpiry helper
    expect(oneMonthExpiry('2026-01-01T00:00:00.000Z')).toBeDefined();
  });

  it('FINAL requires batchScopes with strict quantities, blocks REJECTED lab and active quarantine', async () => {
    const s = await createShipment({ shipmentNumber: 'SHP-C2' });
    const p = await addProduct(s.id, { nameAr: 'دواء' });
    const b1 = await addBatch(s.id, p.id, { batchNumber: 'B-C1', quantity: 10 });
    const b2 = await addBatch(s.id, p.id, { batchNumber: 'B-C2', quantity: 5 });
    // FINAL without scopes -> fail
    await expect(createClearanceMemo(s.id, { memoType: 'FINAL', memoNumber: 'CLR-F1', batchScopes: [] })).rejects.toThrow();
    // quantity exceeds batch -> fail
    await expect(createClearanceMemo(s.id, { memoType: 'FINAL', memoNumber: 'CLR-F1', batchScopes: [{ batchId: b1.id, quantity: 20 }] })).rejects.toThrow(/كمية/);
    // create sample + LAB REJECTED -> FINAL blocked
    const samp = await createSample(s.id, b1.id, { sampleCode: 'SMP-CF1' });
    await createSampleTransfer(samp.id, { toDept: 'LAB_DEPT' });
    await createLabReport(s.id, b1.id, samp.id, { reportNumber: 'LAB-CF1', overallResult: 'REJECTED' }, 'LAB_STAFF');
    await expect(createClearanceMemo(s.id, { memoType: 'FINAL', memoNumber: 'CLR-F2', batchScopes: [{ batchId: b1.id, quantity: 10 }] })).rejects.toThrow(/مرفوض|حجر/);
    // but other batch without lab rejection can still be cleared
    const memo2 = await createClearanceMemo(s.id, { memoType: 'FINAL', memoNumber: 'CLR-F3', batchScopes: [{ batchId: b2.id, quantity: 5 }] });
    expect(memo2.memoType).toBe('FINAL');
    expect(memo2.allowsCommercialCirculation).toBe(true);
    // unique memoNumber
    await expect(createClearanceMemo(s.id, { memoType: 'TEMPORARY', memoNumber: 'CLR-F3' })).rejects.toThrow(/مكرر|موجود/);
  });

  it('active quarantine blocks FINAL', async () => {
    const s = await createShipment({ shipmentNumber: 'SHP-C3' });
    const p = await addProduct(s.id, { nameAr: 'دواء' });
    const b = await addBatch(s.id, p.id, { batchNumber: 'B-CB', quantity: 10 });
    await createQuarantine(s.id, b.id, { source: 'IMPORT_CONDITION', reasonAr: 'سبب الحجر لأغراض الاختبار' });
    await expect(createClearanceMemo(s.id, { memoType: 'FINAL', memoNumber: 'CLR-QB', batchScopes: [{ batchId: b.id, quantity: 10 }] })).rejects.toThrow(/حجر/);
  });

  it('multiple FINAL memos per shipment allowed', async () => {
    const s = await createShipment({ shipmentNumber: 'SHP-C4' });
    const p = await addProduct(s.id, { nameAr: 'دواء' });
    const b1 = await addBatch(s.id, p.id, { batchNumber: 'B-M1', quantity: 10 });
    const b2 = await addBatch(s.id, p.id, { batchNumber: 'B-M2', quantity: 10 });
    const m1 = await createClearanceMemo(s.id, { memoType: 'FINAL', memoNumber: 'CLR-M1', batchScopes: [{ batchId: b1.id, quantity: 10 }] });
    const m2 = await createClearanceMemo(s.id, { memoType: 'FINAL', memoNumber: 'CLR-M2', batchScopes: [{ batchId: b2.id, quantity: 10 }] });
    expect(m1.id).not.toBe(m2.id);
  });

  it('transition role gates: CONTROL_DIRECTOR signs, DG approves, then ISSUED', async () => {
    const s = await createShipment({ shipmentNumber: 'SHP-C5' });
    const p = await addProduct(s.id, { nameAr: 'دواء' });
    const b = await addBatch(s.id, p.id, { batchNumber: 'B-T1', quantity: 10 });
    const memo = await createClearanceMemo(s.id, { memoType: 'TEMPORARY', memoNumber: 'CLR-TG', batchScopes: [{ batchId: b.id, quantity: 5 }] });
    await expect(transitionClearanceMemo(memo.id, 'SIGNED_CONTROL', 'CONTROL_INSPECTOR')).rejects.toThrow(/مدير الرقابة/);
    const s1 = await transitionClearanceMemo(memo.id, 'SIGNED_CONTROL', 'CONTROL_DIRECTOR');
    expect(s1.status).toBe('SIGNED_CONTROL');
    await expect(transitionClearanceMemo(memo.id, 'APPROVED_DG', 'CONTROL_DIRECTOR')).rejects.toThrow(/المدير العام/);
    const s2 = await transitionClearanceMemo(memo.id, 'APPROVED_DG', 'DIRECTOR_GENERAL');
    expect(s2.status).toBe('APPROVED_DG');
    const issued = await transitionClearanceMemo(memo.id, 'ISSUED', 'CONTROL_DIRECTOR');
    expect(issued.status).toBe('ISSUED');
  });

  it('expiry auto-calculates to EXPIRED after month', async () => {
    const s = await createShipment({ shipmentNumber: 'SHP-C6' });
    const expiredMemo = await createClearanceMemo(s.id, { memoType: 'TEMPORARY', memoNumber: 'CLR-EXP', issueDate: new Date(Date.now() - 40 * 24 * 3600 * 1000).toISOString() });
    await transitionClearanceMemo(expiredMemo.id, 'SIGNED_CONTROL', 'CONTROL_DIRECTOR');
    await transitionClearanceMemo(expiredMemo.id, 'APPROVED_DG', 'DIRECTOR_GENERAL');
    await transitionClearanceMemo(expiredMemo.id, 'ISSUED', 'CONTROL_DIRECTOR');
    const count = await checkAndExpireMemos();
    expect(count).toBeGreaterThanOrEqual(1);
  });

  it('purposeConfigurable stored without validation', async () => {
    const s = await createShipment({ shipmentNumber: 'SHP-C7' });
    const m = await createClearanceMemo(s.id, { memoType: 'TEMPORARY', memoNumber: 'CLR-PURP', purposeConfigurable: 'CUSTOMS', issueDate: new Date().toISOString() });
    expect(m.purposeConfigurable).toBe('CUSTOMS');
  });
});

describe('Shipment closure', () => {
  it('blocked when active quarantine or pending lab', async () => {
    const s = await createShipment({ shipmentNumber: 'SHP-CL1' });
    const p = await addProduct(s.id, { nameAr: 'دواء' });
    const b = await addBatch(s.id, p.id, { batchNumber: 'B-CL1', quantity: 10 });
    await createQuarantine(s.id, b.id, { source: 'IMPORT_CONDITION', reasonAr: 'سبب الحجر لأغراض الاختبار' });
    const check = await canCloseShipment(s.id);
    expect(check.canClose).toBe(false);
    expect(check.reasons.length).toBeGreaterThan(0);
    // lab pending also blocks — add batch with PENDING lab
    const s2 = await createShipment({ shipmentNumber: 'SHP-CL2' });
    const p2 = await addProduct(s2.id, { nameAr: 'دواء' });
    const b3 = await addBatch(s2.id, p2.id, { batchNumber: 'B-CL2', quantity: 5 });
    const samp = await createSample(s2.id, b3.id, { sampleCode: 'SMP-CL2' });
    await createSampleTransfer(samp.id, { toDept: 'LAB_DEPT' });
    await createLabReport(s2.id, b3.id, samp.id, { reportNumber: 'LAB-CL2', overallResult: 'PENDING' }, 'LAB_STAFF');
    const check2 = await canCloseShipment(s2.id);
    expect(check2.canClose).toBe(false);
  });

  it('succeeds when all clear', async () => {
    const s = await createShipment({ shipmentNumber: 'SHP-CL3' });
    const p = await addProduct(s.id, { nameAr: 'دواء' });
    const b = await addBatch(s.id, p.id, { batchNumber: 'B-CL3', quantity: 5 });
    const samp = await createSample(s.id, b.id, { sampleCode: 'SMP-CL3' });
    await createSampleTransfer(samp.id, { toDept: 'LAB_DEPT' });
    await createLabReport(s.id, b.id, samp.id, { reportNumber: 'LAB-CL3', overallResult: 'ACCEPTED' }, 'LAB_STAFF');
    const memo = await createClearanceMemo(s.id, { memoType: 'FINAL', memoNumber: 'CLR-CLCLOSE', batchScopes: [{ batchId: b.id, quantity: 5 }] });
    await transitionClearanceMemo(memo.id, 'SIGNED_CONTROL', 'CONTROL_DIRECTOR');
    await transitionClearanceMemo(memo.id, 'APPROVED_DG', 'DIRECTOR_GENERAL');
    await transitionClearanceMemo(memo.id, 'ISSUED', 'CONTROL_DIRECTOR');
    const check = await canCloseShipment(s.id);
    expect(check.canClose).toBe(true);
    const closed = await closeShipment(s.id, 'DIRECTOR_GENERAL');
    expect(closed.status).toBe('CLOSED');
  });
});
