/**
 * Inspection, Findings, Samples, SampleTransfers — atomic, validated, audited
 */
import { repos } from '../db/repositories';
import { withTransaction, reqToPromise } from '../db/indexedDb';
import { STORES } from '../db/constants';
import { newId } from '../utils/id';
import { inspectionSchema, inspectionFindingSchema, sampleSchema, sampleTransferSchema } from '../domain/validators';
import { canTransitionSample } from '../domain/stateMachines';
import type { Inspection, InspectionFinding, Sample, SampleTransfer, AuditEvent } from '../db/types';

const nowIso = () => new Date().toISOString();
function audit(entityType: string, entityId: string, action: string, before: unknown, after: unknown, actorRole: string): AuditEvent {
  const t = nowIso();
  return { id: newId('aud-'), entityType, entityId, action, actorRole, occurredAt: t, before, after, isLocalOnly: true, createdAt: t, updatedAt: t };
}

// ── Inspections ────────────────────────
export async function createInspection(
  shipmentId: string,
  data: { batchId?: string; inspectorRole?: string; portLocation?: string; summary?: string; hasViolation: boolean; inspectedAt?: string },
  actorRole = 'CONTROL_INSPECTOR'
): Promise<Inspection> {
  await repos.shipments.getOrThrow(shipmentId);
  if (data.batchId) {
    const batch = await repos.batches.getOrThrow(data.batchId);
    if (batch.shipmentId !== shipmentId) throw new Error('التشغيلة لا تنتمي لهذه الشحنة');
  }
  const t = nowIso();
  const ins: Inspection = {
    id: newId('ins-'), shipmentId, batchId: data.batchId, inspectorRole: data.inspectorRole || actorRole,
    inspectedAt: data.inspectedAt || t, portLocation: data.portLocation, summary: data.summary, hasViolation: data.hasViolation,
    createdAt: t, updatedAt: t,
  };
  inspectionSchema.parse(ins);
  await withTransaction([STORES.inspections, STORES.auditEvents], 'readwrite', async (tx) => {
    await reqToPromise(tx.objectStore(STORES.inspections).put(ins));
    await reqToPromise(tx.objectStore(STORES.auditEvents).put(audit('Inspection', ins.id, 'CREATE', null, ins, actorRole)));
  });
  return ins;
}

export async function updateInspection(id: string, patch: Partial<Inspection>, actorRole = 'CONTROL_INSPECTOR'): Promise<Inspection> {
  const before = await repos.inspections.getOrThrow(id);
  const after = { ...before, ...patch, updatedAt: nowIso() } as Inspection;
  inspectionSchema.parse(after);
  await withTransaction([STORES.inspections, STORES.auditEvents], 'readwrite', async (tx) => {
    await reqToPromise(tx.objectStore(STORES.inspections).put(after));
    await reqToPromise(tx.objectStore(STORES.auditEvents).put(audit('Inspection', id, 'UPDATE', before, after, actorRole)));
  });
  return after;
}

export async function deleteInspection(id: string, actorRole = 'CONTROL_INSPECTOR'): Promise<void> {
  const before = await repos.inspections.getOrThrow(id);
  // Prevent delete if has findings? For now allow but also delete findings? Better block.
  const findings = await repos.inspectionFindings.getByIndex('inspectionId', id);
  if (findings.length > 0) throw new Error('لا يمكن حذف محضر تفتيش يحتوي على ملاحظات — احذف الملاحظات أولاً');
  await withTransaction([STORES.inspections, STORES.auditEvents], 'readwrite', async (tx) => {
    await reqToPromise(tx.objectStore(STORES.inspections).delete(id));
    await reqToPromise(tx.objectStore(STORES.auditEvents).put(audit('Inspection', id, 'DELETE', before, null, actorRole)));
  });
}

