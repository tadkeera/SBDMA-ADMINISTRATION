/**
 * Permit & QR Service — B7
 * Secure token, HMAC, verification, revocation, expiry.
 */
import { repos } from '@/lib/db/repositories';
import { withTransaction, reqToPromise } from '@/lib/db/indexedDb';
import { STORES } from '@/lib/db/constants';
import { newId } from '@/lib/utils/id';
import type { TransportPermit, PermitAllocation } from '@/lib/db/types';

const nowIso = () => new Date().toISOString();

function randomToken(): string {
  // CSRNG 256-bit base64url
  const bytes = new Uint8Array(32);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(bytes);
  else for(let i=0;i<32;i++) bytes[i]=Math.floor(Math.random()*256);
  // base64url
  let b64 = '';
  try { b64 = btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''); } catch { b64 = Array.from(bytes).map(b=>b.toString(16).padStart(2,'0')).join(''); }
  return b64;
}

async function hmacSha256(message: string, secret: string): Promise<string> {
  // Use Web Crypto if available
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
      const enc = new TextEncoder();
      const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name:'HMAC', hash:'SHA-256' }, false, ['sign']);
      const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
      return Array.from(new Uint8Array(sig)).map(b=>b.toString(16).padStart(2,'0')).join('');
    }
  } catch {}
  // fallback simple hash (NOT secure but for tests)
  let h=0; for(let i=0;i<message.length;i++) h=Math.imul(31,h)+message.charCodeAt(i)+secret.charCodeAt(i%secret.length);
  return Math.abs(h).toString(16).padStart(16,'0');
}

const HMAC_SECRET = 'sbdma-local-hmac-secret-NOT-FOR-PROD'; // In real would be server secret; disclosed as local-only

function genPermitNumber(): string {
  return `PERMIT-${new Date().toISOString().slice(0,10).replace(/-/g,'')}-${Math.random().toString(36).slice(2,6).toUpperCase()}`;
}

export function buildQrPayload(permit: TransportPermit): string {
  // Public QR payload — URL with token, NOT confidential personal/commercial details
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://sbdma.local';
  return `${origin}/verify?permit=${permit.id}&token=${encodeURIComponent(permit.verificationToken)}`;
}

export async function issuePermit(input: {
  requestId: string;
  validFrom?: string;
  expiryAt?: string;
  carrier?: string;
  vehiclePlate?: string;
  driverName?: string;
  actorRole?: string;
  idempotencyKey?: string;
}): Promise<{ permit: TransportPermit; allocations: PermitAllocation[] }> {
  const req = await repos.transportRequests.getById(input.requestId) as unknown as { id:string; status:string; requestNumber:string } | undefined;
  if (!req) throw new Error('طلب النقل غير موجود');
  if (req.status !== 'QUANTITY_RESERVED') throw new Error('لا يمكن إصدار تصريح إلا بعد حجز الكمية (QUANTITY_RESERVED)');
  // Idempotency via existing permit for request
  const existing = await repos.transportPermits.getByIndex('requestId', input.requestId) as unknown as TransportPermit[];
  if (existing.length>0 && input.idempotencyKey) {
    const byKey = existing.find(p=> (p as unknown as { idempotencyKey?:string }).idempotencyKey === input.idempotencyKey);
    if (byKey) return { permit: byKey, allocations: await repos.permitAllocations.getByIndex('permitId', byKey.id) as unknown as PermitAllocation[] };
  }

  // Reservation check
  const reservations = await repos.batchReservations.getByIndex('requestId', input.requestId) as unknown as Array<{ id:string; status:string }>;
  if (reservations.length===0 || reservations.some(r=> r.status!=='ACTIVE' && r.status!=='DISPATCHED')) {
    // Allow if ACTIVE; but ensure at least one active
    const hasActive = reservations.some(r=> r.status==='ACTIVE');
    if (!hasActive) throw new Error('لا يوجد حجز نشط لإصدار التصريح');
  }

  const token = randomToken();
  const permitNumber = genPermitNumber();
  const t = nowIso();
  const validFrom = input.validFrom || t;
  const expiry = input.expiryAt;
  const message = `${permitNumber}|${req.id}|${token}|${validFrom}`;
  const sig = await hmacSha256(message, HMAC_SECRET);
  const permit: TransportPermit = {
    id: newId('prm-'),
    permitNumber,
    requestId: input.requestId,
    verificationToken: token,
    hmacSignature: sig,
    status: 'ISSUED',
    issuedAt: t,
    validFrom,
    expiryAt: expiry,
    issuedByRole: input.actorRole || 'CONTROL_DIRECTOR',
    carrier: input.carrier,
    vehiclePlate: input.vehiclePlate,
    driverName: input.driverName,
    createdAt: t,
    updatedAt: t,
  } as unknown as TransportPermit;

  // Create allocations per request line (authorized qty = requested qty)
  const lines = await repos.transportRequestLines.getByIndex('requestId', input.requestId) as unknown as Array<{ id:string; productId:string; batchId:string; requestedQuantity:number; unit:string }>;
  const allocations: PermitAllocation[] = [];
  const now = nowIso();
  for (const l of lines) {
    allocations.push({
      id: newId('pal-'),
      permitId: permit.id,
      requestId: input.requestId,
      lineId: l.id,
      productId: l.productId,
      batchId: l.batchId,
      authorizedQuantity: l.requestedQuantity,
      dispatchedQuantity: 0,
      remainingQuantity: l.requestedQuantity,
      unit: l.unit,
      createdAt: now,
      updatedAt: now,
    } as unknown as PermitAllocation);
  }

  await withTransaction([STORES.transportPermits, STORES.permitAllocations, STORES.auditEvents], 'readwrite', async (tx)=>{
    await reqToPromise(tx.objectStore(STORES.transportPermits).put(permit));
    for (const a of allocations) await reqToPromise(tx.objectStore(STORES.permitAllocations).put(a));
    await reqToPromise(tx.objectStore(STORES.auditEvents).put({
      id: newId('aud-'), entityType:'TransportPermit', entityId: permit.id, action:'ISSUE', actorRole: input.actorRole||'CONTROL_DIRECTOR', occurredAt: t, before:null, after: permit, isLocalOnly:true, createdAt: t, updatedAt: t,
    }));
  });
  return { permit, allocations };
}

