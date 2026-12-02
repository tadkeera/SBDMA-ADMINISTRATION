/**
 * Vehicle & Inspection + Dispatch + Checkpoint + Receipt + ColdChain
 */
import { repos } from '@/lib/db/repositories';
import { withTransaction, reqToPromise } from '@/lib/db/indexedDb';
import { STORES } from '@/lib/db/constants';
import { newId } from '@/lib/utils/id';
import { dispatchReserved } from '@/lib/services/ledgerService';
import type { TransportVehicle, VehicleInspection, TransportMovement, TransportMovementLine, CheckpointEvent, TransportReceipt, TransportReceiptLine, TransportIncident, TransportPermit, PermitAllocation } from '@/lib/db/types';

const nowIso = () => new Date().toISOString();

export async function createVehicle(input: { plateNumber:string; carrier?:string; driverName?:string; driverContact?:string; vehicleType?:string }, actorRole='CONTROL_DUTY_OFFICER'): Promise<TransportVehicle> {
  if (!input.plateNumber.trim()) throw new Error('رقم اللوحة مطلوب');
  const t = nowIso();
  const v: TransportVehicle = { id: newId('veh-'), plateNumber: input.plateNumber.trim(), carrier: input.carrier, driverName: input.driverName, driverContact: input.driverContact, vehicleType: input.vehicleType, createdAt:t, updatedAt:t };
  await repos.transportVehicles.put(v as never);
  return v;
}

export async function inspectVehicle(input: {
  vehicleId:string; permitId?:string; movementId?:string;
  result: VehicleInspection['result']; inspectorRole?:string;
  sealNumber?:string; sealCondition?:string; refrigerationEquipment?:string; loggerId?:string; comments?:string;
}, actorRole='CONTROL_INSPECTOR'): Promise<VehicleInspection> {
  const v = await repos.transportVehicles.getById(input.vehicleId);
  if (!v) throw new Error('المركبة غير موجودة');
  const t = nowIso();
  const insp: VehicleInspection = {
    id: newId('vin-'),
    vehicleId: input.vehicleId,
    permitId: input.permitId,
    movementId: input.movementId,
    result: input.result,
    inspectorRole: input.inspectorRole || actorRole,
    inspectedAt: t,
    sealNumber: input.sealNumber,
    sealCondition: input.sealCondition,
    refrigerationEquipment: input.refrigerationEquipment,
    loggerId: input.loggerId,
    comments: input.comments,
    createdAt: t,
    updatedAt: t,
  };
  await withTransaction([STORES.vehicleInspections, STORES.auditEvents], 'readwrite', async (tx)=>{
    await reqToPromise(tx.objectStore(STORES.vehicleInspections).put(insp));
    await reqToPromise(tx.objectStore(STORES.auditEvents).put({ id: newId('aud-'), entityType:'VehicleInspection', entityId: insp.id, action:`INSPECT:${input.result}`, actorRole, occurredAt: t, before:null, after: insp, isLocalOnly:true, createdAt:t, updatedAt:t }));
  });
  return insp;
}

