import { describe, it, expect, beforeEach, beforeAll, afterAll } from 'vitest';
import 'fake-indexeddb/auto';
import { openDB, deleteDB } from '@/lib/db/indexedDb';
import { STORE_LIST } from '@/lib/db/constants';
import { repos } from '@/lib/db/repositories';
import { postLedgerEntry, computeBalances, reserveQuantity, releaseReservation, dispatchReserved, receiveInTransit, reverseEntry, reconcileBatch } from '@/lib/services/ledgerService';
import { createTransportRequest, addRequestLine, validateRequest, transitionRequest } from '@/lib/services/transportRequestService';
import { createGovernorate, createWarehouse } from '@/lib/services/transportRequestService';

function nowIso(){ return new Date().toISOString(); }

async function seedShipmentProductBatch(qty=1000): Promise<{ shipmentId:string; productId:string; batchId:string }> {
  const shipmentId = `shp-${Math.random().toString(36).slice(2,6)}`;
  const productId = `prd-${Math.random().toString(36).slice(2,6)}`;
  const batchId = `bat-${Math.random().toString(36).slice(2,6)}`;
  const t = nowIso();
  await repos.shipments.put({ id: shipmentId, shipmentNumber: `SHP-TEST-${shipmentId}`, status:'DRAFT', createdAt:t, updatedAt:t } as never);
  await repos.products.put({ id: productId, shipmentId, nameAr:'منتج اختبار', createdAt:t, updatedAt:t } as never);
  await repos.batches.put({ id: batchId, shipmentId, productId, batchNumber:`B-${batchId}`, quantity: qty, status:'FINAL_CLEARED', createdAt:t, updatedAt:t } as never);
  return { shipmentId, productId, batchId };
}

async function seedMasters(): Promise<{ govA:string; govB:string; whA:string; whB:string }> {
  const gA = await createGovernorate({ code:`GOV-A-${Math.random().toString(36).slice(2,4).toUpperCase()}`, nameAr:'عدن' });
  const gB = await createGovernorate({ code:`GOV-B-${Math.random().toString(36).slice(2,4).toUpperCase()}`, nameAr:'صنعاء' });
  const whA = await createWarehouse({ code:`WH-A-${Math.random().toString(36).slice(2,4)}`, nameAr:'مستودع عدن', governorateId: gA.id });
  const whB = await createWarehouse({ code:`WH-B-${Math.random().toString(36).slice(2,4)}`, nameAr:'مستودع صنعاء', governorateId: gB.id });
  return { govA: gA.id, govB: gB.id, whA: whA.id, whB: whB.id };
}

beforeAll(async()=>{ await deleteDB(); await openDB(); });
afterAll(async()=>{ await deleteDB(); });
beforeEach(async()=>{
  const db = await openDB();
  await new Promise<void>((res,rej)=>{ const tx=db.transaction(STORE_LIST,'readwrite'); tx.oncomplete=()=>res(); tx.onerror=()=>rej(tx.error); for(const s of STORE_LIST) tx.objectStore(s).clear(); });
});

describe('B4 — Quantity accounting formulas', ()=>{
  it('NetEligible = FinalReleased - LabSamples - Destroyed - ReExported', async()=>{
    const { batchId } = await seedShipmentProductBatch(1000);
    await postLedgerEntry({ batchId, entryType:'FINAL_RELEASE', quantityDelta: 1000, idempotencyKey:`fr-${batchId}` });
    await postLedgerEntry({ batchId, entryType:'LAB_SAMPLE', quantityDelta: -50, idempotencyKey:`ls-${batchId}` });
    await postLedgerEntry({ batchId, entryType:'DESTROYED', quantityDelta: -20, idempotencyKey:`ds-${batchId}` });
    await postLedgerEntry({ batchId, entryType:'RE_EXPORTED', quantityDelta: -30, idempotencyKey:`re-${batchId}` });
    const b = await computeBalances(batchId);
    expect(b.finalReleased).toBe(1000);
    expect(b.labSamples).toBe(50);
    expect(b.netEligible).toBe(900);
    expect(b.availableToReserve).toBe(900);
  });

  it('AvailableToReserve = NetEligible - PreviouslyDispatched - ActiveReserved', async()=>{
    const { batchId } = await seedShipmentProductBatch(1000);
    await postLedgerEntry({ batchId, entryType:'FINAL_RELEASE', quantityDelta:1000, idempotencyKey:`fr2-${batchId}` });
    // Reserve 200
    const masters = await seedMasters();
    const { productId } = await repos.batches.getById(batchId) as unknown as { productId:string };
    const req = await createTransportRequest({ sourceGovernorateId: masters.govA, destinationGovernorateId: masters.govB, sourceWarehouseId: masters.whA, receivingWarehouseId: masters.whB });
    const line = await addRequestLine(req.id, { productId, batchId, requestedQuantity:200, unit:'unit' });
    await transitionRequest(req.id,'SUBMITTED');
    await transitionRequest(req.id,'UNDER_VALIDATION');
    await transitionRequest(req.id,'AWAITING_APPROVAL');
    await transitionRequest(req.id,'APPROVED');
    await transitionRequest(req.id,'QUANTITY_RESERVED');
    const b = await computeBalances(batchId);
    expect(b.activeReserved).toBe(200);
    expect(b.availableToReserve).toBe(800);
    // Dispatch 100 from reservation
    const res = (await repos.batchReservations.getByIndex('requestId', req.id) as unknown as Array<{ id:string }>)[0];
    await dispatchReserved({ reservationId: res.id, quantity:100, idempotencyKey:`disp-${batchId}-1` });
    const b2 = await computeBalances(batchId);
    expect(b2.previouslyDispatched).toBe(100);
    expect(b2.activeReserved).toBe(100);
    expect(b2.availableToReserve).toBe(800); // Net 1000 - dispatched 100 - reserved 100 = 800 (same as before because dispatch converted reserved)
  });
});

