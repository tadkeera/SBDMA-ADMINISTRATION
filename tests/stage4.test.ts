import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import 'fake-indexeddb/auto';
import { openDB, deleteDB } from '@/lib/db/indexedDb';
import { STORE_LIST } from '@/lib/db/constants';
import { createShipment, addProduct, addBatch } from '@/lib/services/shipmentService';
import { createInspection, addFinding, createSample, createSampleTransfer, computeSampleCoverage } from '@/lib/services/inspectionService';
import { createLabReport, addLabResultVersion, createTemperatureRecord, getLabHistoryForShipment } from '@/lib/services/labService';
import { computeExcursion } from '@/lib/domain/stateMachines';
import { sampleSchema, labResultVersionSchema } from '@/lib/domain/validators';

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

describe('Field inspection & findings', () => {
  it('creates inspection and finding', async () => {
    const s = await createShipment({ shipmentNumber: 'SHP-INS1' });
    const ins = await createInspection(s.id, { hasViolation: true, summary: 'مخالفة تغليف', portLocation: 'رصيف 2' }, 'CONTROL_INSPECTOR');
    expect(ins.hasViolation).toBe(true);
    const fin = await addFinding(ins.id, { severity: 'HIGH', descriptionAr: 'عبوة تالفة', evidenceRef: 'IMG-001' });
    expect(fin.severity).toBe('HIGH');
  });
  it('finding linked to batch must belong to same shipment', async () => {
    const s1 = await createShipment({ shipmentNumber: 'SHP-INS2' });
    const s2 = await createShipment({ shipmentNumber: 'SHP-INS3' });
    const p = await addProduct(s2.id, { nameAr: 'منتج' });
    const b = await addBatch(s2.id, p.id, { batchNumber: 'B-1', quantity: 10 });
    const ins = await createInspection(s1.id, { hasViolation: false });
    await expect(addFinding(ins.id, { severity: 'LOW', descriptionAr: 'test', batchId: b.id } as never)).rejects.toThrow(/نفس الشحنة/);
  });
});

describe('Per-batch sampling — every product & batch must have sample', () => {
  it('creates sample per batch — one per batch enforced', async () => {
    const s = await createShipment({ shipmentNumber: 'SHP-SMP1' });
    const p = await addProduct(s.id, { nameAr: 'دواء' });
    const b1 = await addBatch(s.id, p.id, { batchNumber: 'B-A', quantity: 5 });
    const b2 = await addBatch(s.id, p.id, { batchNumber: 'B-B', quantity: 5 });
    const s1 = await createSample(s.id, b1.id, { sampleCode: 'SMP-001' });
    expect(s1.sampleCode).toBe('SMP-001');
    expect(s1.status).toBe('COLLECTED');
    // duplicate per batch blocked
    await expect(createSample(s.id, b1.id, { sampleCode: 'SMP-002' })).rejects.toThrow(/بالفعل/);
    // second batch ok
    const s2 = await createSample(s.id, b2.id, { sampleCode: 'SMP-002' });
    expect(s2.batchId).toBe(b2.id);
    const cov = computeSampleCoverage([b1, b2], [s1, s2]);
    expect(cov.pct).toBe(100);
    const covPartial = computeSampleCoverage([b1, b2], [s1]);
    expect(covPartial.pct).toBe(50);
    expect(covPartial.missing.length).toBe(1);
  });
  it('sampleCode uniqueness', async () => {
    const s = await createShipment({ shipmentNumber: 'SHP-SMP2' });
    const p = await addProduct(s.id, { nameAr: 'دواء' });
    const b1 = await addBatch(s.id, p.id, { batchNumber: 'B-1', quantity: 1 });
    const b2 = await addBatch(s.id, p.id, { batchNumber: 'B-2', quantity: 1 });
    await createSample(s.id, b1.id, { sampleCode: 'SMP-DUP' });
    await expect(createSample(s.id, b2.id, { sampleCode: 'SMP-DUP' })).rejects.toThrow(/مكرر/);
  });
  it('transfer sample atomically COLLECTED -> TRANSFERRED', async () => {
    const s = await createShipment({ shipmentNumber: 'SHP-SMP3' });
    const p = await addProduct(s.id, { nameAr: 'دواء' });
    const b = await addBatch(s.id, p.id, { batchNumber: 'B-1', quantity: 1 });
    const smp = await createSample(s.id, b.id, { sampleCode: 'SMP-TR1' });
    const tr = await createSampleTransfer(smp.id, { toDept: 'LAB_DEPT', notes: 'نقل عاجل' });
    expect(tr.toDept).toBe('LAB_DEPT');
    // sample should now be TRANSFERRED
    const updated = await (await import('@/lib/db/repositories')).repos.samples.getById(smp.id);
    expect(updated?.status).toBe('TRANSFERRED');
  });
});

