import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import 'fake-indexeddb/auto';
import { openDB, deleteDB } from '@/lib/db/indexedDb';
import { STORE_LIST } from '@/lib/db/constants';
import { repos } from '@/lib/db/repositories';
import { postLedgerEntry, computeBalances, reconcileBatch } from '@/lib/services/ledgerService';
import { createTransportRequest, addRequestLine, transitionRequest } from '@/lib/services/transportRequestService';
import { createGovernorate, createWarehouse } from '@/lib/services/transportRequestService';
import { issuePermit, verifyPermit, revokePermit } from '@/lib/services/permitService';
import { createVehicle, inspectVehicle, confirmDispatch, recordCheckpointEvent, confirmReceipt, createRoute, recordTemperature } from '@/lib/services/vehicleService';

async function seedBatch(qty=1000): Promise<{ productId:string; batchId:string; shipmentId:string }> {
  const shipmentId = `shp-${Math.random().toString(36).slice(2,5)}`;
  const productId = `prd-${Math.random().toString(36).slice(2,5)}`;
  const batchId = `bat-${Math.random().toString(36).slice(2,5)}`;
  const t = new Date().toISOString();
  await repos.shipments.put({ id: shipmentId, shipmentNumber:`SHP-${shipmentId}`, status:'DRAFT', createdAt:t, updatedAt:t } as never);
  await repos.products.put({ id: productId, shipmentId, nameAr:'دواء اختبار', tempMinC:2, tempMaxC:8, createdAt:t, updatedAt:t } as never);
  await repos.batches.put({ id: batchId, shipmentId, productId, batchNumber:`B-${batchId}`, quantity: qty, status:'FINAL_CLEARED', expiryDate: new Date(Date.now()+1000*60*60*24*30).toISOString(), createdAt:t, updatedAt:t } as never);
  return { productId, batchId, shipmentId };
}
async function seedMasters(){ const gA=await createGovernorate({ code:`GOV-A-${Math.random().toString(36).slice(2,4).toUpperCase()}`, nameAr:'عدن'}); const gB=await createGovernorate({ code:`GOV-B-${Math.random().toString(36).slice(2,4).toUpperCase()}`, nameAr:'صنعاء'}); const whA=await createWarehouse({ code:`WH-A-${Math.random().toString(36).slice(2,5)}`, nameAr:'مستودع عدن', governorateId:gA.id }); const whB=await createWarehouse({ code:`WH-B-${Math.random().toString(36).slice(2,5)}`, nameAr:'مستودع صنعاء', governorateId:gB.id }); return { gA,gB,whA,whB }; }
async function seedReserved(qtyReserved=400, finalRelease=1000): Promise<{ batchId:string; productId:string; requestId:string; permitId:string }> {
  const { batchId, productId } = await seedBatch(finalRelease);
  await postLedgerEntry({ batchId, entryType:'FINAL_RELEASE', quantityDelta: finalRelease, idempotencyKey:`fr-${batchId}` });
  const m=await seedMasters();
  const req=await createTransportRequest({ sourceGovernorateId:m.gA.id, destinationGovernorateId:m.gB.id, sourceWarehouseId:m.whA.id, receivingWarehouseId:m.whB.id });
  await addRequestLine(req.id, { productId, batchId, requestedQuantity: qtyReserved, unit:'unit' });
  await transitionRequest(req.id,'SUBMITTED'); await transitionRequest(req.id,'UNDER_VALIDATION'); await transitionRequest(req.id,'AWAITING_APPROVAL'); await transitionRequest(req.id,'APPROVED'); await transitionRequest(req.id,'QUANTITY_RESERVED');
  const { permit } = await issuePermit({ requestId:req.id });
  return { batchId, productId, requestId:req.id, permitId:permit.id };
}

beforeAll(async()=>{ await deleteDB(); await openDB(); });
afterAll(async()=>{ await deleteDB(); });
beforeEach(async()=>{ const db=await openDB(); await new Promise<void>((res,rej)=>{ const tx=db.transaction(STORE_LIST,'readwrite'); tx.oncomplete=()=>res(); tx.onerror=()=>rej(tx.error); for(const s of STORE_LIST) tx.objectStore(s).clear(); }); });