// ── Findings ───────────────────────────
export async function addFinding(
  inspectionId: string,
  data: { batchId?: string; severity: InspectionFinding['severity']; descriptionAr: string; evidenceRef?: string },
  actorRole = 'CONTROL_INSPECTOR'
): Promise<InspectionFinding> {
  const inspection = await repos.inspections.getOrThrow(inspectionId);
  if (data.batchId) {
    const batch = await repos.batches.getOrThrow(data.batchId);
    if (batch.shipmentId !== inspection.shipmentId) throw new Error('التشغيلة لا تنتمي لنفس الشحنة');
  }
  const t = nowIso();
  const finding: InspectionFinding = {
    id: newId('fin-'), inspectionId, batchId: data.batchId, severity: data.severity, descriptionAr: data.descriptionAr.trim(), evidenceRef: data.evidenceRef,
    createdAt: t, updatedAt: t,
  };
  inspectionFindingSchema.parse(finding);
  await withTransaction([STORES.inspectionFindings, STORES.auditEvents], 'readwrite', async (tx) => {
    await reqToPromise(tx.objectStore(STORES.inspectionFindings).put(finding));
    await reqToPromise(tx.objectStore(STORES.auditEvents).put(audit('InspectionFinding', finding.id, 'CREATE', null, finding, actorRole)));
  });
  return finding;
}

export async function deleteFinding(id: string, actorRole = 'CONTROL_INSPECTOR'): Promise<void> {
  const before = await repos.inspectionFindings.getOrThrow(id);
  await withTransaction([STORES.inspectionFindings, STORES.auditEvents], 'readwrite', async (tx) => {
    await reqToPromise(tx.objectStore(STORES.inspectionFindings).delete(id));
    await reqToPromise(tx.objectStore(STORES.auditEvents).put(audit('InspectionFinding', id, 'DELETE', before, null, actorRole)));
  });
}

// ── Samples — per product+batch required ──
export async function createSample(
  shipmentId: string,
  batchId: string,
  data: { sampleCode: string; collectedAt?: string; collectedByRole?: string },
  actorRole = 'CONTROL_INSPECTOR'
): Promise<Sample> {
  const shipment = await repos.shipments.getOrThrow(shipmentId);
  const batch = await repos.batches.getOrThrow(batchId);
  if (batch.shipmentId !== shipmentId) throw new Error('التشغيلة لا تنتمي لهذه الشحنة');
  const productId = batch.productId;
  // Enforce 1 sample per batch? Prompt: every product and every batch has sample tracking — means at least 1 per batch. But allow? We'll enforce unique per batch: can't create second sample for same batch unless we allow? For strict: block second per batch. But spec may allow multiple? We'll allow but warn via unique sampleCode. Actually enforce: if sample already exists for batch, block duplicate.
  const existing = await repos.samples.getByIndex('batchId', batchId);
  if (existing.length > 0) {
    // Check if we strictly want 1 per batch: block? Let's enforce 1 per batch for traceability requirement.
    // To allow retest? Retest is on lab level, not new sample. So block duplicate sample per batch.
    throw new Error(`توجد عينة بالفعل لهذه التشغيلة ${batch.batchNumber} — عينة واحدة لكل تشغيلة`);
  }
  // Unique sampleCode
  const dupCode = await repos.samples.getByIndexSingle('sampleCode', data.sampleCode.trim());
  if (dupCode) throw new Error(`رمز العينة مكرر: ${data.sampleCode}`);
  const t = nowIso();
  const sample: Sample = {
    id: newId('smp-'), shipmentId, batchId, productId, sampleCode: data.sampleCode.trim().toUpperCase(),
    status: 'COLLECTED', collectedAt: data.collectedAt || t, collectedByRole: data.collectedByRole || actorRole,
    createdAt: t, updatedAt: t,
  };
  sampleSchema.parse(sample);
  await withTransaction([STORES.samples, STORES.auditEvents, STORES.batches], 'readwrite', async (tx) => {
    // Ensure batch exists traceability
    const batchBefore = await new Promise<unknown>((res, rej) => {
      const req = tx.objectStore(STORES.batches).get(batchId);
      req.onsuccess = () => res(req.result);
      req.onerror = () => rej(req.error);
    });
    if (!batchBefore) throw new Error('التشغيلة غير موجودة في المعاملة');
    await reqToPromise(tx.objectStore(STORES.samples).put(sample));
    await reqToPromise(tx.objectStore(STORES.auditEvents).put(audit('Sample', sample.id, 'CREATE', null, sample, actorRole)));
  });
  return sample;
}

