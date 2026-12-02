/**
 * State machines — validated transitions, not scattered strings
 * Every transition must record prior/new state; caller adds audit event.
 */
import type { BatchStatus, ShipmentStatus, QuarantineStatus, ClearanceMemoStatus } from '../db/types';

// ── Batch ──────────────────────────────
const BATCH_TRANSITIONS: Record<BatchStatus, BatchStatus[]> = {
  PENDING_INSPECTION: ['PENDING_SAMPLING', 'QUARANTINED', 'REJECTED'],
  PENDING_SAMPLING: ['LAB_TESTING', 'QUARANTINED'],
  LAB_TESTING: ['FINAL_CLEARED', 'REJECTED', 'QUARANTINED'],
  QUARANTINED: ['RELEASED_FROM_QUARANTINE', 'REJECTED'],
  RELEASED_FROM_QUARANTINE: ['LAB_TESTING', 'TEMP_CLEARED', 'FINAL_CLEARED', 'PENDING_INSPECTION'],
  TEMP_CLEARED: ['FINAL_CLEARED', 'REJECTED', 'QUARANTINED'],
  FINAL_CLEARED: [], // terminal
  REJECTED: [], // terminal — needs new decision to reactivate (out of scope)
};

export function canTransitionBatch(from: BatchStatus, to: BatchStatus): boolean {
  return (BATCH_TRANSITIONS[from] ?? []).includes(to);
}

export function assertBatchTransition(from: BatchStatus, to: BatchStatus): void {
  if (!canTransitionBatch(from, to)) throw new Error(`انتقال غير مسموح للتشغيلة: ${from} → ${to}`);
}

// ── Shipment ───────────────────────────
const SHIPMENT_TRANSITIONS: Record<ShipmentStatus, ShipmentStatus[]> = {
  DRAFT: ['DOCUMENTS_RECEIVED'],
  DOCUMENTS_RECEIVED: ['UNDER_INSPECTION', 'REJECTED'],
  UNDER_INSPECTION: ['LAB_TESTING', 'QUARANTINED', 'TEMP_CLEARED', 'REJECTED'],
  LAB_TESTING: ['TEMP_CLEARED', 'FINAL_CLEARED_PARTIAL', 'FINAL_CLEARED', 'QUARANTINED', 'REJECTED'],
  QUARANTINED: ['LAB_TESTING', 'UNDER_INSPECTION', 'REJECTED'],
  TEMP_CLEARED: ['FINAL_CLEARED_PARTIAL', 'FINAL_CLEARED', 'QUARANTINED', 'REJECTED'],
  FINAL_CLEARED_PARTIAL: ['FINAL_CLEARED', 'QUARANTINED', 'REJECTED', 'CLOSED'],
  FINAL_CLEARED: ['CLOSED', 'QUARANTINED'],
  REJECTED: [],
  CLOSED: [],
};

export function canTransitionShipment(from: ShipmentStatus, to: ShipmentStatus): boolean {
  return (SHIPMENT_TRANSITIONS[from] ?? []).includes(to);
}

// ── Quarantine ─────────────────────────
const QUAR_TRANSITIONS: Record<QuarantineStatus, QuarantineStatus[]> = {
  ACTIVE: ['RELEASED', 'ESCALATED'],
  ESCALATED: ['RELEASED', 'ACTIVE'],
  RELEASED: [],
};

export function canTransitionQuarantine(from: QuarantineStatus, to: QuarantineStatus): boolean {
  return (QUAR_TRANSITIONS[from] ?? []).includes(to);
}

// ── Clearance memo ─────────────────────
const CLEARANCE_TRANSITIONS: Record<ClearanceMemoStatus, ClearanceMemoStatus[]> = {
  DRAFT: ['SIGNED_CONTROL', 'SUPERSEDED'],
  SIGNED_CONTROL: ['APPROVED_DG', 'SUPERSEDED'],
  APPROVED_DG: ['ISSUED', 'SUPERSEDED'],
  ISSUED: ['EXPIRED', 'SUPERSEDED'],
  EXPIRED: ['SUPERSEDED'],
  SUPERSEDED: [],
};

export function canTransitionClearance(from: ClearanceMemoStatus, to: ClearanceMemoStatus): boolean {
  return (CLEARANCE_TRANSITIONS[from] ?? []).includes(to);
}

// ── Business invariants (enforced in service layer) ─────────────────
/** Invariant helpers — return error message if violated, else null */
export function invariantQuarantineFullQuantity(orderedQty: number, batchQty: number, source: string): string | null {
  if (source === 'IMPORT_CONDITION' && orderedQty !== batchQty) {
    return 'حجر شرط الاستيراد يحجز كامل كمية التشغيلة — لا إفراج جزئي';
  }
  return null;
}

export function invariantNoFinalClearanceIfQuarantined(isQuarantined: boolean): string | null {
  if (isQuarantined) return 'لا يمكن الإفراج النهائي لتشغيلة محجورة قبل رفع الحجر رسمياً';
  return null;
}

export function invariantNoFinalClearanceIfRejected(isRejected: boolean): string | null {
  if (isRejected) return 'لا يمكن الإفراج النهائي لتشغيلة مرفوضة';
  return null;
}

export function invariantTempIsNotCommercial(): string {
  return 'الإفراج المؤقت لا يُصرّح بالتداول التجاري — يسمح بالنقل للمستودع فقط';
}

export function oneMonthExpiry(issueDateIso: string): string {
  const d = new Date(issueDateIso);
  d.setMonth(d.getMonth() + 1);
  return d.toISOString();
}

export function isExpired(expiryIso: string | undefined, nowIso = new Date().toISOString()): boolean {
  if (!expiryIso) return false;
  return new Date(expiryIso).getTime() < new Date(nowIso).getTime();
}
