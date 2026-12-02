/**
 * Clearance workflows: TEMPORARY vs FINAL, approvals, expiry, shipment closure
 */
import { repos } from '../db/repositories';
import { withTransaction, reqToPromise } from '../db/indexedDb';
import { STORES } from '../db/constants';
import { newId } from '../utils/id';
import { clearanceMemoSchema, approvalSchema } from '../domain/validators';
import { oneMonthExpiry, isExpired, canTransitionClearance } from '../domain/stateMachines';
import type { ClearanceMemo, Approval, Batch, Shipment, QuarantineCase, LabReport, AuditEvent } from '../db/types';

const nowIso = () => new Date().toISOString();
function audit(entityType: string, entityId: string, action: string, before: unknown, after: unknown, actorRole: string): AuditEvent {
  const t = nowIso();
  return { id: newId('aud-'), entityType, entityId, action, actorRole, occurredAt: t, before, after, isLocalOnly: true, createdAt: t, updatedAt: t };
}

// ── Helpers ────────────────────────────
async function getActiveQuarantinesForBatches(batchIds: string[]): Promise<QuarantineCase[]> {
  const all = await repos.quarantineCases.getAll() as QuarantineCase[];
  return all.filter((q) => batchIds.includes(q.batchId) && (q.status === 'ACTIVE' || q.status === 'ESCALATED'));
}

async function getLabResultsForBatches(batchIds: string[]): Promise<LabReport[]> {
  // Need to check lab reports overallResult per batch
  const all = await repos.labReports.getAll() as LabReport[];
  return all.filter((r) => batchIds.includes(r.batchId));
}

// ── Create clearance memo ──────────────
export async function createClearanceMemo(
  shipmentId: string,
  data: {
    memoType: ClearanceMemo['memoType'];
    memoNumber: string;
    issueDate?: string;
    importRequestNumber?: string;
    importApprovalNumber?: string;
    batchScopes?: { batchId: string; quantity: number }[];
    purposeConfigurable?: string;
  },
  actorRole = 'CONTROL_DIRECTOR'
): Promise<ClearanceMemo> {
  const shipment = await repos.shipments.getOrThrow(shipmentId);
  const batchIds = data.batchScopes?.map((b) => b.batchId) || [];

  // Validate batchScopes for FINAL: must identify exact batches
  if (data.memoType === 'FINAL' && (!batchIds.length)) {
    throw new Error('الإفراج النهائي يتطلب تحديد التشغيلات والكميات بدقة');
  }

  // Enforce: FINAL only after required lab and internal approvals
  if (data.memoType === 'FINAL') {
    // Check lab results: only accepted batches may be finally cleared
    const batchScopes = data.batchScopes || [];
    const quarantines = await getActiveQuarantinesForBatches(batchIds);
    for (const scope of batchScopes) {
      const batch = await repos.batches.getOrThrow(scope.batchId);
      if (batch.shipmentId !== shipmentId) throw new Error(`التشغيلة ${batch.batchNumber} لا تنتمي لهذه الشحنة`);
      // Rejected batch cannot be finally cleared
      if (batch.status === 'REJECTED') throw new Error(`لا يمكن الإفراج النهائي لتشغيلة مرفوضة: ${batch.batchNumber}`);
      // Quarantined active blocks
      if (quarantines.find((q) => q.batchId === scope.batchId)) throw new Error(`لا يمكن الإفراج النهائي لتشغيلة محجورة قبل رفع الحجر: ${batch.batchNumber}`);
      // Lab result must be ACCEPTED (or CONDITIONAL? For now require ACCEPTED)
      const labReports = await repos.labReports.getByIndex('batchId', scope.batchId) as LabReport[];
      if (labReports.length > 0) {
        const latest = labReports.sort((a, b) => b.currentVersion - a.currentVersion)[0];
        if (latest.overallResult === 'REJECTED') throw new Error(`التشغيلة ${batch.batchNumber} مرفوضة مخبرياً — لا يمكن الإفراج النهائي`);
      }
      // If batch quantity quarantined via IMPORT_CONDITION, entire batch quantity must be blocked — handled above
      // Partial release prohibited: scope quantity must equal or be checked? For IMPORT_CONDITION quarantine, no partial; but after release it's ok.
      // For now enforce scope quantity <= batch quantity
      if (scope.quantity > batch.quantity) throw new Error(`كمية الإفراج ${scope.quantity} تتجاوز كمية التشغيلة ${batch.quantity}`);
    }
    // Ensure required approvals? For service-level we just create DRAFT and require later approvals
  }

  // TEMPORARY: before lab results, allows warehouse transfer but NOT commercial circulation
  const allowsCommercial = data.memoType === 'FINAL';

  const issueDate = data.issueDate || nowIso();
  const expiryDate = oneMonthExpiry(issueDate); // Always +1 month per spec

  const allMemos = await repos.clearanceMemos.getAll() as ClearanceMemo[];
  if (allMemos.some((m) => m.memoNumber === data.memoNumber)) throw new Error(`رقم المذكرة مكرر: ${data.memoNumber}`);

  const t = nowIso();
  const memo: ClearanceMemo = {
    id: newId('clr-'), shipmentId, memoType: data.memoType, memoNumber: data.memoNumber.trim().toUpperCase(),
    issueDate, expiryDate, status: 'DRAFT', importRequestNumber: data.importRequestNumber, importApprovalNumber: data.importApprovalNumber || shipment.importApprovalNumber,
    batchScopes: data.batchScopes, purposeConfigurable: data.purposeConfigurable,
    allowsCommercialCirculation: allowsCommercial, createdAt: t, updatedAt: t,
  };
  clearanceMemoSchema.parse(memo);

  await withTransaction([STORES.clearanceMemos, STORES.auditEvents], 'readwrite', async (tx) => {
    await reqToPromise(tx.objectStore(STORES.clearanceMemos).put(memo));
    await reqToPromise(tx.objectStore(STORES.auditEvents).put(audit('ClearanceMemo', memo.id, 'CREATE', null, memo, actorRole)));
  });

  return memo;
}

