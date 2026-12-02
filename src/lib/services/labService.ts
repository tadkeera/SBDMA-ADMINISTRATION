/**
 * Laboratory reports, immutable versions, retest authority, cold-chain
 */
import { repos } from '../db/repositories';
import { withTransaction, reqToPromise } from '../db/indexedDb';
import { STORES } from '../db/constants';
import { newId } from '../utils/id';
import { labReportSchema, labResultVersionSchema, temperatureRecordSchema } from '../domain/validators';
import { computeExcursion } from '../domain/stateMachines';
import type { LabReport, LabResultVersion, TemperatureRecord, AuditEvent } from '../db/types';

const nowIso = () => new Date().toISOString();
function audit(entityType: string, entityId: string, action: string, before: unknown, after: unknown, actorRole: string): AuditEvent {
  const t = nowIso();
  return { id: newId('aud-'), entityType, entityId, action, actorRole, occurredAt: t, before, after, isLocalOnly: true, createdAt: t, updatedAt: t };
}

const LAB_ROLES = new Set(['LAB_STAFF', 'LAB_SUPERVISOR', 'ADMIN']);

function assertLabRole(role: string) {
  if (!LAB_ROLES.has(role)) throw new Error(`قرار إعادة الاختبار وقرارات المختبر للمختبر فقط — دورك ${role} غير مخول`);
}

// ── Lab Reports — per batch+sample ────
export async function createLabReport(
  shipmentId: string,
  batchId: string,
  sampleId: string,
  data: { reportNumber: string; overallResult: LabReport['overallResult']; issuedAt?: string; detailsAr?: string; result?: LabResultVersion['result'] },
  actorRole = 'LAB_STAFF'
): Promise<LabReport> {
  assertLabRole(actorRole);
  const shipment = await repos.shipments.getOrThrow(shipmentId);
  const batch = await repos.batches.getOrThrow(batchId);
  const sample = await repos.samples.getOrThrow(sampleId);
  if (batch.shipmentId !== shipmentId || sample.shipmentId !== shipmentId || sample.batchId !== batchId) throw new Error('عدم تطابق الشحنة/التشغيلة/العينة');
  if (sample.status !== 'TRANSFERRED' && sample.status !== 'IN_LAB' && sample.status !== 'COLLECTED') {
    // Allow if not yet reported? Must be at least TRANSFERRED
    // But for flexibility, warn? Enforce TRANSFERRED/IN_LAB
    if (sample.status === 'REPORTED' || sample.status === 'RETEST') {
      // Allow new report only if retest? For now block duplicate report for same sample
      const existingForSample = await repos.labReports.getByIndex('sampleId', sampleId);
      if (existingForSample.length > 0) throw new Error('توجد تقارير سابقة لهذه العينة — استخدم إعادة الاختبار عبر إصدار جديد');
    }
  }
  const dup = await repos.labReports.getByIndexSingle('reportNumber', data.reportNumber.trim());
  if (dup) throw new Error(`رقم التقرير مكرر: ${data.reportNumber}`);

  const t = nowIso();
  const report: LabReport = {
    id: newId('lbr-'), shipmentId, batchId, sampleId, reportNumber: data.reportNumber.trim().toUpperCase(),
    issuedAt: data.issuedAt || t, issuedByRole: actorRole, overallResult: data.overallResult, currentVersion: 1,
    createdAt: t, updatedAt: t,
  };
  labReportSchema.parse(report);

  const result: LabResultVersion = {
    id: newId('lvr-'), labReportId: report.id, batchId, version: 1, issuedAt: data.issuedAt || t,
    result: (data.result as LabResultVersion['result']) || (data.overallResult === 'ACCEPTED' ? 'ACCEPTED' : data.overallResult === 'REJECTED' ? 'REJECTED' : 'CONDITIONAL'),
    detailsAr: data.detailsAr, decidedByRole: actorRole, createdAt: t, updatedAt: t,
  };
  labResultVersionSchema.parse(result);

  await withTransaction([STORES.labReports, STORES.labResultVersions, STORES.samples, STORES.auditEvents], 'readwrite', async (tx) => {
    await reqToPromise(tx.objectStore(STORES.labReports).put(report));
    await reqToPromise(tx.objectStore(STORES.labResultVersions).put(result));
    // Sample IN_LAB or TRANSFERRED -> REPORTED
    const updatedSample = { ...sample, status: 'REPORTED' as const, updatedAt: t };
    await reqToPromise(tx.objectStore(STORES.samples).put(updatedSample));
    await reqToPromise(tx.objectStore(STORES.auditEvents).put(audit('LabReport', report.id, 'CREATE', null, report, actorRole)));
  });
  return report;
}