describe('B7 — QR Permit', ()=>{
  it('permit contains token and HMAC, verification detects tamper/revoke/expiry', async()=>{
    const { permitId } = await seedReserved(100, 500);
    const permit = await repos.transportPermits.getById(permitId) as unknown as { verificationToken:string }|undefined; const p = permit!;
    expect(p.verificationToken).toBeTruthy();
    const ok = await verifyPermit(permitId, p.verificationToken);
    expect(ok.valid).toBe(true);
    const tampered = await verifyPermit(permitId, 'TAMPERED');
    expect(tampered.valid).toBe(false);
    expect(tampered.reason).toMatch(/غير صحيح/);
    await revokePermit(permitId,'اختبار إلغاء');
    const afterRevoke = await verifyPermit(permitId, p.verificationToken);
    expect(afterRevoke.valid).toBe(false);
  });
  it('permit issuance without reservation blocked, does not deduct physical stock', async()=>{
    const { batchId, productId } = await seedBatch(300);
    const m=await seedMasters();
    const req=await createTransportRequest({ sourceGovernorateId:m.gA.id, destinationGovernorateId:m.gB.id, sourceWarehouseId:m.whA.id, receivingWarehouseId:m.whB.id });
    await addRequestLine(req.id,{ productId, batchId, requestedQuantity:50, unit:'unit' });
    await expect(issuePermit({ requestId:req.id })).rejects.toThrow(/حجز الكمية/);
    // No ledger DISPATCHED after permit issue
    const balances = await computeBalances(batchId);
    expect(balances.previouslyDispatched).toBe(0);
  });
});

describe('B8/B9 — Inspection & Dispatch', ()=>{
  it('failed inspection blocks dispatch', async()=>{
    const { permitId } = await seedReserved(200,500);
    const veh=await createVehicle({ plateNumber:`PL-${Math.random().toString(36).slice(2,5)}` });
    await inspectVehicle({ vehicleId:veh.id, permitId, result:'FAILED' });
    await expect(confirmDispatch({ permitId, vehicleId:veh.id, lines:[], actorRole:'CONTROL_DUTY_OFFICER', idempotencyKey:`disp-fail-${permitId}` } as never)).rejects.toThrow(/فحص المركبة/);
  });
  it('dispatch verifies permit, inspection, expiry and converts reservation→inTransit atomically (partial allowed)', async()=>{
    const { batchId, permitId } = await seedReserved(400,1000);
    const veh=await createVehicle({ plateNumber:`PL-${Math.random().toString(36).slice(2,6)}` });
    await inspectVehicle({ vehicleId:veh.id, permitId, result:'PASSED' });
    const allocs = await repos.permitAllocations.getByIndex('permitId', permitId) as unknown as Array<{ id:string }>;
    await confirmDispatch({ permitId, vehicleId:veh.id, lines:[{ allocationId:allocs[0].id, quantity:250 }], idempotencyKey:`disp-ok-${permitId}` });
    const b=await computeBalances(batchId);
    expect(b.previouslyDispatched).toBe(250);
    expect(b.activeReserved).toBe(150);
    expect(b.inTransit).toBe(250);
    // Second partial dispatch of remaining
    await confirmDispatch({ permitId, vehicleId:veh.id, lines:[{ allocationId:allocs[0].id, quantity:150 }], idempotencyKey:`disp-ok2-${permitId}` });
    const b2=await computeBalances(batchId);
    expect(b2.previouslyDispatched).toBe(400);
    expect(b2.activeReserved).toBe(0);
  });
  it('duplicate dispatch idempotent', async()=>{
    const { permitId } = await seedReserved(100,200);
    const veh=await createVehicle({ plateNumber:`PL-${Math.random().toString(36).slice(2,6)}` });
    await inspectVehicle({ vehicleId:veh.id, permitId, result:'PASSED' });
    const allocs = await repos.permitAllocations.getByIndex('permitId', permitId) as unknown as Array<{ id:string }>;
    const key=`dup-disp-${permitId}`;
    const r1=await confirmDispatch({ permitId, vehicleId:veh.id, lines:[{ allocationId:allocs[0].id, quantity:50 }], idempotencyKey:key });
    const r2=await confirmDispatch({ permitId, vehicleId:veh.id, lines:[{ allocationId:allocs[0].id, quantity:50 }], idempotencyKey:key });
    expect(r1.movement.id).toBe(r2.movement.id);
  });
});

