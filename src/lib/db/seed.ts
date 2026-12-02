/**
 * Synthetic seed — ONLY sample data, never real operational data.
 * Used for dev/demo and tests. Safe to clear.
 */
import { repos } from './repositories';
import { withTransaction } from './indexedDb';
import { STORES } from './constants';
import type { Shipment, Product, Batch, LocalRole, ShipmentDocument, ShipmentInvoice, LocalUser } from './types';
import { ROLES } from '@/lib/domain/permissions';

const now = () => new Date().toISOString();
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

export async function seedIfEmpty(): Promise<{ seeded: boolean }> {
  const c = await repos.shipments.count();
  if (c > 0) {
    await ensureDefaultUsers();
    return { seeded: false };
  }
  await seedSynthetic();
  return { seeded: true };
}

export async function ensureDefaultUsers(): Promise<{ created: number; repaired?: number }> {
  const adminHash = '60fe74406e7f353ed979f350f2fbb6a2e8690a5fa7d1b0c32983d1d8b3f95f67';
  const t = now();
  const defaults: LocalUser[] = [
    { id: uid(), username: 'admin', displayName: 'مسؤول النظام', roleCode: 'ADMIN', passwordHash: adminHash, isActive: true, createdAt: t, updatedAt: t },
    { id: uid(), username: 'inspector', displayName: 'مفتش رقابة', roleCode: 'CONTROL_INSPECTOR', passwordHash: adminHash, isActive: true, createdAt: t, updatedAt: t },
    { id: uid(), username: 'lab', displayName: 'موظف مختبر', roleCode: 'LAB_STAFF', passwordHash: adminHash, isActive: true, createdAt: t, updatedAt: t },
  ];
  const count = await repos.localUsers.count();
  if (count === 0) {
    const roles: LocalRole[] = ROLES.map((r) => ({ id: uid(), roleCode: r.code, labelAr: r.labelAr, labelEn: r.labelEn, capabilities: r.capabilities as string[], createdAt: t, updatedAt: t }));
    await withTransaction([STORES.localRoles, STORES.localUsers], 'readwrite', async (tx) => {
      const put = async (store: string, val: unknown) => {
        await new Promise<void>((res, rej) => {
          const r = tx.objectStore(store).put(val);
          r.onsuccess = () => res();
          r.onerror = () => rej(r.error);
        });
      };
      const existingRoles = await repos.localRoles.count();
      if (existingRoles === 0) for (const r of roles) await put(STORES.localRoles, r);
      for (const u of defaults) await put(STORES.localUsers, u);
    });
    return { created: defaults.length };
  }
  // Repair stale hashes / inactive flags for demo accounts (old placeholder hashes)
  let repaired = 0;
  const all = await repos.localUsers.getAll() as LocalUser[];
  for (const d of defaults) {
    const existing = all.find((u) => u.username === d.username);
    if (existing && (existing.passwordHash !== adminHash || !existing.isActive)) {
      await repos.localUsers.put({ ...existing, passwordHash: adminHash, isActive: true, updatedAt: t });
      repaired++;
    }
  }
  // If no default usernames exist at all but count>0, create missing ones
  for (const d of defaults) {
    if (!all.find((u) => u.username === d.username)) {
      await repos.localUsers.put({ ...d, id: uid(), createdAt: t, updatedAt: t });
      repaired++;
    }
  }
  return { created: 0, repaired };
}