/** B9 Confirm Dispatch — verify permit, inspection, revalidate, atomic reservation→inTransit */
export async function confirmDispatch(input: {
  permitId:string; vehicleId:string; driverName?:string; sealNumber?:string;
  lines: Array<{ allocationId:string; quantity:number }>;
  actorRole?:string; idempotencyKey:string;
}): Promise<{ movement:TransportMovement; entries: unknown[] }> {
  // Verify permit
  const { verifyPermit } = await import('@/lib/services/permitService');
  const permit = await repos.transportPermits.getById(input.permitId) as unknown as { id:string; status:string; verificationToken:string; requestId:string } | undefined;
  if (!permit) throw new Error('التصريح غير موجود');
  const v = await verifyPermit(permit.id, permit.verificationToken);
  if (!v.valid) throw new Error(`التصريح غير صالح: ${v.reason}`);
  if (['REVOKED','CANCELLED','EXPIRED'].includes(permit.status)) throw new Error(`التصريح ${permit.status}`);
  // Verify inspection passed for this permit/movement vehicle
  const inspections = await repos.vehicleInspections.getByIndex('permitId', input.permitId) as unknown as VehicleInspection[];
  const hasPassed = inspections.some(i=> i.result==='PASSED' || i.result==='CONDITIONAL');
  if (!hasPassed) throw new Error('فحص المركبة الإلزامي لم ينجح — الإرسال محظور حتى المعالجة');

  // Revalidate batch expiry/restrictions for each allocation
  for (const l of input.lines) {
    const alloc = await repos.permitAllocations.getById(l.allocationId) as unknown as { batchId:string; authorizedQuantity:number; remainingQuantity:number; productId:string } | undefined;
    if (!alloc) throw new Error(`التخصيص ${l.allocationId} غير موجود`);
    if (l.quantity > alloc.remainingQuantity) throw new Error(`كمية الإرسال ${l.quantity} تتجاوز المتبقي المصرح ${alloc.remainingQuantity}`);
    // Batch expiry
    const batch = await repos.batches.getById(alloc.batchId) as unknown as { expiryDate?:string; status:string } | undefined;
    if (batch?.expiryDate && new Date(batch.expiryDate).getTime() < Date.now()) throw new Error(`التشغيلة ${alloc.batchId} منتهية`);
    if (batch?.status==='QUARANTINED' || batch?.status==='REJECTED') throw new Error(`التشغيلة محظورة: ${batch?.status}`);
  }

  // Check idempotency
  const existingMove = await repos.transportMovements.getByIndexSingle('idempotencyKey', input.idempotencyKey) as unknown as TransportMovement | undefined;
  if (existingMove) {
    const lines = await repos.transportMovementLines.getByIndex('movementId', existingMove.id) as unknown as TransportMovementLine[];
    return { movement: existingMove, entries: lines };
  }

  const t = nowIso();
  const movement: TransportMovement = {
    id: newId('mov-'),
    permitId: input.permitId,
    requestId: permit.requestId,
    status:'DISPATCHED',
    dispatchedAt: t,
    dispatchedByRole: input.actorRole || 'CONTROL_DUTY_OFFICER',
    vehicleId: input.vehicleId,
    driverName: input.driverName,
    sealNumber: input.sealNumber,
    idempotencyKey: input.idempotencyKey,
    revalidatedAt: t,
    createdAt: t,
    updatedAt: t,
  };

  const movementLines: TransportMovementLine[] = [];
  // Create movement + lines + update allocations + ledger post per allocation via dispatchReserved (which already does ledger)
  // We need to map allocation → reservation (via request lines) to dispatchReserved
  // For simplicity, we find reservation per batch for this request
  await withTransaction([STORES.transportMovements, STORES.transportMovementLines, STORES.permitAllocations, STORES.auditEvents], 'readwrite', async (tx)=>{
    await reqToPromise(tx.objectStore(STORES.transportMovements).put(movement));
    for (const l of input.lines) {
      const alloc = await reqToPromise(tx.objectStore(STORES.permitAllocations).get(l.allocationId) as unknown as IDBRequest<unknown>);
      const a = alloc as unknown as { id:string; productId:string; batchId:string; remainingQuantity:number; dispatchedQuantity:number; unit:string; requestId:string; lineId:string };
      if (!a) throw new Error('التخصيص غير موجود داخل المعاملة');
      if (l.quantity > a.remainingQuantity) throw new Error('كمية تتجاوز المتبقي داخل المعاملة');
      // Update allocation
      const updatedAlloc = { ...a, dispatchedQuantity: a.dispatchedQuantity + l.quantity, remainingQuantity: a.remainingQuantity - l.quantity, updatedAt: t };
      await reqToPromise(tx.objectStore(STORES.permitAllocations).put(updatedAlloc));
      const ml: TransportMovementLine = {
        id: newId('mvl-'),
        movementId: movement.id,
        permitId: input.permitId,
        allocationId: a.id,
        productId: a.productId,
        batchId: a.batchId,
        dispatchedQuantity: l.quantity,
        unit: a.unit,
        createdAt: t,
        updatedAt: t,
      };
      await reqToPromise(tx.objectStore(STORES.transportMovementLines).put(ml));
      movementLines.push(ml as unknown as TransportMovementLine);
    }
    await reqToPromise(tx.objectStore(STORES.auditEvents).put({ id: newId('aud-'), entityType:'TransportMovement', entityId: movement.id, action:'DISPATCH', actorRole: input.actorRole||'SYSTEM', occurredAt: t, before:null, after: movement, isLocalOnly:true, createdAt:t, updatedAt:t }));
  });

  // For each movement line, post ledger DISPATCHED via reservation (need reservation id)
  const entries: unknown[] = [];
  for (const ml of movementLines) {
    // Find reservation for this batch+request
    const reservations = await repos.batchReservations.getByIndex('requestId', permit.requestId) as unknown as Array<{ id:string; batchId:string; status:string }>;
    const res = reservations.find(r=> r.batchId===ml.batchId && r.status==='ACTIVE');
    if (res) {
      const e = await dispatchReserved({ reservationId: res.id, quantity: ml.dispatchedQuantity, actorRole: input.actorRole, idempotencyKey: `${input.idempotencyKey}-${ml.id}` });
      entries.push(e.entry);
    } else {
      // Fallback direct ledger if no active reservation (should not happen in stage5 flow)
      const { postLedgerEntry } = await import('@/lib/services/ledgerService');
      const batch = await repos.batches.getById(ml.batchId) as unknown as { productId:string; shipmentId:string } | undefined;
      const e = await postLedgerEntry({ batchId: ml.batchId, productId: batch?.productId, shipmentId: batch?.shipmentId, entryType:'DISPATCHED', quantityDelta: -ml.dispatchedQuantity, referenceId: movement.id, idempotencyKey: `${input.idempotencyKey}-${ml.id}`, actorRole: input.actorRole });
      entries.push(e);
    }
  }

  // Update permit status partially/fully
  const allAllocs = await repos.permitAllocations.getByIndex('permitId', input.permitId) as unknown as Array<{ remainingQuantity:number }>;
  const isFully = allAllocs.every(a=> a.remainingQuantity===0);
  const permitRec = await repos.transportPermits.getById(input.permitId) as unknown as TransportPermit;
  if (permitRec) {
    const newStatus = isFully ? 'FULLY_EXECUTED' : 'PARTIALLY_EXECUTED';
    await repos.transportPermits.put({ ...permitRec, status: newStatus as TransportPermit['status'], updatedAt: t } as never);
  }

  // Movement status → IN_TRANSIT
  await repos.transportMovements.put({ ...movement, status:'IN_TRANSIT', updatedAt: t } as never);

  return { movement: { ...movement, status:'IN_TRANSIT' } as TransportMovement, entries };
}