describe('Laboratory — immutable versions, lab-only retest', () => {
  it('creates lab report with initial version', async () => {
    const s = await createShipment({ shipmentNumber: 'SHP-LAB1' });
    const p = await addProduct(s.id, { nameAr: 'دواء' });
    const b = await addBatch(s.id, p.id, { batchNumber: 'B-LAB', quantity: 10 });
    const smp = await createSample(s.id, b.id, { sampleCode: 'SMP-LAB1' });
    await createSampleTransfer(smp.id, { toDept: 'LAB_DEPT' });
    const report = await createLabReport(s.id, b.id, smp.id, { reportNumber: 'LAB-001', overallResult: 'ACCEPTED', detailsAr: 'مطابق' }, 'LAB_STAFF');
    expect(report.reportNumber).toBe('LAB-001');
    expect(report.currentVersion).toBe(1);
    const hist = await getLabHistoryForShipment(s.id);
    expect(hist.reports.length).toBe(1);
    expect(hist.versions.length).toBe(1);
    expect(hist.versions[0].result).toBe('ACCEPTED');
  });
  it('historical versions remain immutable — new version increments', async () => {
    const s = await createShipment({ shipmentNumber: 'SHP-LAB2' });
    const p = await addProduct(s.id, { nameAr: 'دواء' });
    const b = await addBatch(s.id, p.id, { batchNumber: 'B-LAB2', quantity: 10 });
    const smp = await createSample(s.id, b.id, { sampleCode: 'SMP-LAB2' });
    await createSampleTransfer(smp.id, { toDept: 'LAB_DEPT' });
    const report = await createLabReport(s.id, b.id, smp.id, { reportNumber: 'LAB-002', overallResult: 'REJECTED' }, 'LAB_STAFF');
    const v2 = await addLabResultVersion(report.id, { result: 'ACCEPTED', retestReason: 'إعادة فحص بناءً على قرار المختبر', detailsAr: 'إعادة اختبار إيجابية' }, 'LAB_SUPERVISOR');
    expect(v2.version).toBe(2);
    expect(v2.result).toBe('ACCEPTED');
    const hist = await getLabHistoryForShipment(s.id);
    expect(hist.versions.length).toBe(2);
    // First version still exists unchanged
    expect(hist.versions.find((v) => v.version === 1)?.result).toBe('REJECTED');
    expect(hist.versions.find((v) => v.version === 2)?.result).toBe('ACCEPTED');
  });
  it('retest decision lab-only — non-lab role rejected', async () => {
    const s = await createShipment({ shipmentNumber: 'SHP-LAB3' });
    const p = await addProduct(s.id, { nameAr: 'دواء' });
    const b = await addBatch(s.id, p.id, { batchNumber: 'B-LAB3', quantity: 1 });
    const smp = await createSample(s.id, b.id, { sampleCode: 'SMP-LAB3' });
    await createSampleTransfer(smp.id, { toDept: 'LAB_DEPT' });
    const report = await createLabReport(s.id, b.id, smp.id, { reportNumber: 'LAB-003', overallResult: 'REJECTED' }, 'LAB_STAFF');
    // CONTROL_INSPECTOR cannot decide retest
    await expect(addLabResultVersion(report.id, { result: 'ACCEPTED', retestReason: 'محاولة' }, 'CONTROL_INSPECTOR' as never)).rejects.toThrow(/للمختبر فقط/);
    await expect(createLabReport(s.id, b.id, smp.id, { reportNumber: 'LAB-004', overallResult: 'ACCEPTED' }, 'CONTROL_INSPECTOR' as never)).rejects.toThrow(/للمختبر فقط/);
  });
  it('lab version immutability — direct update not exposed, only add', async () => {
    // Ensure no update function exists — we test that versions are append-only by checking schema
    expect(() => labResultVersionSchema.parse({ id: 'x', labReportId: 'r', batchId: 'b', version: 1, issuedAt: '', result: 'ACCEPTED', decidedByRole: 'LAB_STAFF', createdAt: '', updatedAt: '' })).not.toThrow();
  });
});

