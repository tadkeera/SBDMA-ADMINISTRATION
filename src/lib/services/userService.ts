import { repos } from '@/lib/db/repositories';
import { withTransaction, reqToPromise } from '@/lib/db/indexedDb';
import { STORES } from '@/lib/db/constants';
import { newId } from '@/lib/utils/id';
import { sha256Hex, normalizeUsername } from '@/lib/utils/hash';
import { ROLES } from '@/lib/domain/permissions';
import { localUserSchema } from '@/lib/domain/validators';
import type { LocalUser } from '@/lib/db/types';

const nowIso = () => new Date().toISOString();

export async function createUser(data: { username: string; displayName: string; roleCode: string; password: string; isActive?: boolean }, actorRole = 'ADMIN'): Promise<LocalUser> {
  const username = normalizeUsername(data.username);
  if (username.length < 3) throw new Error('اسم المستخدم قصير');
  if (!data.password || data.password.length < 8) throw new Error('كلمة المرور يجب أن تكون 8 أحرف على الأقل');
  if (!ROLES.find((r) => r.code === data.roleCode)) throw new Error(`دور غير معروف: ${data.roleCode}`);
  const dup = await repos.localUsers.getByIndex('username', username) as LocalUser[];
  if (dup.length > 0) throw new Error(`اسم المستخدم موجود: ${username}`);
  const t = nowIso();
  const hash = await sha256Hex(data.password);
  const user: LocalUser = {
    id: newId('usr-'), username, displayName: data.displayName.trim(), roleCode: data.roleCode,
    passwordHash: hash, isActive: data.isActive ?? true, createdBy: actorRole, createdAt: t, updatedAt: t,
  };
  localUserSchema.parse(user);
  await withTransaction([STORES.localUsers, STORES.auditEvents], 'readwrite', async (tx) => {
    await reqToPromise(tx.objectStore(STORES.localUsers).put(user));
    const ev = { id: newId('aud-'), entityType: 'LocalUser', entityId: user.id, action: 'CREATE', actorRole, occurredAt: t, isLocalOnly: true as const, createdAt: t, updatedAt: t, after: user };
    await reqToPromise(tx.objectStore(STORES.auditEvents).put(ev));
  });
  return user;
}

export async function updateUser(id: string, patch: Partial<Pick<LocalUser, 'displayName' | 'roleCode' | 'isActive'>> & { password?: string }, actorRole = 'ADMIN'): Promise<LocalUser> {
  const before = await repos.localUsers.getOrThrow(id) as LocalUser;
  const t = nowIso();
  let passwordHash = before.passwordHash;
  if (patch.password) {
    if (patch.password.length < 8) throw new Error('كلمة المرور قصيرة');
    passwordHash = await sha256Hex(patch.password);
  }
  if (patch.roleCode && !ROLES.find((r) => r.code === patch.roleCode)) throw new Error(`دور غير معروف: ${patch.roleCode}`);
  const after: LocalUser = { ...before, displayName: patch.displayName?.trim() ?? before.displayName, roleCode: patch.roleCode ?? before.roleCode, isActive: patch.isActive ?? before.isActive, passwordHash, updatedAt: t };
  localUserSchema.parse(after);
  await withTransaction([STORES.localUsers, STORES.auditEvents], 'readwrite', async (tx) => {
    await reqToPromise(tx.objectStore(STORES.localUsers).put(after));
    const ev = { id: newId('aud-'), entityType: 'LocalUser', entityId: id, action: 'UPDATE', actorRole, occurredAt: t, before, after, isLocalOnly: true as const, createdAt: t, updatedAt: t };
    await reqToPromise(tx.objectStore(STORES.auditEvents).put(ev));
  });
  return after;
}

export async function deleteUser(id: string, actorRole = 'ADMIN'): Promise<void> {
  const before = await repos.localUsers.getOrThrow(id) as LocalUser;
  const all = await repos.localUsers.getAll() as LocalUser[];
  if (all.length <= 1) throw new Error('لا يمكن حذف آخر مستخدم — يجب بقاء حساب واحد على الأقل');
  await withTransaction([STORES.localUsers, STORES.auditEvents], 'readwrite', async (tx) => {
    await reqToPromise(tx.objectStore(STORES.localUsers).delete(id));
    const t = nowIso();
    const ev = { id: newId('aud-'), entityType: 'LocalUser', entityId: id, action: 'DELETE', actorRole, occurredAt: t, before, isLocalOnly: true as const, createdAt: t, updatedAt: t };
    await reqToPromise(tx.objectStore(STORES.auditEvents).put(ev));
  });
}

export async function listUsers(): Promise<LocalUser[]> {
  return repos.localUsers.getAll() as Promise<LocalUser[]>;
}

export async function resetPassword(id: string, newPassword: string, actorRole = 'ADMIN'): Promise<LocalUser> {
  return updateUser(id, { password: newPassword }, actorRole);
}