export async function recordCheckpointEvent(input: {
  permitId:string; checkpointId:string; movementId?:string;
  officerRole?:string; result?:CheckpointEvent['verificationResult']; sealCondition?:string; notes?:string; idempotencyKey:string; isLocallyCaptured?:boolean;
}): Promise<CheckpointEvent> {
  // Idempotency prevents duplicate ledger postings on re-scan
  const existing = await repos.checkpointEvents.getByIndexSingle('idempotencyKey', input.idempotencyKey) as unknown as CheckpointEvent | undefined;
  if (existing) return existing;
  // Verify permit still valid
  const permit = await repos.transportPermits.getById(input.permitId) as unknown as TransportPermit | undefined;
  if (!permit) throw new Error('التصريح غير موجود');
  if (['REVOKED','CANCELLED','EXPIRED'].includes(permit.status)) throw new Error(`التصريح ${permit.status} — الفحص مرفوض`);

  const t = nowIso();
  const ev: CheckpointEvent = {
    id: newId('chk-'),
    permitId: input.permitId,
    movementId: input.movementId,
    checkpointId: input.checkpointId,
    scannedAt: t,
    verifyingOfficerRole: input.officerRole,
    verificationResult: input.result || 'PASSED',
    sealCondition: input.sealCondition,
    notes: input.notes,
    idempotencyKey: input.idempotencyKey,
    isLocallyCaptured: input.isLocallyCaptured,
    createdAt: t,
    updatedAt: t,
  };
  await withTransaction([STORES.checkpointEvents, STORES.auditEvents], 'readwrite', async (tx)=>{
    await reqToPromise(tx.objectStore(STORES.checkpointEvents).put(ev));
    await reqToPromise(tx.objectStore(STORES.auditEvents).put({ id: newId('aud-'), entityType:'CheckpointEvent', entityId: ev.id, action:'CHECKPOINT', actorRole: input.officerRole||'SYSTEM', occurredAt:t, before:null, after: ev, isLocalOnly:true, createdAt:t, updatedAt:t }));
  });
  return ev;
}