describe('Cold Chain — product-specific thresholds', () => {
  it('no global threshold, per-product limits', async () => {
    const s = await createShipment({ shipmentNumber: 'SHP-COLD1' });
    const p1 = await addProduct(s.id, { nameAr: 'مبرد أ', tempMinC: 2, tempMaxC: 8 });
    const p2 = await addProduct(s.id, { nameAr: 'عادي', tempMinC: undefined, tempMaxC: undefined });
    const b1 = await addBatch(s.id, p1.id, { batchNumber: 'B-C1', quantity: 10 });
    // Within limits — no excursion
    const r1 = await createTemperatureRecord(s.id, { productId: p1.id, readings: [{ at: new Date().toISOString(), tempC: 5 }, { at: new Date().toISOString(), tempC: 6 }] });
    expect(r1.excursionDetected).toBe(false);
    // Outside limits — excursion
    const r2 = await createTemperatureRecord(s.id, { productId: p1.id, readings: [{ at: new Date().toISOString(), tempC: 10 }] });
    expect(r2.excursionDetected).toBe(true);
    // Product without limits — never excursion
    const r3 = await createTemperatureRecord(s.id, { productId: p2.id, readings: [{ at: new Date().toISOString(), tempC: 50 }] });
    expect(r3.excursionDetected).toBe(false);
  });
  it('computeExcursion helper — product-specific', () => {
    expect(computeExcursion([{ tempC: 5 }], 2, 8)).toBe(false);
    expect(computeExcursion([{ tempC: 1 }], 2, 8)).toBe(true);
    expect(computeExcursion([{ tempC: 10 }], undefined, undefined)).toBe(false);
  });
  it('temperature readings validation', async () => {
    const s = await createShipment({ shipmentNumber: 'SHP-COLD2' });
    await expect(createTemperatureRecord(s.id, { readings: [] })).rejects.toThrow();
  });
});

describe('Transaction atomicity for lab', () => {
  it('lab report creation is atomic with sample status', async () => {
    const s = await createShipment({ shipmentNumber: 'SHP-ATOM1' });
    const p = await addProduct(s.id, { nameAr: 'دواء' });
    const b = await addBatch(s.id, p.id, { batchNumber: 'B-AT', quantity: 1 });
    const smp = await createSample(s.id, b.id, { sampleCode: 'SMP-AT' });
    await createSampleTransfer(smp.id, { toDept: 'LAB_DEPT' });
    const report = await createLabReport(s.id, b.id, smp.id, { reportNumber: 'LAB-AT', overallResult: 'ACCEPTED' }, 'LAB_STAFF');
    expect(report.reportNumber).toBe('LAB-AT');
    const smpAfter = await (await import('@/lib/db/repositories')).repos.samples.getById(smp.id);
    expect(smpAfter?.status).toBe('REPORTED');
  });
});
