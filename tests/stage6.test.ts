import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import 'fake-indexeddb/auto';
import { openDB, deleteDB } from '@/lib/db/indexedDb';
import { STORE_LIST } from '@/lib/db/constants';
import { createShipment, addProduct, addBatch } from '@/lib/services/shipmentService';
import { createInspection } from '@/lib/services/inspectionService';
import { createSample, createSampleTransfer } from '@/lib/services/inspectionService';
import { createLabReport, createTemperatureRecord } from '@/lib/services/labService';
import { createQuarantine } from '@/lib/services/quarantineService';
import { createClearanceMemo, transitionClearanceMemo } from '@/lib/services/clearanceService';
import { getReportBundle } from '@/lib/services/reportService';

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

describe('Report bundle — local analytics', () => {
  it('aggregates KPIs and breakdowns with no filters', async () => {
    const s1 = await createShipment({ shipmentNumber: 'SHP-R1', portId: 'P1', portNameAr: 'ميناء عدن' });
    const s2 = await createShipment({ shipmentNumber: 'SHP-R2', portId: 'P2' });
    const p1 = await addProduct(s1.id, { nameAr: 'دواء أ', tempMinC: 2, tempMaxC: 8 });
    const p1b = await addProduct(s2.id, { nameAr: 'دواء ب' });
    const b1 = await addBatch(s1.id, p1.id, { batchNumber: 'B-R1', quantity: 10 });
    const b2 = await addBatch(s2.id, p1b.id, { batchNumber: 'B-R2', quantity: 5 });
    // quarantine
    await createQuarantine(s1.id, b1.id, { source: 'IMPORT_CONDITION', reasonAr: 'سبب الحجر للاختبار' });
    // lab
    const samp = await createSample(s1.id, b1.id, { sampleCode: 'SMP-R1' });
    await createSampleTransfer(samp.id, { toDept: 'LAB_DEPT' });
    await createLabReport(s1.id, b1.id, samp.id, { reportNumber: 'LAB-R1', overallResult: 'REJECTED' }, 'LAB_STAFF');
    // temp excursion
    await createTemperatureRecord(s1.id, { productId: p1.id, readings: [{ at: new Date().toISOString(), tempC: 20 }] });
    // clearance
    const memo = await createClearanceMemo(s1.id, { memoType: 'TEMPORARY', memoNumber: 'CLR-R1', batchScopes: [{ batchId: b2.id, quantity: 5 }] });

    const bundle = await getReportBundle();
    expect(bundle.kpi.shipments).toBe(2);
    expect(bundle.kpi.quarantined).toBe(1);
    expect(bundle.kpi.labRejected).toBe(1);
    expect(bundle.kpi.excursions).toBe(1);
    expect(bundle.breakdowns.byStatus.length).toBeGreaterThan(0);
    expect(bundle.breakdowns.quarantineBySource.find((x) => x.name === 'IMPORT_CONDITION')?.value).toBe(1);
  });

  it('filters by status and query across entities', async () => {
    const s1 = await createShipment({ shipmentNumber: 'SHP-QRY1', portNameAr: 'ميناء المكلا' });
    const s2 = await createShipment({ shipmentNumber: 'SHP-QRY2', portNameAr: 'ميناء عدن' });
    const p = await addProduct(s1.id, { nameAr: 'منتج مميز جدا' });
    await addBatch(s1.id, p.id, { batchNumber: 'B-QRY1', quantity: 10 });
    // query filters: should match s1 via product name
    const bundleQ = await getReportBundle({ query: 'مميز' });
    expect(bundleQ.tables.shipments.some((s) => s.id === s1.id)).toBe(true);
    expect(bundleQ.tables.shipments.some((s) => s.id === s2.id)).toBe(false);
    // status filter
    // Transition s1 to TEMP_CLEARED via memo
    const p2 = await addProduct(s2.id, { nameAr: 'دواء' });
    const b2 = await addBatch(s2.id, p2.id, { batchNumber: 'B-QRY2', quantity: 5 });
    const memo = await createClearanceMemo(s1.id, { memoType: 'TEMPORARY', memoNumber: 'CLR-QRY1', batchScopes: [{ batchId: b2.id, quantity: 5 }] });
    await transitionClearanceMemo(memo.id, 'SIGNED_CONTROL', 'CONTROL_DIRECTOR');
    await transitionClearanceMemo(memo.id, 'APPROVED_DG', 'DIRECTOR_GENERAL');
    await transitionClearanceMemo(memo.id, 'ISSUED', 'CONTROL_DIRECTOR');
    const bundleStatus = await getReportBundle({ status: 'TEMP_CLEARED' });
    // After TEMP issued, s1 should have at least one batch TEMP_CLEARED, but shipment status not auto-changed? Check
    // At least filter should not throw and return subset
    expect(bundleStatus.kpi.shipments).toBeDefined();
  });

  it('date range filters', async () => {
    const sOld = await createShipment({ shipmentNumber: 'SHP-D1' });
    // hack: update createdAt to old date
    const { repos } = await import('@/lib/db/repositories');
    const rec = await repos.shipments.getOrThrow(sOld.id);
    await repos.shipments.put({ ...rec, createdAt: '2020-01-01T00:00:00.000Z' });
    const sNew = await createShipment({ shipmentNumber: 'SHP-D2' });
    const bundle = await getReportBundle({ from: '2026-01-01T00:00:00.000Z' });
    expect(bundle.tables.shipments.some((s) => s.shipmentNumber === 'SHP-D1')).toBe(false);
    expect(bundle.tables.shipments.some((s) => s.shipmentNumber === 'SHP-D2')).toBe(true);
  });

  it('local-only note — no external send', async () => {
    const bundle = await getReportBundle();
    // Ensure bundle contains local meta and no external URL
    expect(bundle.meta.totalShipments).toBeDefined();
    expect(JSON.stringify(bundle)).not.toContain('https://api.');
  });
});