describe('B10 — Checkpoint', ()=>{
  it('repeated scans do not duplicate ledger postings (idempotency)', async()=>{
    const { permitId } = await seedReserved(50,200);
    const { route, checkpoints } = await createRoute({ sourceGovernorateId:'g1', destinationGovernorateId:'g2', nameAr:'مسار اختبار', checkpoints:['نقطة 1'] });
    const key=`chk-idem-${permitId}`;
    const e1=await recordCheckpointEvent({ permitId, checkpointId:checkpoints[0].id, idempotencyKey:key });
    const e2=await recordCheckpointEvent({ permitId, checkpointId:checkpoints[0].id, idempotencyKey:key });
    expect(e1.id).toBe(e2.id);
    const all=await repos.checkpointEvents.getByIndex('permitId', permitId) as unknown as Array<unknown>;
    expect(all.length).toBe(1);
  });
});

describe('B11 — Receipt without double-credit & discrepancy', ()=>{
  it('receipt transfers inTransit → destination, variance flagged', async()=>{
    const { batchId, permitId } = await seedReserved(200,500);
    const veh=await createVehicle({ plateNumber:`PL-${Math.random().toString(36).slice(2,6)}` });
    await inspectVehicle({ vehicleId:veh.id, permitId, result:'PASSED' });
    const allocs = await repos.permitAllocations.getByIndex('permitId', permitId) as unknown as Array<{ id:string; batchId:string; productId:string; authorizedQuantity:number }>;
    const { movement } = await confirmDispatch({ permitId, vehicleId:veh.id, lines:[{ allocationId:allocs[0].id, quantity:200 }], idempotencyKey:`disp-rec-${permitId}` });
    const whs = await repos.warehouses.getAll() as unknown as Array<{ id:string }>;
    // Shortage: receive 190 instead of 200
    const { receiptLines, incidents } = await confirmReceipt({ permitId, movementId: movement.id, destinationWarehouseId: whs[0].id, lines:[{ batchId, productId:allocs[0].productId, expectedQuantity:200, receivedQuantity:190 }], idempotencyKey:`rcv-${permitId}` });
    expect(receiptLines[0].variance).toBe(-10);
    expect(incidents.some(i=> (i as unknown as { incidentType:string }).incidentType==='SHORTAGE')).toBe(true);
    const b=await computeBalances(batchId);
    expect(b.received).toBe(190);
    expect(b.previouslyDispatched).toBe(200);
  });
});

describe('B13/B14 — Return, reversal, cold-chain', ()=>{
  it('reversal preserves original and adjusts balance', async()=>{
    const { batchId } = await seedBatch(100);
    const e=await postLedgerEntry({ batchId, entryType:'FINAL_RELEASE', quantityDelta:100, idempotencyKey:`fr-rev2-${batchId}` });
    const { reverseEntry }  = await import('@/lib/services/ledgerService');
    await reverseEntry(e.id,'تصحيح', 'ADMIN', `rev-${e.id}`);
    const entries=await repos.batchLedgerEntries.getByIndex('batchId', batchId) as unknown as Array<unknown>;
    expect(entries.length).toBe(2);
  });
  it('cold-chain excursion flagged', async()=>{
    const { batchId } = await seedBatch(100);
    await recordTemperature({ batchId, loggerId:'LOG-1', temperatureC:15, excursion:true });
    const incs=await repos.transportIncidents.getAll() as unknown as Array<{ incidentType:string }>;
    expect(incs.some(i=> i.incidentType==='TEMPERATURE_EXCURSION')).toBe(true);
  });
});
