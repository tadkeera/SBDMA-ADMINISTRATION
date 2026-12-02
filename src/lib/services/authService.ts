import { repos } from '@/lib/db/repositories';
import { withTransaction, reqToPromise } from '@/lib/db/indexedDb';
import { STORES } from '@/lib/db/constants';
import { newId } from '@/lib/utils/id';
import { sha256Hex, normalizeUsername } from '@/lib/utils/hash';
import { hasCapability, type Capability } from '@/lib/domain/permissions';
import type { LocalUser } from '@/lib/db/types';

const SESSION_KEY = 'sbdma_session_userId';
const nowIso = () => new Date().toISOString();

export function getSessionUserId(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(SESSION_KEY);
}

export async function getCurrentUser(): Promise<LocalUser | null> {
  const uid = getSessionUserId();
  if (!uid) return null;
  try {
    return (await repos.localUsers.getById(uid)) as LocalUser | undefined ?? null;
  } catch { return null; }
}

export async function login(username: string, password: string): Promise<LocalUser> {
  const uname = normalizeUsername(username);
  const users = await repos.localUsers.getByIndex('username', uname) as LocalUser[];
  const user = users[0];
  if (!user) throw new Error('اسم المستخدم أو كلمة المرور غير صحيحة');
  if (!user.isActive) throw new Error('الحساب معطل — تواصل مع مسؤول النظام');
  const hash = await sha256Hex(password);
  if (hash !== user.passwordHash) throw new Error('اسم المستخدم أو كلمة المرور غير صحيحة');
  const t = nowIso();
  await repos.localUsers.put({ ...user, lastLoginAt: t, updatedAt: t });
  if (typeof window !== 'undefined') localStorage.setItem(SESSION_KEY, user.id);
  await logAudit('LOGIN', user.id, user.roleCode);
  return { ...user, lastLoginAt: t };
}

export function logout() {
  if (typeof window !== 'undefined') localStorage.removeItem(SESSION_KEY);
}

export async function requireSessionCapability(cap: Capability): Promise<LocalUser> {
  const u = await getCurrentUser();
  if (!u) throw new Error('يجب تسجيل الدخول أولاً');
  if (!hasCapability(u.roleCode, cap)) throw new Error(`صلاحية مرفوضة: ${cap} للدور ${u.roleCode}`);
  return u;
}

export function isSessionRoleAllowed(roleCode: string, cap: Capability) {
  return hasCapability(roleCode, cap);
}

async function logAudit(action: string, entityId: string, actorRole: string) {
  const t = nowIso();
  const ev = { id: newId('aud-'), entityType: 'LocalUser', entityId, action, actorRole, occurredAt: t, isLocalOnly: true as const, createdAt: t, updatedAt: t };
  await withTransaction([STORES.auditEvents], 'readwrite', async (tx) => {
    await reqToPromise(tx.objectStore(STORES.auditEvents).put(ev));
  });
}