export async function verifyPermit(permitId: string, token: string): Promise<{ valid:boolean; reason?:string; permit?:TransportPermit }> {
  const permit = await repos.transportPermits.getById(permitId) as unknown as TransportPermit | undefined;
  if (!permit) return { valid:false, reason:'التصريح غير موجود' };
  if (permit.verificationToken !== token) return { valid:false, reason:'رمز التحقق غير صحيح — قد يكون مزور' };
  // Verify HMAC
  const req = await repos.transportRequests.getById(permit.requestId) as unknown as { requestNumber:string } | undefined;
  const msg = `${permit.permitNumber}|${permit.requestId}|${token}|${permit.validFrom}`;
  const expectedSig = await hmacSha256(msg, HMAC_SECRET);
  if (permit.hmacSignature !== expectedSig) return { valid:false, reason:'توقيع النزاهة غير متطابق — التصريح معدل' };
  if (['CANCELLED','REVOKED'].includes(permit.status)) return { valid:false, reason:`التصريح ${permit.status}` };
  if (permit.expiryAt && new Date(permit.expiryAt).getTime() < Date.now()) return { valid:false, reason:'التصريح منتهي الصلاحية' };
  // Fully executed check
  const allocs = await repos.permitAllocations.getByIndex('permitId', permit.id) as unknown as PermitAllocation[];
  const allDispatched = allocs.length>0 && allocs.every(a=> a.remainingQuantity===0);
  if (permit.status==='FULLY_EXECUTED' || allDispatched) return { valid:true, permit, reason:'التصريح مستهلك بالكامل' };
  return { valid:true, permit };
}

export async function revokePermit(permitId:string, reason:string, actorRole='CONTROL_DIRECTOR'): Promise<TransportPermit> {
  const p = await repos.transportPermits.getById(permitId) as unknown as TransportPermit | undefined;
  if (!p) throw new Error('التصريح غير موجود');
  if (['REVOKED','CANCELLED','EXPIRED'].includes(p.status)) throw new Error(`التصريح بالفعل ${p.status}`);
  const now = nowIso();
  const after: TransportPermit = { ...p, status:'REVOKED', updatedAt: now } as TransportPermit;
  await withTransaction([STORES.transportPermits, STORES.auditEvents], 'readwrite', async (tx)=>{
    await reqToPromise(tx.objectStore(STORES.transportPermits).put(after));
    await reqToPromise(tx.objectStore(STORES.auditEvents).put({ id: newId('aud-'), entityType:'TransportPermit', entityId: permitId, action:'REVOKE', actorRole, occurredAt: now, before:p, after, isLocalOnly:true, createdAt: now, updatedAt: now }));
  });
  // Release remaining reservations (permit revocation)
  // handled by caller via transportMovement? For now just mark
  return after;
}

export async function expirePermits(): Promise<number> {
  const all = await repos.transportPermits.getAll() as unknown as TransportPermit[];
  let count=0;
  for (const p of all) {
    if (p.expiryAt && new Date(p.expiryAt).getTime() < Date.now() && p.status==='ISSUED') {
      const after = { ...p, status:'EXPIRED' as const, updatedAt: nowIso() } as unknown as TransportPermit;
      await repos.transportPermits.put(after as never);
      count++;
    }
  }
  return count;
}

export async function getPermitWithAllocations(permitId:string): Promise<{ permit:TransportPermit; allocations:PermitAllocation[] }> {
  const permit = await repos.transportPermits.getById(permitId) as unknown as TransportPermit | undefined;
  if (!permit) throw new Error('التصريح غير موجود');
  const allocations = await repos.permitAllocations.getByIndex('permitId', permitId) as unknown as PermitAllocation[];
  return { permit, allocations };
}