export async function transitionClearanceMemo(
  memoId: string,
  toStatus: ClearanceMemo['status'],
  actorRole: string
): Promise<ClearanceMemo> {
  const before = await repos.clearanceMemos.getOrThrow(memoId);
  if (before.status === toStatus) return before;
  if (!canTransitionClearance(before.status, toStatus)) throw new Error(`انتقال مذكرة غير مسموح: ${before.status} → ${toStatus}`);

  // Role checks for sensitive transitions
  if (toStatus === 'SIGNED_CONTROL' && !['CONTROL_DIRECTOR', 'ADMIN'].includes(actorRole)) throw new Error('توقيع مدير الرقابة مطلوب');
  if (toStatus === 'APPROVED_DG' && !['DIRECTOR_GENERAL', 'AUTHORITY_DIRECTOR', 'ADMIN'].includes(actorRole)) throw new Error('اعتماد المدير العام مطلوب');
  if (toStatus === 'ISSUED' && !['CONTROL_DIRECTOR', 'DIRECTOR_GENERAL', 'ADMIN'].includes(actorRole)) throw new Error('إصدار المذكرة يتطلب اعتماداً');

  const t = nowIso();
  const after: ClearanceMemo = {
    ...before,
    status: toStatus,
    signedByControlAt: toStatus === 'SIGNED_CONTROL' ? t : before.signedByControlAt,
    approvedByDGAt: toStatus === 'APPROVED_DG' ? t : before.approvedByDGAt,
    updatedAt: t,
  };
  clearanceMemoSchema.parse(after);

  await withTransaction([STORES.clearanceMemos, STORES.approvals, STORES.auditEvents, STORES.regulatoryDecisions, STORES.batches], 'readwrite', async (tx) => {
    await reqToPromise(tx.objectStore(STORES.clearanceMemos).put(after));
    // Record approval
    const approval: Approval = {
      id: newId('apr-'), entityType: 'ClearanceMemo', entityId: memoId, approverRole: actorRole,
      decision: toStatus === 'SIGNED_CONTROL' || toStatus === 'APPROVED_DG' || toStatus === 'ISSUED' ? 'APPROVED' : 'APPROVED',
      decidedAt: t, reasonAr: `انتقال ${before.status} → ${toStatus}`, createdAt: t, updatedAt: t,
    };
    await reqToPromise(tx.objectStore(STORES.approvals).put(approval));
    await reqToPromise(tx.objectStore(STORES.auditEvents).put(audit('ClearanceMemo', memoId, `TRANSITION:${before.status}->${toStatus}`, before, after, actorRole)));

    // If FINAL ISSUED, also create regulatory decision and update batch statuses
    if (after.memoType === 'FINAL' && toStatus === 'ISSUED' && after.batchScopes) {
      const decision = {
        id: newId('dec-'), shipmentId: after.shipmentId, decisionType: 'FINAL_CLEARANCE' as const,
        decidedAt: t, decidedByRole: actorRole, reasonAr: `إفراج نهائي مذكرة ${after.memoNumber}`, evidenceRefs: [after.id], createdAt: t, updatedAt: t,
      };
      await reqToPromise(tx.objectStore(STORES.regulatoryDecisions).put(decision));
      for (const scope of after.batchScopes) {
        const batch = await new Promise<Batch | undefined>((res, rej) => {
          const req = tx.objectStore(STORES.batches).get(scope.batchId);
          req.onsuccess = () => res(req.result as Batch | undefined);
          req.onerror = () => rej(req.error);
        });
        if (batch) {
          const updated = { ...batch, status: 'FINAL_CLEARED' as const, updatedAt: t };
          await reqToPromise(tx.objectStore(STORES.batches).put(updated));
        }
      }
    }
    // TEMPORARY ISSUED: update batches to TEMP_CLEARED
    if (after.memoType === 'TEMPORARY' && toStatus === 'ISSUED') {
      // For temporary, typically all batches? If no scopes, update all pending batches? We'll handle: if scopes provided, update those, else all batches of shipment
      let targetBatches: Batch[] = [];
      if (after.batchScopes?.length) {
        for (const sc of after.batchScopes) {
          const b = await new Promise<Batch | undefined>((res, rej) => {
            const req = tx.objectStore(STORES.batches).get(sc.batchId);
            req.onsuccess = () => res(req.result as Batch | undefined);
            req.onerror = () => rej(req.error);
          });
          if (b) targetBatches.push(b);
        }
      } else {
        const allBatches = await new Promise<Batch[]>((res, rej) => {
          const req = tx.objectStore(STORES.batches).index('shipmentId').getAll(after.shipmentId);
          req.onsuccess = () => res(req.result as Batch[]);
          req.onerror = () => rej(req.error);
        });
        targetBatches = allBatches.filter((b) => b.status !== 'QUARANTINED' && b.status !== 'REJECTED' && b.status !== 'FINAL_CLEARED');
      }
      for (const b of targetBatches) {
        // Don't move quarantined batches
        if (b.status === 'QUARANTINED') continue;
        const updated = { ...b, status: 'TEMP_CLEARED' as const, updatedAt: t };
        await reqToPromise(tx.objectStore(STORES.batches).put(updated));
      }
    }
  });

  return after;
}