describe('B5 — Integrity & transactions', ()=>{
  it('rejects negative available / negative netEligible', async()=>{
    const { batchId } = await seedShipmentProductBatch(100);
    await postLedgerEntry({ batchId, entryType:'FINAL_RELEASE', quantityDelta:100, idempotencyKey:`fr-neg-${batchId}` });
    await expect(postLedgerEntry({ batchId, entryType:'DESTROYED', quantityDelta:-200, idempotencyKey:`bad-${batchId}` })).rejects.toThrow(/السالب/);
  });

  it('idempotency prevents duplicate posting', async()=>{
    const { batchId } = await seedShipmentProductBatch(500);
    const e1 = await postLedgerEntry({ batchId, entryType:'FINAL_RELEASE', quantityDelta:500, idempotencyKey:`idem-${batchId}` });
    const e2 = await postLedgerEntry({ batchId, entryType:'FINAL_RELEASE', quantityDelta:500, idempotencyKey:`idem-${batchId}` });
    expect(e1.id).toBe(e2.id);
    const entries = await repos.batchLedgerEntries.getByIndex('batchId', batchId) as unknown as Array<unknown>;
    expect(entries.length).toBe(1);
  });

  it('integer base units — rejects float quantities', async()=>{
    const { batchId, productId } = await seedShipmentProductBatch(1000);
    const masters = await seedMasters();
    const req = await createTransportRequest({ sourceGovernorateId:masters.govA, destinationGovernorateId:masters.govB, sourceWarehouseId:masters.whA, receivingWarehouseId:masters.whB });
    await expect(addRequestLine(req.id, { productId, batchId, requestedQuantity: 1.5, unit:'unit' })).rejects.toThrow(/صحيح/);
  });

  it('concurrent reservations serialize — second fails when exceeding available', async()=>{
    const { batchId, productId } = await seedShipmentProductBatch(1000);
    await postLedgerEntry({ batchId, entryType:'FINAL_RELEASE', quantityDelta:1000, idempotencyKey:`fr-conc-${batchId}` });
    const masters = await seedMasters();
    const req1 = await createTransportRequest({ sourceGovernorateId:masters.govA, destinationGovernorateId:masters.govB, sourceWarehouseId:masters.whA, receivingWarehouseId:masters.whB });
    const req2 = await createTransportRequest({ sourceGovernorateId:masters.govA, destinationGovernorateId:masters.govB, sourceWarehouseId:masters.whA, receivingWarehouseId:masters.whB });
    await addRequestLine(req1.id, { productId, batchId, requestedQuantity:600, unit:'unit' });
    await addRequestLine(req2.id, { productId, batchId, requestedQuantity:600, unit:'unit' });
    for (const r of [req1, req2]) { await transitionRequest(r.id,'SUBMITTED'); await transitionRequest(r.id,'UNDER_VALIDATION'); await transitionRequest(r.id,'AWAITING_APPROVAL'); await transitionRequest(r.id,'APPROVED'); }
    await transitionRequest(req1.id,'QUANTITY_RESERVED'); // reserves 600, leaves 400
    await expect(transitionRequest(req2.id,'QUANTITY_RESERVED')).rejects.toThrow(/تتجاوز المتاح/);
  });

  it('reconciliation ok after ledger', async()=>{
    const { batchId } = await seedShipmentProductBatch(1000);
    await postLedgerEntry({ batchId, entryType:'FINAL_RELEASE', quantityDelta:1000, idempotencyKey:`fr-rec-${batchId}` });
    await reconcileBatch(batchId); // builds projection
    const r = await reconcileBatch(batchId);
    expect(r.ok).toBe(true);
  });
});

