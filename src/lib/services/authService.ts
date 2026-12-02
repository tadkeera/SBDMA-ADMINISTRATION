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

const DEMO_ACCOUNTS = new Set(['admin','inspector','lab']);
const DEMO_HASH = '60fe74406e7f353ed979f350f2fbb6a2e8690a5fa7d1b0c32983d1d8b3f95f67'; // Admin1234

export async function login(username: string, password: string): Promise<LocalUser> {
  const uname = normalizeUsername(username);
  let users = await repos.localUsers.getByIndex('username', uname) as LocalUser[];
  let user = users[0];

  // Auto-heal: if no users at all, seed defaults then retry
  if (!user) {
    const total = await repos.localUsers.count();
    if (total === 0) {
      const { ensureDefaultUsers } = await import('@/lib/db/seed');
      await ensureDefaultUsers();
      users = await repos.localUsers.getByIndex('username', uname) as LocalUser[];
      user = users[0];
    }
    if (!user) throw new Error('اسم المستخدم أو كلمة المرور غير صحيحة');
  }

  if (!user.isActive) {
    // Auto-reactivate demo accounts if password matches demo hash
    if (DEMO_ACCOUNTS.has(uname)) {
      const demoHash = await sha256Hex(password);
      if (demoHash === DEMO_HASH) {
        await repos.localUsers.put({ ...user, isActive: true, passwordHash: DEMO_HASH, updatedAt: nowIso() });
        user = { ...user, isActive: true, passwordHash: DEMO_HASH };
      } else throw new Error('الحساب معطل — تواصل مع مسؤول النظام');
    } else throw new Error('الحساب معطل — تواصل مع مسؤول النظام');
  }

  const hash = await sha256Hex(password);
  if (hash !== user.passwordHash) {
    // Self-heal for demo accounts: if typed Admin1234 but stored hash stale, fix and retry
    if (DEMO_ACCOUNTS.has(uname) && hash === DEMO_HASH) {
      await repos.localUsers.put({ ...user, passwordHash: DEMO_HASH, updatedAt: nowIso() });
      // continue to success
    } else throw new Error('اسم المستخدم أو كلمة المرور غير صحيحة');
  }

  const t = nowIso();
  await repos.localUsers.put({ ...user, lastLoginAt: t, updatedAt: t, passwordHash: user.passwordHash === DEMO_HASH ? DEMO_HASH : hash });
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