export async function seedSynthetic(): Promise<void> {
  const roles: LocalRole[] = ROLES.map((r) => ({ id: uid(), roleCode: r.code, labelAr: r.labelAr, labelEn: r.labelEn, capabilities: r.capabilities as string[], createdAt: now(), updatedAt: now() }));
  const adminHash = '60fe74406e7f353ed979f350f2fbb6a2e8690a5fa7d1b0c32983d1d8b3f95f67'; // SHA256 Admin1234
  const users: LocalUser[] = [
    { id: uid(), username: 'admin', displayName: 'مسؤول النظام', roleCode: 'ADMIN', passwordHash: adminHash, isActive: true, createdAt: now(), updatedAt: now() },
    { id: uid(), username: 'inspector', displayName: 'مفتش رقابة', roleCode: 'CONTROL_INSPECTOR', passwordHash: adminHash, isActive: true, createdAt: now(), updatedAt: now() },
    { id: uid(), username: 'lab', displayName: 'موظف مختبر', roleCode: 'LAB_STAFF', passwordHash: adminHash, isActive: true, createdAt: now(), updatedAt: now() },
  ];

  const s1: Shipment = {
    id: uid(), shipmentNumber: 'SHP-2026-0001', portId: 'ADEN', portNameAr: 'ميناء عدن', originCountry: 'IN', importerName: 'شركة الأدوية النموذجية (تجريبي)', status: 'UNDER_INSPECTION', importApprovalNumber: 'IMP-2026-1001', importApprovalDate: '2026-11-01T00:00:00.000Z', createdAt: now(), updatedAt: now(),
  };
  const s2: Shipment = {
    id: uid(), shipmentNumber: 'SHP-2026-0002', portId: 'HODEIDAH', portNameAr: 'ميناء الحديدة', originCountry: 'CN', importerName: 'مستورد تجريبي ٢', status: 'TEMP_CLEARED', importApprovalNumber: 'IMP-2026-1002', importApprovalDate: '2026-11-10T00:00:00.000Z', clearanceIssueDate: '2026-11-20T00:00:00.000Z', clearanceExpiryDate: '2026-12-20T00:00:00.000Z', createdAt: now(), updatedAt: now(),
  };
  const s3: Shipment = {
    id: uid(), shipmentNumber: 'SHP-2026-0003', portId: 'MUKALLA', portNameAr: 'ميناء المكلا', originCountry: 'DE', importerName: 'مستورد تجريبي ٣', status: 'QUARANTINED', createdAt: now(), updatedAt: now(),
  };

  const p1: Product = { id: uid(), shipmentId: s1.id, productCode: 'PRD-AMOX-500', nameAr: 'أموكسيسيلين 500 ملغ — تجريبي', nameEn: 'Amoxicillin 500mg (synthetic)', manufacturer: 'Synthetic Pharma Ltd', tempMinC: 2, tempMaxC: 8, tempUnit: 'C', createdAt: now(), updatedAt: now() };
  const p2: Product = { id: uid(), shipmentId: s2.id, productCode: 'PRD-PARA-500', nameAr: 'باراسيتامول 500 ملغ — تجريبي', nameEn: 'Paracetamol 500mg (synthetic)', manufacturer: 'Synthetic Med Co', createdAt: now(), updatedAt: now() };
  const p3: Product = { id: uid(), shipmentId: s1.id, productCode: 'PRD-IBU-200', nameAr: 'إيبوبروفين 200 ملغ — تجريبي', nameEn: 'Ibuprofen 200mg (synthetic)', manufacturer: 'Synthetic Pharma Ltd', createdAt: now(), updatedAt: now() };

  const b1: Batch = { id: uid(), shipmentId: s1.id, productId: p1.id, batchNumber: 'B-24001', quantity: 10000, unit: 'قرص', status: 'PENDING_INSPECTION', expiryDate: '2027-12-01T00:00:00.000Z', createdAt: now(), updatedAt: now() };
  const b2: Batch = { id: uid(), shipmentId: s1.id, productId: p1.id, batchNumber: 'B-24002', quantity: 5000, unit: 'قرص', status: 'QUARANTINED', expiryDate: '2027-12-01T00:00:00.000Z', createdAt: now(), updatedAt: now() };
  const b3: Batch = { id: uid(), shipmentId: s2.id, productId: p2.id, batchNumber: 'B-24010', quantity: 20000, unit: 'قرص', status: 'TEMP_CLEARED', expiryDate: '2027-06-01T00:00:00.000Z', createdAt: now(), updatedAt: now() };
  const b4: Batch = { id: uid(), shipmentId: s1.id, productId: p3.id, batchNumber: 'B-24003', quantity: 8000, unit: 'قرص', status: 'PENDING_SAMPLING', expiryDate: '2027-08-01T00:00:00.000Z', createdAt: now(), updatedAt: now() };

  const inv1: ShipmentInvoice = { id: uid(), shipmentId: s1.id, invoiceNumber: 'INV-2026-1001', invoiceDate: '2026-10-28T00:00:00.000Z', totalAmount: 12500, currency: 'USD', createdAt: now(), updatedAt: now() };
  const inv2: ShipmentInvoice = { id: uid(), shipmentId: s2.id, invoiceNumber: 'INV-2026-1002', invoiceDate: '2026-11-05T00:00:00.000Z', totalAmount: 8700, currency: 'USD', createdAt: now(), updatedAt: now() };

  const docTypes: ShipmentDocument['type'][] = ['COMMERCIAL_INVOICE', 'PACKING_LIST', 'CERTIFICATE_OF_ORIGIN', 'COA'];
  const docs: ShipmentDocument[] = [];
  for (const s of [s1, s2]) {
    for (const t of docTypes) {
      docs.push({ id: uid(), shipmentId: s.id, type: t, status: t === 'COA' && s.id === s1.id ? 'MISSING' : 'RECEIVED', receivedAt: now(), sourceReference: 'يدوي — تجريبي', createdAt: now(), updatedAt: now() });
    }
  }

  await withTransaction([STORES.localRoles, STORES.localUsers, STORES.shipments, STORES.products, STORES.batches, STORES.invoices, STORES.documents], 'readwrite', async (tx) => {
    const put = async (store: string, val: unknown) => {
      await new Promise<void>((res, rej) => {
        const r = tx.objectStore(store).put(val);
        r.onsuccess = () => res();
        r.onerror = () => rej(r.error);
      });
    };
    for (const r of roles) await put(STORES.localRoles, r);
    for (const u of users) await put(STORES.localUsers, u);
    for (const s of [s1, s2, s3]) await put(STORES.shipments, s);
    for (const p of [p1, p2, p3]) await put(STORES.products, p);
    for (const b of [b1, b2, b3, b4]) await put(STORES.batches, b);
    for (const inv of [inv1, inv2]) await put(STORES.invoices, inv);
    for (const d of docs) await put(STORES.documents, d);
  });
}

export async function clearAllData(): Promise<void> {
  const { STORE_LIST } = await import('./constants');
  const { withTransaction: wt } = await import('./indexedDb');
  await wt(STORE_LIST, 'readwrite', async (tx) => {
    for (const s of STORE_LIST) {
      await new Promise<void>((res, rej) => {
        const r = tx.objectStore(s).clear();
        r.onsuccess = () => res();
        r.onerror = () => rej(r.error);
      });
    }
  });
}