describe('B3 — Eligibility 8 checks', ()=>{
  it('check 2: NoFinalRelease blocks, check 7: Insufficient_Balance, check 4: Quarantined', async()=>{
    const { batchId, productId, shipmentId } = await seedShipmentProductBatch(100);
    // No FINAL_RELEASE yet
    const masters = await seedMasters();
    const req = await createTransportRequest({ sourceGovernorateId:masters.govA, destinationGovernorateId:masters.govB, sourceWarehouseId:masters.whA, receivingWarehouseId:masters.whB });
    const line = await addRequestLine(req.id, { productId, batchId, requestedQuantity:10, unit:'unit' });
    const v1 = await validateRequest(req.id);
    expect(v1.lines[0].status).toBe('NoFinalRelease');

    // Add final release, then insufficient
    await postLedgerEntry({ batchId, entryType:'FINAL_RELEASE', quantityDelta:100, idempotencyKey:`fr-elig-${batchId}` });
    // Try 200 > 100
    const req2 = await createTransportRequest({ sourceGovernorateId:masters.govA, destinationGovernorateId:masters.govB, sourceWarehouseId:masters.whA, receivingWarehouseId:masters.whB });
    const line2 = await addRequestLine(req2.id, { productId, batchId, requestedQuantity:200, unit:'unit' });
    const v2 = await validateRequest(req2.id);
    expect(v2.lines[0].status).toBe('Insufficient_Balance');

    // Quarantine blocks
    await repos.quarantineCases.put({ id:`qc-${batchId}`, shipmentId, batchId, status:'ACTIVE', source:'IMPORT_CONDITION', createdAt:nowIso(), updatedAt:nowIso() } as never);
    const req3 = await createTransportRequest({ sourceGovernorateId:masters.govA, destinationGovernorateId:masters.govB, sourceWarehouseId:masters.whA, receivingWarehouseId:masters.whB });
    await addRequestLine(req3.id, { productId, batchId, requestedQuantity:10, unit:'unit' });
    const v3 = await validateRequest(req3.id);
    expect(v3.lines[0].status).toBe('Restricted');
  });
});

describe('B6 — Reservation lifecycle', ()=>{
  it('reservation release on cancel before dispatch', async()=>{
    const { batchId, productId } = await seedShipmentProductBatch(500);
    await postLedgerEntry({ batchId, entryType:'FINAL_RELEASE', quantityDelta:500, idempotencyKey:`fr-rel-${batchId}` });
    const masters = await seedMasters();
    const req = await createTransportRequest({ sourceGovernorateId:masters.govA, destinationGovernorateId:masters.govB, sourceWarehouseId:masters.whA, receivingWarehouseId:masters.whB });
    await addRequestLine(req.id, { productId, batchId, requestedQuantity:100, unit:'unit' });
    await transitionRequest(req.id,'SUBMITTED'); await transitionRequest(req.id,'UNDER_VALIDATION'); await transitionRequest(req.id,'AWAITING_APPROVAL'); await transitionRequest(req.id,'APPROVED'); await transitionRequest(req.id,'QUANTITY_RESERVED');
    let b = await computeBalances(batchId);
    expect(b.activeReserved).toBe(100);
    await transitionRequest(req.id,'CANCELLED');
    b = await computeBalances(batchId);
    expect(b.activeReserved).toBe(0);
    expect(b.availableToReserve).toBe(500);
  });

  it('dispatch converts reservation to inTransit exactly once, idempotent', async()=>{
    const { batchId, productId } = await seedShipmentProductBatch(400);
    await postLedgerEntry({ batchId, entryType:'FINAL_RELEASE', quantityDelta:400, idempotencyKey:`fr-disp-${batchId}` });
    const masters = await seedMasters();
    const req = await createTransportRequest({ sourceGovernorateId:masters.govA, destinationGovernorateId:masters.govB, sourceWarehouseId:masters.whA, receivingWarehouseId:masters.whB });
    await addRequestLine(req.id, { productId, batchId, requestedQuantity:200, unit:'unit' });
    await transitionRequest(req.id,'SUBMITTED'); await transitionRequest(req.id,'UNDER_VALIDATION'); await transitionRequest(req.id,'AWAITING_APPROVAL'); await transitionRequest(req.id,'APPROVED'); await transitionRequest(req.id,'QUANTITY_RESERVED');
    const res = (await repos.batchReservations.getByIndex('requestId', req.id) as unknown as Array<{ id:string }>)[0];
    const r1 = await dispatchReserved({ reservationId: res.id, quantity:150, idempotencyKey:`disp-idem-${batchId}` });
    const r2 = await dispatchReserved({ reservationId: res.id, quantity:150, idempotencyKey:`disp-idem-${batchId}` });
    expect(r1.entry.id).toBe(r2.entry.id);
    const b = await computeBalances(batchId);
    expect(b.previouslyDispatched).toBe(150);
    expect(b.inTransit).toBe(150);
  });

  it('reversal preserves original', async()=>{
    const { batchId } = await seedShipmentProductBatch(300);
    const e = await postLedgerEntry({ batchId, entryType:'FINAL_RELEASE', quantityDelta:300, idempotencyKey:`fr-rev-${batchId}` });
    const rev = await reverseEntry(e.id, 'تصحيح كمية', 'ADMIN', `rev-${e.id}`);
    expect(rev.entryType).toBe('REVERSAL');
    const entries = await repos.batchLedgerEntries.getByIndex('batchId', batchId) as unknown as Array<unknown>;
    expect(entries.length).toBe(2); // original preserved
  });
});
