/**
 * Ledger Service — immutable batch ledger, atomic balances, idempotency, reconciliation
 */
import { repos } from '@/lib/db/repositories';
import { withTransaction, reqToPromise } from '@/lib/db/indexedDb';
import { STORES } from '@/lib/db/constants';
import { newId } from '@/lib/utils/id';
import type { BatchLedgerEntry, BatchReservation, BatchBalanceProjection } from '@/lib/db/types';

const nowIso = () => new Date().toISOString();

// Integer base units — caller must pass integer quantity (e.g. quantity * 1000 for decimals)
function assertInteger(q: number, field: string) {
  if (!Number.isInteger(q) || q <= 0) throw new Error(`${field} يجب أن يكون عدد صحيح موجب — استخدم وحدات أساسية صحيحة`);
}

async function sha256Hex(s: string): Promise<string> {
  // Use Web Crypto where available, fallback simple hash for tests
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const enc = new TextEncoder().encode(s);
      const buf = await crypto.subtle.digest('SHA-256', enc);
      return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2,'0')).join('');
    }
  } catch {}
  // fallback djb2 hex
  let h = 0;
  for (let i=0;i<s.length;i++) h = Math.imul(31,h) + s.charCodeAt(i);
  return Math.abs(h).toString(16).padStart(16,'0');
}

/** Compute balances from ledger + active reservations */
export interface BatchBalances {
  batchId: string;
  finalReleased: number;
  labSamples: number;
  destroyed: number;
  reExported: number;
  netEligible: number;
  previouslyDispatched: number;
  activeReserved: number;
  availableToReserve: number;
  availableToDispatch: number;
  inTransit: number;
  received: number;
  restrictedHeld: number;
}

export async function computeBalances(batchId: string): Promise<BatchBalances> {
  const entries = await repos.batchLedgerEntries.getByIndex('batchId', batchId) as unknown as BatchLedgerEntry[];
  const reservations = await repos.batchReservations.getByIndex('batchId', batchId) as unknown as BatchReservation[];

  let finalReleased = 0, labSamples = 0, destroyed = 0, reExported = 0, dispatched = 0, receipt = 0, inTransit = 0, restricted = 0;
  for (const e of entries) {
    switch (e.entryType) {
      case 'FINAL_RELEASE': finalReleased += e.quantityDelta; break;
      case 'LAB_SAMPLE': labSamples += Math.abs(e.quantityDelta); break;
      case 'DESTROYED': destroyed += Math.abs(e.quantityDelta); break;
      case 'RE_EXPORTED': reExported += Math.abs(e.quantityDelta); break;
      case 'DISPATCHED': dispatched += Math.abs(e.quantityDelta); break;
      case 'RECEIPT': receipt += Math.abs(e.quantityDelta); break;
      default: break;
    }
  }
  const activeReserved = reservations.filter(r=> r.status==='ACTIVE').reduce((a,r)=> a + r.quantityReserved - (r.quantityDispatched||0), 0);
  const netEligible = finalReleased - labSamples - destroyed - reExported;
  const availableToReserve = netEligible - dispatched - activeReserved;
  const availableToDispatch = activeReserved; // per B4: reserved not yet dispatched
  // In-transit is dispatched - received (simplified)
  inTransit = dispatched - receipt;

  return {
    batchId, finalReleased, labSamples, destroyed, reExported, netEligible,
    previouslyDispatched: dispatched, activeReserved, availableToReserve, availableToDispatch,
    inTransit, received: receipt, restrictedHeld: restricted,
  };
}