export async function transitionSample(id: string, toStatus: Sample['status'], actorRole: string): Promise<Sample> {
  const before = await repos.samples.getOrThrow(id);
  if (before.status === toStatus) return before;
  if (!canTransitionSample(before.status as never, toStatus as never)) throw new Error(`انتقال عينة غير مسموح: ${before.status} → ${toStatus}`);
  const after = { ...before, status: toStatus, updatedAt: nowIso() } as Sample;
  sampleSchema.parse(after);
  await withTransaction([STORES.samples, STORES.auditEvents], 'readwrite', async (tx) => {
    await reqToPromise(tx.objectStore(STORES.samples).put(after));
    await reqToPromise(tx.objectStore(STORES.auditEvents).put(audit('Sample', id, `TRANSITION:${before.status}->${toStatus}`, before, after, actorRole)));
  });
  return after;
}

export async function deleteSample(id: string, actorRole = 'CONTROL_INSPECTOR'): Promise<void> {
  const before = await repos.samples.getOrThrow(id);
  // Block if has lab reports
  const reports = await repos.labReports.getByIndex('sampleId', id);
  if (reports.length > 0) throw new Error('لا يمكن حذف عينة مرتبطة بتقارير مختبرية');
  const transfers = await repos.sampleTransfers.getByIndex('sampleId', id);
  if (transfers.length > 0) throw new Error('لا يمكن حذف عينة لها سجل نقل — احذف النقل أولاً');
  await withTransaction([STORES.samples, STORES.auditEvents], 'readwrite', async (tx) => {
    await reqToPromise(tx.objectStore(STORES.samples).delete(id));
    await reqToPromise(tx.objectStore(STORES.auditEvents).put(audit('Sample', id, 'DELETE', before, null, actorRole)));
  });
}

export async function createSampleTransfer(
  sampleId: string,
  data: { toDept: string; notes?: string; transferredAt?: string },
  actorRole = 'CONTROL_INSPECTOR'
): Promise<SampleTransfer> {
  const sample = await repos.samples.getOrThrow(sampleId);
  if (sample.status !== 'COLLECTED') throw new Error(`نقل العينة مسموح فقط في حالة COLLECTED — الحالة الحالية ${sample.status}`);
  const t = nowIso();
  const tr: SampleTransfer = {
    id: newId('str-'), sampleId, transferredAt: data.transferredAt || t, fromRole: actorRole, toDept: data.toDept, notes: data.notes,
    createdAt: t, updatedAt: t,
  };
  sampleTransferSchema.parse(tr);
  await withTransaction([STORES.sampleTransfers, STORES.samples, STORES.auditEvents], 'readwrite', async (tx) => {
    await reqToPromise(tx.objectStore(STORES.sampleTransfers).put(tr));
    // Transition sample COLLECTED -> TRANSFERRED atomically
    const updatedSample = { ...sample, status: 'TRANSFERRED' as const, updatedAt: t };
    await reqToPromise(tx.objectStore(STORES.samples).put(updatedSample));
    await reqToPromise(tx.objectStore(STORES.auditEvents).put(audit('SampleTransfer', tr.id, 'CREATE', null, tr, actorRole)));
  });
  return tr;
}

export async function getInspectionsForShipment(shipmentId: string) {
  const inspections = await repos.inspections.getByIndex('shipmentId', shipmentId) as Inspection[];
  const findings = await Promise.all(inspections.map((ins) => repos.inspectionFindings.getByIndex('inspectionId', ins.id) as Promise<InspectionFinding[]>));
  const samples = await repos.samples.getByIndex('shipmentId', shipmentId) as Sample[];
  const transfers = await Promise.all(samples.map((s) => repos.sampleTransfers.getByIndex('sampleId', s.id) as Promise<SampleTransfer[]>));
  return { inspections, findings: findings.flat(), samples, transfers: transfers.flat() };
}

export function computeSampleCoverage(batches: { id: string }[], samples: { batchId: string }[]): { total: number; covered: number; missing: string[]; pct: number } {
  const total = batches.length;
  const covered = batches.filter((b) => samples.some((s) => s.batchId === b.id)).length;
  const missing = batches.filter((b) => !samples.some((s) => s.batchId === b.id)).map((b) => b.id);
  const pct = total ? Math.round((covered / total) * 100) : 100;
  return { total, covered, missing, pct };
}
