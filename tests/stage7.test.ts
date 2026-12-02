import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import 'fake-indexeddb/auto';
import { openDB, deleteDB } from '@/lib/db/indexedDb';
import { STORE_LIST } from '@/lib/db/constants';
import { createUser, updateUser, deleteUser, listUsers } from '@/lib/services/userService';
import { login } from '@/lib/services/authService';
import { hasCapability } from '@/lib/domain/permissions';

beforeAll(async () => { await deleteDB(); await openDB(); });
afterAll(async () => { await deleteDB(); });
beforeEach(async () => {
  const db = await openDB();
  await new Promise<void>((res, rej) => {
    const tx = db.transaction(STORE_LIST, 'readwrite');
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
    for (const s of STORE_LIST) tx.objectStore(s).clear();
  });
});

describe('Local Users & RBAC', () => {
  it('creates user with hashed password, unique username', async () => {
    const u = await createUser({ username: 'ahmed.admin', displayName: 'أحمد', roleCode: 'ADMIN', password: 'StrongPass123' });
    expect(u.username).toBe('ahmed.admin');
    expect(u.passwordHash).toHaveLength(64);
    await expect(createUser({ username: 'AHMED.ADMIN', displayName: 'dup', roleCode: 'ADMIN', password: 'StrongPass123' })).rejects.toThrow(/موجود/);
  });

  it('enforces password length and role existence', async () => {
    await expect(createUser({ username: 'test1', displayName: 'test', roleCode: 'UNKNOWN_ROLE', password: 'StrongPass123' })).rejects.toThrow(/غير معروف/);
    await expect(createUser({ username: 'test2', displayName: 'test', roleCode: 'ADMIN', password: 'short' })).rejects.toThrow(/8/);
  });

  it('login with SHA-256 hash, isActive gate', async () => {
    await createUser({ username: 'labuser', displayName: 'مختبر', roleCode: 'LAB_STAFF', password: 'Admin1234' });
    const logged = await login('labuser', 'Admin1234');
    expect(logged.username).toBe('labuser');
    await expect(login('labuser', 'wrong')).rejects.toThrow(/غير صحيحة/);
    // deactivate
    const users = await listUsers();
    const u = users.find((x) => x.username === 'labuser')!;
    await updateUser(u.id, { isActive: false });
    await expect(login('labuser', 'Admin1234')).rejects.toThrow(/معطل/);
  });

  it('prevents deleting last user', async () => {
    const u1 = await createUser({ username: 'user-one', displayName: 'u1', roleCode: 'ADMIN', password: 'StrongPass123' });
    await expect(deleteUser(u1.id)).rejects.toThrow(/آخر مستخدم/);
    await createUser({ username: 'user-two', displayName: 'u2', roleCode: 'ADMIN', password: 'StrongPass123' });
    await deleteUser(u1.id);
    const remain = await listUsers();
    expect(remain.length).toBe(1);
  });

  it('RBAC matrix — ADMIN has all, inspector limited', async () => {
    expect(hasCapability('ADMIN', 'case:close')).toBe(true);
    expect(hasCapability('CONTROL_INSPECTOR', 'case:close')).toBe(false);
    expect(hasCapability('CONTROL_INSPECTOR', 'inspection:create')).toBe(true);
    expect(hasCapability('UNKNOWN', 'shipments:view')).toBe(false);
  });
});