export async function addLabResultVersion(
  labReportId: string,
  data: { result: LabResultVersion['result']; detailsAr?: string; retestReason?: string; issuedAt?: string },
  actorRole = 'LAB_SUPERVISOR'
): Promise<LabResultVersion> {
  assertLabRole(actorRole);
  const report = await repos.labReports.getOrThrow(labReportId);
  // Only lab can decide retest — enforced by role check above
  // Find max version
  const versions = await repos.labResultVersions.getByIndex('labReportId', labReportId) as LabResultVersion[];
  const maxV = versions.reduce((m, v) => Math.max(m, v.version), 0);
  const nextVer = maxV + 1;
  const t = nowIso();
  const version: LabResultVersion = {
    id: newId('lvr-'), labReportId, batchId: report.batchId, version: nextVer, issuedAt: data.issuedAt || t,
    result: data.result, detailsAr: data.detailsAr, retestReason: data.retestReason, decidedByRole: actorRole,
    createdAt: t, updatedAt: t,
  };
  labResultVersionSchema.parse(version);

  // Report's overallResult and currentVersion must be updated but versions remain immutable (never overwrite old)
  const newOverall: LabReport['overallResult'] = data.result === 'ACCEPTED' ? 'ACCEPTED' : data.result === 'REJECTED' ? 'REJECTED' : 'CONDITIONAL';
  const updatedReport: LabReport = { ...report, overallResult: newOverall, currentVersion: nextVer, updatedAt: t };

  await withTransaction([STORES.labReports, STORES.labResultVersions, STORES.auditEvents, STORES.samples], 'readwrite', async (tx) => {
    await reqToPromise(tx.objectStore(STORES.labResultVersions).put(version));
    await reqToPromise(tx.objectStore(STORES.labReports).put(updatedReport));
    // Also update sample status if retest: keep REPORTED but note reason? Keep simple
    await reqToPromise(tx.objectStore(STORES.auditEvents).put(audit('LabResultVersion', version.id, 'CREATE_RETEST', null, version, actorRole)));
  });
  return version;
}

// Historical versions must never be mutated — enforce by not exposing update/delete. Only add.

export async function getLabHistoryForShipment(shipmentId: string) {
  const reports = await repos.labReports.getByIndex('shipmentId', shipmentId) as LabReport[];
  const allVersions = await Promise.all(reports.map((r) => repos.labResultVersions.getByIndex('labReportId', r.id) as Promise<LabResultVersion[]>));
  const flat = allVersions.flat().sort((a, b) => new Date(a.issuedAt).getTime() - new Date(b.issuedAt).getTime());
  return { reports, versions: flat };
}

// ── Cold Chain ─────────────────────────
export async function createTemperatureRecord(
  shipmentId: string,
  data: { batchId?: string; productId?: string; loggerId?: string; readings: { at: string; tempC: number }[]; reportRef?: string; recordedAt?: string },
  actorRole = 'CONTROL_INSPECTOR'
): Promise<TemperatureRecord> {
  await repos.shipments.getOrThrow(shipmentId);
  if (data.batchId) {
    const batch = await repos.batches.getOrThrow(data.batchId);
    if (batch.shipmentId !== shipmentId) throw new Error('التشغيلة لا تنتمي لهذه الشحنة');
  }
  if (data.productId) {
    const product = await repos.products.getOrThrow(data.productId);
    if (product.shipmentId !== shipmentId) throw new Error('المنتج لا ينتمي لهذه الشحنة');
  }
  // Determine product-specific limits
  let min: number | undefined, max: number | undefined;
  if (data.productId) {
    const product = await repos.products.getOrThrow(data.productId);
    min = product.tempMinC; max = product.tempMaxC;
  } else if (data.batchId) {
    const batch = await repos.batches.getOrThrow(data.batchId);
    const product = await repos.products.getOrThrow(batch.productId);
    min = product.tempMinC; max = product.tempMaxC;
  }
  const excursionDetected = computeExcursion(data.readings, min, max);

  const t = nowIso();
  const rec: TemperatureRecord = {
    id: newId('tmp-'), shipmentId, batchId: data.batchId, productId: data.productId, recordedAt: data.recordedAt || t,
    loggerId: data.loggerId, readings: data.readings, excursionDetected, reportRef: data.reportRef, reviewedByRole: undefined,
    createdAt: t, updatedAt: t,
  };
  temperatureRecordSchema.parse(rec);

  await withTransaction([STORES.temperatureRecords, STORES.auditEvents], 'readwrite', async (tx) => {
    await reqToPromise(tx.objectStore(STORES.temperatureRecords).put(rec));
    await reqToPromise(tx.objectStore(STORES.auditEvents).put(audit('TemperatureRecord', rec.id, 'CREATE', null, rec, actorRole)));
  });
  return rec;
}

export async function reviewTemperatureRecord(id: string, reviewedByRole: string): Promise<TemperatureRecord> {
  const before = await repos.temperatureRecords.getOrThrow(id);
  const after = { ...before, reviewedByRole, updatedAt: nowIso() } as TemperatureRecord;
  temperatureRecordSchema.parse(after);
  await withTransaction([STORES.temperatureRecords, STORES.auditEvents], 'readwrite', async (tx) => {
    await reqToPromise(tx.objectStore(STORES.temperatureRecords).put(after));
    await reqToPromise(tx.objectStore(STORES.auditEvents).put(audit('TemperatureRecord', id, 'REVIEW', before, after, reviewedByRole)));
  });
  return after;
}

export async function getTemperatureRecordsForShipment(shipmentId: string) {
  return repos.temperatureRecords.getByIndex('shipmentId', shipmentId) as Promise<TemperatureRecord[]>;
}