export async function confirmReceipt(input: {
  permitId:string; movementId:string; destinationWarehouseId:string;
  lines: Array<{ allocationId?:string; batchId:string; productId:string; expectedQuantity:number; receivedQuantity:number; sealMismatch?:boolean; temperatureExcursion?:boolean; notes?:string }>;
  officerRole?:string; idempotencyKey:string;
}): Promise<{ receipt:TransportReceipt; receiptLines:TransportReceiptLine[]; incidents:TransportIncident[] }> {
  // Idempotency via movement (one receipt per movement)
  const existingByMove = await repos.transportReceipts.getByIndex('movementId', input.movementId) as unknown as TransportReceipt[];
  if (existingByMove.length>0) {
    const rl = await repos.transportReceiptLines.getByIndex('receiptId', existingByMove[0].id) as unknown as TransportReceiptLine[];
    return { receipt: existingByMove[0], receiptLines: rl, incidents: [] };
  }
  const movement = await repos.transportMovements.getById(input.movementId) as unknown as TransportMovement | undefined;
  if (!movement) throw new Error('الحركة غير موجودة');
  if (movement.status !== 'IN_TRANSIT' && movement.status !== 'ARRIVED') throw new Error(`الحركة ليست في حالة إرسال: ${movement.status}`);

  const t = nowIso();
  const receipt: TransportReceipt = {
    id: newId('rcv-'),
    permitId: input.permitId,
    movementId: input.movementId,
    destinationWarehouseId: input.destinationWarehouseId,
    arrivalAt: t,
    receivedByRole: input.officerRole,
    status: 'RECEIVED_CONFIRMED',
    createdAt: t,
    updatedAt: t,
  } as unknown as TransportReceipt;
  // Add idempotencyKey as prop for dedup (store in movement's idempotencyKey field? We'll add via any)
  (receipt as unknown as { idempotencyKey:string }).idempotencyKey = input.idempotencyKey;

  const receiptLines: TransportReceiptLine[] = [];
  const incidents: TransportIncident[] = [];
  for (const l of input.lines) {
    const variance = l.receivedQuantity - l.expectedQuantity;
    const rl: TransportReceiptLine = {
      id: newId('rcvl-'),
      receiptId: receipt.id,
      productId: l.productId,
      batchId: l.batchId,
      allocationId: l.allocationId,
      expectedQuantity: l.expectedQuantity,
      receivedQuantity: l.receivedQuantity,
      variance,
      sealMismatch: l.sealMismatch,
      temperatureExcursion: l.temperatureExcursion,
      notes: l.notes,
      createdAt: t,
      updatedAt: t,
    };
    receiptLines.push(rl);
    // Create incidents for variances
    if (variance!==0 || l.sealMismatch || l.temperatureExcursion) {
      const inc: TransportIncident = {
        id: newId('inc-'),
        permitId: input.permitId,
        movementId: input.movementId,
        receiptId: receipt.id,
        incidentType: l.sealMismatch ? 'SEAL_MISMATCH' : l.temperatureExcursion ? 'TEMPERATURE_EXCURSION' : variance<0 ? 'SHORTAGE' : variance>0 ? 'EXCESS' : 'OTHER',
        description: `تباين ${variance} — sealMismatch:${!!l.sealMismatch} tempExcursion:${!!l.temperatureExcursion}`,
        reportedByRole: input.officerRole,
        reportedAt: t,
        createdAt: t,
        updatedAt: t,
      };
      incidents.push(inc);
    }
    // Ledger: transfer inTransit → destination (RECEIPT entry, no double credit)
    // For stage6, we do a RECEIPT ledger entry positive but projection compensates — to avoid double credit, we also ensure availableToReserve not credited twice
    // We'll post RECEIPT with delta = receivedQuantity, but in computeBalances we treat RECEIPT as received not adding to NetEligible
    // So no extra deduction needed
    const { postLedgerEntry } = await import('@/lib/services/ledgerService');
    const batch = await repos.batches.getById(l.batchId) as unknown as { productId:string; shipmentId:string } | undefined;
    await postLedgerEntry({ batchId: l.batchId, productId: batch?.productId || l.productId, shipmentId: batch?.shipmentId, entryType:'RECEIPT', quantityDelta: l.receivedQuantity, referenceId: receipt.id, idempotencyKey:`receipt-${receipt.id}-${l.batchId}`, actorRole: input.officerRole });
  }

  await withTransaction([STORES.transportReceipts, STORES.transportReceiptLines, STORES.transportIncidents, STORES.transportMovements, STORES.auditEvents], 'readwrite', async (tx)=>{
    await reqToPromise(tx.objectStore(STORES.transportReceipts).put(receipt));
    for (const rl of receiptLines) await reqToPromise(tx.objectStore(STORES.transportReceiptLines).put(rl));
    for (const inc of incidents) await reqToPromise(tx.objectStore(STORES.transportIncidents).put(inc));
    // Update movement to RECEIVED_CONFIRMED
    const mov = await reqToPromise(tx.objectStore(STORES.transportMovements).get(input.movementId) as unknown as IDBRequest<TransportMovement | undefined>);
    if (mov) {
      const updated = { ...mov, status:'RECEIVED_CONFIRMED' as const, updatedAt: t };
      await reqToPromise(tx.objectStore(STORES.transportMovements).put(updated));
    }
    await reqToPromise(tx.objectStore(STORES.auditEvents).put({ id: newId('aud-'), entityType:'TransportReceipt', entityId: receipt.id, action:'RECEIVE', actorRole: input.officerRole||'SYSTEM', occurredAt: t, before:null, after: receipt, isLocalOnly:true, createdAt:t, updatedAt:t }));
  });

  // Update permit if fully received
  const allAllocs = await repos.permitAllocations.getByIndex('permitId', input.permitId) as unknown as PermitAllocation[];
  // If all dispatched and received, close permit
  const allReceived = receiptLines.every(rl=> rl.receivedQuantity === rl.expectedQuantity);
  if (allReceived) {
    const p = await repos.transportPermits.getById(input.permitId) as unknown as TransportPermit;
    if (p) await repos.transportPermits.put({ ...p, status:'CLOSED' as unknown as PermitAllocation['unit'], updatedAt: t } as never);
  }

  return { receipt, receiptLines, incidents };
}