export async function rebuildProjection(batchId: string): Promise<BatchBalanceProjection> {
  const b = await computeBalances(batchId);
  const batch = await repos.batches.getById(batchId) as unknown as { productId:string; shipmentId:string } | undefined;
  const now = nowIso();
  const proj: BatchBalanceProjection = {
    id: `proj-${batchId}`,
    batchId,
    productId: batch?.productId || 'unknown',
    shipmentId: batch?.shipmentId,
    finalReleased: b.finalReleased,
    labSamples: b.labSamples,
    destroyed: b.destroyed,
    reExported: b.reExported,
    netEligible: b.netEligible,
    previouslyDispatched: b.previouslyDispatched,
    activeReserved: b.activeReserved,
    availableToReserve: b.availableToReserve,
    availableToDispatch: b.availableToDispatch,
    inTransit: b.inTransit,
    received: b.received,
    restrictedHeld: b.restrictedHeld,
    lastRebuiltAt: now,
    ledgerHash: await sha256Hex(JSON.stringify(b)),
    createdAt: now,
    updatedAt: now,
  };
  await repos.batchBalanceProjections.put(proj as never);
  return proj;
}

/** Post immutable ledger entry — atomic, idempotent, negative check, hash-chain */
export async function postLedgerEntry(input: {
  batchId: string; productId?: string; shipmentId?: string; warehouseId?: string;
  entryType: BatchLedgerEntry['entryType']; quantityDelta: number; referenceId?: string; idempotencyKey: string;
  actorRole?: string; notes?: string;
}): Promise<BatchLedgerEntry> {
  // quantityDelta can be negative for debits, positive for credits
  if (!Number.isInteger(input.quantityDelta)) throw new Error('quantityDelta يجب أن يكون عدد صحيح (وحدات أساسية)');
  // Check idempotency first (outside tx for fast path)
  const existing = await repos.batchLedgerEntries.getByIndexSingle('idempotencyKey', input.idempotencyKey) as unknown as BatchLedgerEntry | undefined;
  if (existing) return existing;

  // Need batch existence
  const batch = await repos.batches.getById(input.batchId);
  if (!batch) throw new Error('التشغيلة غير موجودة');

  // Atomic: re-read balances inside tx before commit
  const entry = await withTransaction([STORES.batchLedgerEntries, STORES.batchReservations, STORES.batchBalanceProjections, STORES.auditEvents], 'readwrite', async (tx) => {
    // Idempotency inside tx too
    const dup = await reqToPromise<BatchLedgerEntry | undefined>(tx.objectStore(STORES.batchLedgerEntries).index('idempotencyKey').get(input.idempotencyKey) as unknown as IDBRequest<BatchLedgerEntry | undefined>);
    if (dup) return dup;

    // Compute current balances from current committed entries (read inside tx)
    const allEntries = await reqToPromise<BatchLedgerEntry[]>(tx.objectStore(STORES.batchLedgerEntries).index('batchId').getAll(input.batchId) as unknown as IDBRequest<BatchLedgerEntry[]>);
    const allReservations = await reqToPromise<BatchReservation[]>(tx.objectStore(STORES.batchReservations).index('batchId').getAll(input.batchId) as unknown as IDBRequest<BatchReservation[]>);
    // Simulate balances
    let finalReleased = 0, labSamples = 0, destroyed = 0, reExported = 0, dispatched = 0, receipt = 0;
    for (const e of allEntries) {
      if (e.entryType==='FINAL_RELEASE') finalReleased += e.quantityDelta;
      if (e.entryType==='LAB_SAMPLE') labSamples += Math.abs(e.quantityDelta);
      if (e.entryType==='DESTROYED') destroyed += Math.abs(e.quantityDelta);
      if (e.entryType==='RE_EXPORTED') reExported += Math.abs(e.quantityDelta);
      if (e.entryType==='DISPATCHED') dispatched += Math.abs(e.quantityDelta);
      if (e.entryType==='RECEIPT') receipt += Math.abs(e.quantityDelta);
    }
    const activeReserved = allReservations.filter(r=> r.status==='ACTIVE').reduce((a,r)=> a + r.quantityReserved - (r.quantityDispatched||0), 0);
    const netEligible = finalReleased - labSamples - destroyed - reExported;
    const availableToReserve = netEligible - dispatched - activeReserved;

    // Negative prevention: if this entry is a debit (LAB_SAMPLE, DESTROYED, RE_EXPORTED, DISPATCHED)
    const debitTypes: BatchLedgerEntry['entryType'][] = ['LAB_SAMPLE','DESTROYED','RE_EXPORTED','DISPATCHED'];
    if (debitTypes.includes(input.entryType)) {
      const absQty = Math.abs(input.quantityDelta);
      // For FINAL_RELEASE related debits, check netEligible
      // For DISPATCHED, check availableToReserve + activeReserved? Actually dispatch consumes reservation, not availableToReserve directly
      // Simplify: any debit that would make netEligible - dispatched - activeReserved negative is blocked
      // For LAB_SAMPLE/DESTROYED/RE_EXPORTED: check netEligible - dispatched
      // For DISPATCHED: check inTransit logic but stage5 blocks if no reservation
      if (['LAB_SAMPLE','DESTROYED','RE_EXPORTED'].includes(input.entryType)) {
        if (netEligible - absQty < 0) throw new Error(`الكمية السالبة محظورة: netEligible ${netEligible} - ${absQty} < 0`);
        if (availableToReserve - absQty < -0.0001) throw new Error(`الكمية السالبة محظورة: availableToReserve ${availableToReserve} - ${absQty} < 0`);
      }
    }

    // Hash-chain
    const last = allEntries.sort((a,b)=> a.occurredAt.localeCompare(b.occurredAt)).pop();
    const prevHash = last?.hash || '';
    const now = nowIso();
    const id = newId('led-');
    const hashBase = `${prevHash}|${input.batchId}|${input.entryType}|${input.quantityDelta}|${input.idempotencyKey}|${now}`;
    // simple sync hash for tx — use djb2 to avoid async
    let h=0; for(let i=0;i<hashBase.length;i++) h=Math.imul(31,h)+hashBase.charCodeAt(i);
    const hash = Math.abs(h).toString(16).padStart(16,'0');

    const entry: BatchLedgerEntry = {
      id,
      batchId: input.batchId,
      productId: input.productId || (batch as unknown as { productId:string }).productId,
      shipmentId: input.shipmentId || (batch as unknown as { shipmentId:string }).shipmentId,
      warehouseId: input.warehouseId,
      entryType: input.entryType,
      quantityDelta: input.quantityDelta,
      referenceId: input.referenceId,
      idempotencyKey: input.idempotencyKey,
      actorRole: input.actorRole || 'SYSTEM',
      occurredAt: now,
      prevHash,
      hash,
      notes: input.notes,
      createdAt: now,
      updatedAt: now,
    };
    await reqToPromise(tx.objectStore(STORES.batchLedgerEntries).put(entry));
    await reqToPromise(tx.objectStore(STORES.auditEvents).put({
      id: newId('aud-'), entityType:'BatchLedgerEntry', entityId: entry.id, action:`POST:${entry.entryType}`, actorRole: entry.actorRole!, occurredAt: now, before:null, after: entry, isLocalOnly:true, createdAt: now, updatedAt: now,
    }));
    return entry;
  });
  // Rebuild projection best-effort outside tx
  await rebuildProjection(input.batchId).catch(()=>{});
  return entry as BatchLedgerEntry;
}

