# Stage 5 — Quarantine, Clearance, Expiry & Closure

**Branch:** `feature/ports-clearance-stage-5-quarantine-clearance`  
**Base:** `ac67e3a` (Stage 4)  
**Date:** 2026-12-02

## Scope
- **Quarantine (2 paths):** `IMPORT_CONDITION` (full-quantity invariant) + `CONTROL_INSPECTION` (requires inspectionId). No sequential seal assumption, no mandatory warehouse rep signature.
- **Visits:** unannounced, `warehouseRepPresent` optional.
- **Release:** requires `CONTROL_DIRECTOR`/`DIRECTOR_GENERAL`/`ADMIN`, creates dual approvals + `REGULATORY_DECISION:QUARANTINE_RELEASE` + batch→`RELEASED_FROM_QUARANTINE` atomic.
- **Clearance:** `TEMPORARY` (warehouse only, `allowsCommercial=false`, before lab) vs `FINAL` (strict batchScopes + quantity≤BatchQty + blocks REJECTED lab/active quarantine, after lab). Multiple FINAL memos allowed.
- **Expiry:** `oneMonthExpiry(issueDate)` → auto `EXPIRED` via `checkAndExpireMemos()` (fine amount not invented).
- **Closure:** `canCloseShipment` blocks pending batches/active quarantine/pending labs; `closeShipment` creates `CASE_CLOSURE` decision.

## Invariants Enforced
- IMPORT_CONDITION enforces full batch quantity (silent override).
- CONTROL_INSPECTION without inspectionId rejected; inspection must belong to same shipment.
- No duplicate ACTIVE/ESCALATED quarantine per batch.
- FINAL clearance: batch must be in same shipment, not REJECTED/QUARANTINED, lab REJECTED blocks, quantity ≤ batch.quantity.
- MemoNumber unique (full scan, no invented amount).
- TEMP `allowsCommercial===false` via refine in validator.
- Expiry = +1 month; dashboard shows ≤7-day expiring.
- Closure: pending batches (PENDING_INSPECTION…TEMP_CLEARED), active quarantine, pending lab → blocked.

## Files Added/Changed
- `src/lib/domain/validators.ts` — 6 new schemas (quarantineCase/seal/visit, clearanceMemo/approval/regulatoryDecision) + TEMP refine.
- `src/lib/services/quarantineService.ts` — createQuarantine (dual paths, full-qty), addSeal, createVisit, releaseQuarantine, canFinalClearBatch.
- `src/lib/services/clearanceService.ts` — createClearanceMemo, transitionClearanceMemo (role gates), checkAndExpireMemos, canCloseShipment/closeShipment.
- `src/lib/domain/stateMachines.ts` — quarantine/clearance transition guards, oneMonthExpiry, isExpired.
- `src/lib/db/types.ts` — QuarantineCase `releasedAt?`, constants already in Stage4.
- `src/i18n/messages.ts` — 40+ ar/en keys (quarantine/clearance/closure).
- `src/ui/components/QuarantineTab.tsx` + `ClearanceTab.tsx` + `ClosureTab.tsx` — 3 detail tabs with role-gated actions.
- `src/app/shipments/[id]/ShipmentDetailClient.tsx` — 11→14 tabs (add quarantine/clearance/closure).
- `src/app/quarantine/page.tsx` + `src/app/clearance/page.tsx` — aggregated lists (active/expired stats).
- `src/app/page.tsx` — expiring memos (≤7d) + checkAndExpire on load.
- `tests/stage5.test.ts` — 14 tests covering all invariants.

## Verification
- `typecheck` pass
- `lint` 0 errors (40 warnings — pre-existing)
- `test` 73/73 (20 db +10 pwa +16 shipment +13 stage4 +14 stage5) 1.22s
- `build` 11 routes: `/` 8.83kB/388kB, `/shipments/[id]` 36.1kB/493kB, `/clearance` 6.21kB, `/quarantine` 3.99kB

## How to Test Locally
1. Create shipment → product → batches.
2. **Quarantine Import:** add quarantine IMPORT_CONDITION → quantity auto = batch qty; try duplicate → blocked.
3. **Quarantine Control:** create inspection with violation → quarantine CONTROL_INSPECTION with inspectionId; without inspectionId → blocked.
4. **Seals/Visits:** add seals (empty number allowed), visit without warehouse rep.
5. **Release:** release with CONTROL_INSPECTOR → blocked; with CONTROL_DIRECTOR → success + approvals + batch status.
6. **Clearance TEMP:** create TEMP memo → expiry +1 month, allowsCommercial false.
7. **Clearance FINAL:** try FINAL without scopes → blocked; with pending quarantine/REJECTED lab → blocked; with valid scope → success; try duplicate memoNumber → blocked.
8. **Transitions:** DRAFT→SIGNED_CONTROL (CONTROL_DIRECTOR) → APPROVED_DG (DG) → ISSUED; wrong roles blocked.
9. **Expiry:** set issueDate -40d → checkAndExpireMemos → EXPIRED.
10. **Closure:** with active quarantine → blocked; after release + FINAL ISSUED + no pending labs → canClose true → close → CLOSED.

## PWA Note
IndexedDB via Dexie, `LocalOnlyBanner` + `StorageWarning`. `localRoles` local-only, verified by unit test (no sync API).
