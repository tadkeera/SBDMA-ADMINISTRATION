# Stage 7 — Local Users & RBAC (Local-Only)

**Branch:** `feature/ports-clearance-stage-7-users-rbac`
**Base:** `cfcf010` (Stage 6 main)
**Date:** 2026-12-02

## Scope
- **Local-only accounts:** `LocalUser` entity (username unique lowercased, displayName, roleCode, passwordHash SHA-256 hex, isActive, lastLoginAt). No server, no sync. 3 seeded users: `admin`/`inspector`/`lab` password `Admin1234`.
- **DB:** new store `localUsers` (indexes username unique, roleCode, isActive), `DB_VERSION` 2 with `createV2` migration (safe upgrade, no delete).
- **Auth:** `sha256Hex` (SubtleCrypto + Node fallback), `login(username,password)` checks isActive + hash, stores session `localStorage:sbdma_session_userId`, `logout`, `getCurrentUser`, `requireSessionCapability(cap)`. Audit login events.
- **User Service:** `createUser` (username 3-30 regex, password ≥8, role must exist in ROLES, duplicate check), `updateUser` (displayName/role/isActive/password), `deleteUser` (prevent deleting last user), `listUsers`.
- **Seed:** roles from `ROLES` canonical (11 roles) + 3 default users; `seedSynthetic` now writes `localRoles` + `localUsers`.
- **UI:** `/login` (form + demo credentials alert), `/users` (table, add/edit modal, delete guard, matrix of 11 roles with capabilities, admin-only gate), `AuthContext` + `AppShell` header (show current user tag + logout, or زائر + دخول button + avatar). Nav item `المستخدمون` with `TeamOutlined`.
- **RBAC disclosure:** matrix visible, deny-by-default, workflow aids only — not secure auth, as before.

## Files Added/Changed
- `src/lib/db/constants.ts` — DB_VERSION 2 + STORES.localUsers
- `src/lib/db/types.ts` — LocalUser interface
- `src/lib/db/migrations.ts` — createV2 for localUsers
- `src/lib/db/repositories/index.ts` — repos.localUsers
- `src/lib/domain/validators.ts` — localUserSchema + localRoleSchema
- `src/lib/utils/hash.ts` — sha256Hex + normalizeUsername
- `src/lib/services/authService.ts` — login/logout/session + audit
- `src/lib/services/userService.ts` — CRUD with guards
- `src/lib/context/AuthContext.tsx` — provider
- `src/app/login/page.tsx` — login UI
- `src/app/users/page.tsx` — users + matrix UI
- `src/app/layout.tsx` — wrap AuthProvider
- `src/ui/components/AppShell.tsx` — users nav, header user chip
- `src/lib/db/seed.ts` — seed roles from ROLES + 3 users
- `src/i18n/messages.ts` — navUsers + usersTitle etc.
- `tests/stage7.test.ts` — 5 tests (unique username, password/role validation, login/isActive, delete last user guard, RBAC matrix)
- `tests/db.test.ts` — updated to 24 stores + version 2

## Verification
- `typecheck` pass
- `lint` 0 errors (44 warnings pre-existing)
- `test` 82/82 (20 db +10 pwa +16 shipment +13 stage4 +14 stage5 +4 stage6 +5 stage7)
- `build` 13 routes: `/login` 7.5kB, `/users` 11.7kB, others similar, First Load 103kB

## How to Test Locally
1. Clear data via Settings or `indexedDB.deleteDatabase`.
2. Reload — seed creates admin/inspector/lab (pass Admin1234).
3. Go to `/login` → login admin → header shows admin • ADMIN.
4. Go to `/users` → add user `ahmed.salem` role `CONTROL_INSPECTOR` pass `StrongPass123` → success; try duplicate → blocked; try short password → blocked.
5. Logout → login as inspector → try `/users` → warning (needs ADMIN).
6. Login admin → deactivate `inspector` → try login as inspector → blocked (معطل).
7. Try delete last user → blocked.
8. Check matrix: ADMIN has `case:close`, inspector does not.

## PWA Note
No central auth. IndexedDB single-device. Keep encrypted backup.