/** Reserve quantity atomically — B5/B6 */
export async function reserveQuantity(input: {
  batchId: string; productId: string; requestId: string; lineId: string; quantity: number; actorRole?: string; idempotencyKey: string; expiresAt?: string;
}): Promise<BatchReservation> {
  assertInteger(input.quantity, 'quantity');
  // Idempotency
  const existing = await repos.batchReservations.getByIndexSingle('idempotencyKey', input.idempotencyKey) as unknown as BatchReservation | undefined;
  if (existing) return existing;

  const res = await withTransaction([STORES.batchLedgerEntries, STORES.batchReservations, STORES.batchBalanceProjections, STORES.auditEvents], 'readwrite', async (tx)=>{
    const dup = await reqToPromise<BatchReservation | undefined>(tx.objectStore(STORES.batchReservations).index('idempotencyKey').get(input.idempotencyKey) as unknown as IDBRequest<BatchReservation | undefined>);
    if (dup) return dup;

    // Recompute balances inside tx
    const allEntries = await reqToPromise<BatchLedgerEntry[]>(tx.objectStore(STORES.batchLedgerEntries).index('batchId').getAll(input.batchId) as unknown as IDBRequest<BatchLedgerEntry[]>);
    const allReservations = await reqToPromise<BatchReservation[]>(tx.objectStore(STORES.batchReservations).index('batchId').getAll(input.batchId) as unknown as IDBRequest<BatchReservation[]>);
    let finalReleased=0, labSamples=0, destroyed=0, reExported=0, dispatched=0;
    for (const e of allEntries) {
      if (e.entryType==='FINAL_RELEASE') finalReleased += e.quantityDelta;
      if (e.entryType==='LAB_SAMPLE') labSamples += Math.abs(e.quantityDelta);
      if (e.entryType==='DESTROYED') destroyed += Math.abs(e.quantityDelta);
      if (e.entryType==='RE_EXPORTED') reExported += Math.abs(e.quantityDelta);
      if (e.entryType==='DISPATCHED') dispatched += Math.abs(e.quantityDelta);
    }
    const activeReserved = allReservations.filter(r=> r.status==='ACTIVE').reduce((a,r)=> a + r.quantityReserved - (r.quantityDispatched||0), 0);
    const netEligible = finalReleased - labSamples - destroyed - reExported;
    const availableToReserve = netEligible - dispatched - activeReserved;
    if (input.quantity > availableToReserve) throw new Error(`الكمية المطلوبة ${input.quantity} تتجاوز المتاح للحجز ${availableToReserve} (netEligible ${netEligible} - dispatched ${dispatched} - activeReserved ${activeReserved})`);

    const now = nowIso();
    const reservation: BatchReservation = {
      id: newId('res-'),
      batchId: input.batchId,
      productId: input.productId,
      requestId: input.requestId,
      lineId: input.lineId,
      quantityReserved: input.quantity,
      status: 'ACTIVE',
      reservedAt: now,
      expiresAt: input.expiresAt,
      idempotencyKey: input.idempotencyKey,
      createdAt: now,
      updatedAt: now,
    };
    await reqToPromise(tx.objectStore(STORES.batchReservations).put(reservation));
    await reqToPromise(tx.objectStore(STORES.auditEvents).put({
      id: newId('aud-'), entityType:'BatchReservation', entityId: reservation.id, action:'RESERVE', actorRole: input.actorRole||'SYSTEM', occurredAt: now, before:null, after: reservation, isLocalOnly:true, createdAt: now, updatedAt: now,
    }));
    return reservation;
  });
  await rebuildProjection(input.batchId).catch(()=>{});
  return res as BatchReservation;
}