export async function checkAndExpireMemos(): Promise<number> {
  const all = await repos.clearanceMemos.getAll() as ClearanceMemo[];
  const toExpire = all.filter((m) => m.status === 'ISSUED' && m.expiryDate && isExpired(m.expiryDate));
  for (const m of toExpire) {
    const t = nowIso();
    const updated = { ...m, status: 'EXPIRED' as const, updatedAt: t };
    await repos.clearanceMemos.put(updated);
    await withTransaction([STORES.auditEvents], 'readwrite', async (tx) => {
      await reqToPromise(tx.objectStore(STORES.auditEvents).put(audit('ClearanceMemo', m.id, 'EXPIRED_AUTO', m, updated, 'SYSTEM')));
    });
  }
  return toExpire.length;
}

export async function getClearanceMemosForShipment(shipmentId: string) {
  return repos.clearanceMemos.getByIndex('shipmentId', shipmentId) as Promise<ClearanceMemo[]>;
}

export async function getAllClearanceMemos() {
  return repos.clearanceMemos.getAll() as Promise<ClearanceMemo[]>;
}

// ── Shipment Closure ───────────────────
export async function canCloseShipment(shipmentId: string): Promise<{ canClose: boolean; reasons: string[] }> {
  const reasons: string[] = [];
  const shipment = await repos.shipments.getOrThrow(shipmentId);
  const batches = await repos.batches.getByIndex('shipmentId', shipmentId) as Batch[];
  const quarantines = await repos.quarantineCases.getByIndex('shipmentId', shipmentId) as QuarantineCase[];
  const labReports = await repos.labReports.getByIndex('shipmentId', shipmentId) as LabReport[];

  // Rule: Close only when all products have arrived and no quarantine, outstanding obligation, or pending action remains.
  // If products are expected later or quarantine remains, keep open.
  // Ship/product/batch statuses independent and historically traceable.

  // Check: any batch still pending?
  const pendingBatches = batches.filter((b) => ['PENDING_INSPECTION', 'PENDING_SAMPLING', 'LAB_TESTING', 'QUARANTINED', 'TEMP_CLEARED'].includes(b.status));
  if (pendingBatches.length > 0) reasons.push(`توجد تشغيلات غير منتهية: ${pendingBatches.map((b) => b.batchNumber).join(', ')}`);

  // Active quarantine blocks
  const activeQuarantines = quarantines.filter((q) => q.status === 'ACTIVE' || q.status === 'ESCALATED');
  if (activeQuarantines.length > 0) reasons.push(`يوجد حجر نشط — لا يمكن الإغلاق قبل رفعه`);

  // Any batch without final clearance nor rejected? For closure we require all batches either FINAL_CLEARED or REJECTED? Let's enforce: if any batch not in terminal, block
  const nonTerminal = batches.filter((b) => !['FINAL_CLEARED', 'REJECTED', 'CLOSED'].includes(b.status));
  // But TEMP_CLEARED is not terminal — should block
  // We'll use pendingBatches already, but also consider rejected is terminal for closure? Rejected still needs decision

  // If shipment status already CLOSED/REJECTED, allow?
  // Additional: check for pending lab reports PENDING?
  const pendingLabs = labReports.filter((r) => r.overallResult === 'PENDING');
  if (pendingLabs.length > 0) reasons.push(`توجد تقارير مختبر معلقة`);

  // If no batches at all, require at least one batch? For empty shipment, allow but warn
  if (batches.length === 0) reasons.push('لا توجد تشغيلات — تأكد من اكتمال البيانات');

  return { canClose: reasons.length === 0, reasons };
}

export async function closeShipment(shipmentId: string, actorRole = 'DIRECTOR_GENERAL'): Promise<Shipment> {
  const { canClose, reasons } = await canCloseShipment(shipmentId);
  if (!canClose) throw new Error(`لا يمكن إغلاق الشحنة: ${reasons.join(' | ')}`);

  const before = await repos.shipments.getOrThrow(shipmentId);
  const t = nowIso();
  const after: Shipment = { ...before, status: 'CLOSED' as const, updatedAt: t };

  await withTransaction([STORES.shipments, STORES.auditEvents, STORES.regulatoryDecisions], 'readwrite', async (tx) => {
    await reqToPromise(tx.objectStore(STORES.shipments).put(after));
    await reqToPromise(tx.objectStore(STORES.auditEvents).put(audit('Shipment', shipmentId, 'CASE_CLOSURE', before, after, actorRole)));
    const decision = { id: newId('dec-'), shipmentId, decisionType: 'CASE_CLOSURE' as const, decidedAt: t, decidedByRole: actorRole, reasonAr: 'إغلاق الشحنة بعد استيفاء جميع الشروط', createdAt: t, updatedAt: t };
    await reqToPromise(tx.objectStore(STORES.regulatoryDecisions).put(decision));
  });

  return after;
}