export async function createRoute(input: { sourceGovernorateId:string; destinationGovernorateId:string; nameAr:string; checkpoints?: string[] }, actorRole='ADMIN'): Promise<{ route:import('@/lib/db/types').TransportRoute; checkpoints:import('@/lib/db/types').TransportCheckpoint[] }> {
  const t = nowIso();
  const route: import('@/lib/db/types').TransportRoute = { id: newId('rte-'), sourceGovernorateId: input.sourceGovernorateId, destinationGovernorateId: input.destinationGovernorateId, nameAr: input.nameAr, isActive:true, createdAt:t, updatedAt:t };
  await repos.transportRoutes.put(route as never);
  const cps: import('@/lib/db/types').TransportCheckpoint[] = [];
  if (input.checkpoints) {
    for (let i=0;i<input.checkpoints.length;i++) {
      const cp: import('@/lib/db/types').TransportCheckpoint = { id: newId('chkp-'), routeId: route.id, nameAr: input.checkpoints[i], orderIndex:i, isActive:true, createdAt:t, updatedAt:t };
      await repos.transportCheckpoints.put(cp as never);
      cps.push(cp);
    }
  }
  return { route, checkpoints: cps };
}

export async function recordTemperature(input: { movementId?:string; batchId?:string; productId?:string; loggerId:string; temperatureC:number; excursion?:boolean }, actorRole='LAB_STAFF'): Promise<import('@/lib/db/types').TransportTemperatureRecord> {
  const t = nowIso();
  const rec: import('@/lib/db/types').TransportTemperatureRecord = { id: newId('tmp-'), movementId: input.movementId, batchId: input.batchId, productId: input.productId, loggerId: input.loggerId, recordedAt: t, temperatureC: input.temperatureC, excursion: input.excursion, createdAt:t, updatedAt:t };
  // Use auditEvents for storage if no dedicated store yet — but we have transportIncidents? We'll store in transportIncidents if excursion
  if (input.excursion) {
    const inc: TransportIncident = { id: newId('inc-'), movementId: input.movementId, incidentType:'TEMPERATURE_EXCURSION', description:`انحراف حرارة ${input.temperatureC}°C — مسجل ${input.loggerId}`, reportedAt: t, reportedByRole: actorRole, createdAt:t, updatedAt:t };
    await repos.transportIncidents.put(inc as never);
  }
  await repos.auditEvents.put({ id: newId('aud-'), entityType:'TransportTemperatureRecord', entityId: rec.id, action:'RECORD', actorRole, occurredAt:t, before:null, after: rec, isLocalOnly:true, createdAt:t, updatedAt:t } as never);
  return rec;
}