export async function releaseReservation(reservationId: string, reason: string, actorRole='SYSTEM'): Promise<BatchReservation> {
  const r = await repos.batchReservations.getById(reservationId) as unknown as BatchReservation | undefined;
  if (!r) throw new Error('الحجز غير موجود');
  if (r.status !== 'ACTIVE') throw new Error('الحجز ليس نشطاً');
  const now = nowIso();
  const updated: BatchReservation = { ...r, status:'RELEASED', updatedAt: now };
  await withTransaction([STORES.batchReservations, STORES.auditEvents], 'readwrite', async (tx)=>{
    await reqToPromise(tx.objectStore(STORES.batchReservations).put(updated));
    await reqToPromise(tx.objectStore(STORES.auditEvents).put({
      id: newId('aud-'), entityType:'BatchReservation', entityId: r.id, action:'RELEASE', actorRole, occurredAt: now, before: r, after: updated, isLocalOnly:true, createdAt: now, updatedAt: now,
    }));
  });
  await rebuildProjection(r.batchId).catch(()=>{});
  return updated;
}

/** Dispatch: convert reservation → in-transit (ledger DISPATCHED), atomic */
export async function dispatchReserved(input: {
  reservationId: string; quantity: number; actorRole?: string; idempotencyKey: string;
}): Promise<{ reservation: BatchReservation; entry: BatchLedgerEntry }> {
  assertInteger(input.quantity, 'quantity');
  // Idempotency first — before remaining check, to allow retry with same key
  const existing = await repos.batchLedgerEntries.getByIndexSingle('idempotencyKey', input.idempotencyKey) as unknown as BatchLedgerEntry | undefined;
  if (existing) {
    const res = await repos.batchReservations.getById(input.reservationId) as unknown as BatchReservation;
    return { reservation: res, entry: existing };
  }
  const reservation = await repos.batchReservations.getById(input.reservationId) as unknown as BatchReservation | undefined;
  if (!reservation) throw new Error('الحجز غير موجود');
  if (reservation.status !== 'ACTIVE') throw new Error('الحجز ليس نشطاً للإرسال');
  const remaining = reservation.quantityReserved - (reservation.quantityDispatched||0);
  if (input.quantity > remaining) throw new Error(`كمية الإرسال ${input.quantity} تتجاوز المتبقي المحجوز ${remaining}`);

  const result = await withTransaction([STORES.batchLedgerEntries, STORES.batchReservations, STORES.auditEvents], 'readwrite', async (tx)=>{
    const dup = await reqToPromise<BatchLedgerEntry | undefined>(tx.objectStore(STORES.batchLedgerEntries).index('idempotencyKey').get(input.idempotencyKey) as unknown as IDBRequest<BatchLedgerEntry | undefined>);
    if (dup) return { reservation, entry: dup };

    // Re-read reservation inside tx
    const curRes = await reqToPromise<BatchReservation | undefined>(tx.objectStore(STORES.batchReservations).get(input.reservationId) as unknown as IDBRequest<BatchReservation | undefined>);
    if (!curRes || curRes.status!=='ACTIVE') throw new Error('الحجز ليس نشطاً');
    const rem = curRes.quantityReserved - (curRes.quantityDispatched||0);
    if (input.quantity > rem) throw new Error(`كمية الإرسال تتجاوز المتبقي ${rem}`);

    // Create ledger DISPATCHED
    const now = nowIso();
    // hash-chain
    const allEntries = await reqToPromise<BatchLedgerEntry[]>(tx.objectStore(STORES.batchLedgerEntries).index('batchId').getAll(curRes.batchId) as unknown as IDBRequest<BatchLedgerEntry[]>);
    const last = allEntries.sort((a,b)=> a.occurredAt.localeCompare(b.occurredAt)).pop();
    const prevHash = last?.hash || '';
    let h=0; const hashBase=`${prevHash}|${curRes.batchId}|DISPATCHED|${-input.quantity}|${input.idempotencyKey}|${now}`;
    for(let i=0;i<hashBase.length;i++) h=Math.imul(31,h)+hashBase.charCodeAt(i);
    const hash = Math.abs(h).toString(16).padStart(16,'0');
    const entry: BatchLedgerEntry = {
      id: newId('led-'), batchId: curRes.batchId, productId: curRes.productId,
      entryType:'DISPATCHED', quantityDelta: -input.quantity, referenceId: curRes.requestId,
      idempotencyKey: input.idempotencyKey, actorRole: input.actorRole||'SYSTEM', occurredAt: now, prevHash, hash,
      createdAt: now, updatedAt: now,
    };
    await reqToPromise(tx.objectStore(STORES.batchLedgerEntries).put(entry));

    // Update reservation dispatched qty
    const updated: BatchReservation = { ...curRes, quantityDispatched: (curRes.quantityDispatched||0) + input.quantity, status: (curRes.quantityDispatched||0) + input.quantity >= curRes.quantityReserved ? 'DISPATCHED' : 'ACTIVE', updatedAt: now };
    await reqToPromise(tx.objectStore(STORES.batchReservations).put(updated));

    await reqToPromise(tx.objectStore(STORES.auditEvents).put({
      id: newId('aud-'), entityType:'BatchLedgerEntry', entityId: entry.id, action:'DISPATCH', actorRole: input.actorRole||'SYSTEM', occurredAt: now, before: curRes, after: { entry, reservation: updated }, isLocalOnly:true, createdAt: now, updatedAt: now,
    }));
    return { reservation: updated, entry };
  });
  await rebuildProjection(reservation.batchId).catch(()=>{});
  return result as { reservation: BatchReservation; entry: BatchLedgerEntry };
}

/** Receipt: move in-transit → received (RECEIPT entry, no double credit) */
export async function receiveInTransit(input: {
  batchId: string; quantity: number; actorRole?: string; idempotencyKey: string; referenceId?: string;
}): Promise<BatchLedgerEntry> {
  assertInteger(input.quantity, 'quantity');
  const existing = await repos.batchLedgerEntries.getByIndexSingle('idempotencyKey', input.idempotencyKey) as unknown as BatchLedgerEntry | undefined;
  if (existing) return existing;
  // For stage5, simple receipt ledger entry
  const batch = await repos.batches.getById(input.batchId);
  if (!batch) throw new Error('التشغيلة غير موجودة');
  const entry = await postLedgerEntry({
    batchId: input.batchId,
    productId: (batch as unknown as { productId:string }).productId,
    shipmentId: (batch as unknown as { shipmentId:string }).shipmentId,
    entryType:'RECEIPT',
    quantityDelta: Math.abs(input.quantity), // positive, but not double credit — projection handles it
    referenceId: input.referenceId,
    idempotencyKey: input.idempotencyKey,
    actorRole: input.actorRole,
    notes:'استلام في المستودع الوجهة',
  });
  return entry;
}

/** Reversal — never edit, create linked REVERSAL */
export async function reverseEntry(originalEntryId: string, reason: string, actorRole='SYSTEM', idempotencyKey?: string): Promise<BatchLedgerEntry> {
  const orig = await repos.batchLedgerEntries.getById(originalEntryId) as unknown as BatchLedgerEntry | undefined;
  if (!orig) throw new Error('القيد الأصلي غير موجود');
  const key = idempotencyKey || `rev-${originalEntryId}-${Date.now()}`;
  const existing = await repos.batchLedgerEntries.getByIndexSingle('idempotencyKey', key) as unknown as BatchLedgerEntry | undefined;
  if (existing) return existing;
  const rev = await postLedgerEntry({
    batchId: orig.batchId,
    productId: orig.productId,
    shipmentId: orig.shipmentId,
    entryType:'REVERSAL',
    quantityDelta: -orig.quantityDelta, // reverse
    referenceId: orig.id,
    idempotencyKey: key,
    actorRole,
    notes:`عكس قيد ${orig.id}: ${reason}`,
  });
  // Link
  (rev as unknown as { reversalOfEntryId: string }).reversalOfEntryId = orig.id;
  await repos.batchLedgerEntries.put(rev as never);
  return rev;
}

export async function getLedgerForBatch(batchId: string): Promise<BatchLedgerEntry[]> {
  const entries = await repos.batchLedgerEntries.getByIndex('batchId', batchId) as unknown as BatchLedgerEntry[];
  return entries.sort((a,b)=> a.occurredAt.localeCompare(b.occurredAt));
}

export async function reconcileBatch(batchId: string): Promise<{ ok:boolean; computed: BatchBalances; projection?: BatchBalanceProjection; mismatches:string[] }> {
  const computed = await computeBalances(batchId);
  const proj = await repos.batchBalanceProjections.getByIndexSingle('batchId', batchId) as unknown as BatchBalanceProjection | undefined;
  const mismatches: string[] = [];
  if (proj) {
    if (proj.netEligible !== computed.netEligible) mismatches.push(`netEligible proj ${proj.netEligible} vs computed ${computed.netEligible}`);
    if (proj.availableToReserve !== computed.availableToReserve) mismatches.push(`availableToReserve proj ${proj.availableToReserve} vs computed ${computed.availableToReserve}`);
  }
  return { ok: mismatches.length===0, computed, projection: proj || undefined, mismatches };
}
