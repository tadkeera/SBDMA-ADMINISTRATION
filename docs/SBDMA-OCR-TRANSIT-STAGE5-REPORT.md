# Stage 5 Completion Report — Transit & Batch Ledger Foundation (B2-B6/B18)

**Branch:** `feature/pwa-ocr-transit-ledger-stage5-offline-sync` → `main` `TBD`  
**Date:** 2026-12-03  
**Prev:** Stage 4 `3e9ee52` (Review/Optimization/Viewer) + `create-by-file` `194c10b`  
**DB:** `DB_VERSION=6`, 39 stores (+7): `governorates`, `warehouses`, `transportRequests`, `transportRequestLines`, `batchLedgerEntries`, `batchReservations`, `batchBalanceProjections` — migrations additive `createV6`.

## Scope (B2/B3/B4/B5/B6/B18 foundation)
- **Master data (B2/B18):** Governorate (code unique, isActive) + Warehouse (code unique, governorateId, authorizedProductIds PROPOSED). Seed defaults (Aden/Sanaa/Taiz + WH-ADEN-1 etc). UI masters tab shows JSON; creation via `createGovernorate/createWarehouse` with governorate/warehouse active checks.
- **Transport Request (B2):** `Create shipment by uploaded file` remains; new `Transit Ledger` page `/transit` with `TransportRequestWorkspace`: source/dest governorate+warehouse selection (cross-check), purpose/employee, status lifecycle `DRAFT→SUBMITTED→UNDER_VALIDATION→AWAITING_APPROVAL→APPROVED→QUANTITY_RESERVED` (+ REJECTED/RETURNED/CANCELLED/EXPIRED), lines per `product+batch+quantity(integer base units)+unit`. Multi-product/batch per request, partial movements tracked per movement.
- **Eligibility (B3-8 checks):** per-line validation `validateRequestLine`: 1) batch/product/shipment existence, 2) Final-release basis (no TEMP alone), 3) not expired, 4) not rejected/quarantined/recalled/lab-rejected/active quarantine, 5) receiving warehouse active+authorized, 6) positive integer qty+unit, 7) ≤ available-to-reserve, 8) configurable limits. Statuses `Valid/Invalid/Insufficient_Balance/Expired/Restricted/NoFinalRelease/DestinationAuthIssue/RequiresManualReview` persisted per line, visible, never silent removal.
- **Ledger (B4):** Immutable append-only `BatchLedgerEntry` (id, batchId, productId, shipmentId, warehouseId, entryType, quantityDelta integer, referenceId, idempotencyKey unique, prevHash/hash chain, occurredAt). Formulas documented in UI + service: `NetEligible = FinalReleased − LabSamples − Destroyed − ReExported` ; `AvailableToReserve = NetEligible − PreviouslyDispatched − ActiveReserved` ; `AvailableToDispatch = ActiveReserved` ; `InTransit = Dispatched − Received`. Displayed as statistics + `LedgerView` chronological table with balances before/after. No double-count: dispatch converts reservation→inTransit atomically, receipt transfers inTransit→destination without double credit (REVERSAL via linked entry).
- **Integrity (B5):** Atomic `withTransaction([ledger,reservations,projections,audit])` readwrite, re-read balances inside tx, reject negatives, integer base units, idempotencyKey unique per operation (duplicate POST returns existing), no edit/delete of posted entries — correction via `REVERSAL` linked to original, audit all actors, hash-chain, reconciliation `reconcileBatch` (computed vs projection mismatches), `BatchBalanceProjection` rebuildable cache.
- **Approval & Reservation (B6):** Configurable role capabilities `transport:create/view/approve/dispatch/receive/inspect` added to `CONTROL_DUTY_OFFICER/CONTROL_INSPECTOR/CONTROL_DIRECTOR/ADMIN`. Lifecycle `APPROVED → QUANTITY_RESERVED` triggers atomic `reserveQuantity` per line; active reservations reduce `AvailableToReserve`; permit≠dispatch (dispatch in Stage 6); cancel/reject/expire releases active reservations via `releaseReservation`; partial approval reserves only approved lines; expiry/renewal configurable (no invented statutory duration).
- **UI (B15 foundation):** `/transit` tabs: Requests (create→validate→approve→reserve), Ledger (batch selector + balances + immutable statement), Masters. `AppShell` adds `Transit Ledger / النقل` nav (`SwapOutlined`). B16 separate lifecycles kept (request vs permit vs movement — permit/movement in Stage 6 PROPOSED).
- **Security/PWA:** Browser-local disclosure kept (“local-only — single device, not synchronized ledger” banner), offline queue not yet (Stage 6 SyncAdapter). No backend/cloud added.

## Files
- `src/lib/db/constants.ts` DB6 39 stores
- `src/lib/db/types.ts` + `migrations.ts` createV6
- `src/lib/db/repositories/index.ts` +7 repos
- `src/lib/domain/permissions.ts` +6 transport caps
- `src/lib/services/ledgerService.ts` — postEntry, computeBalances, reserve/release/dispatch/receive/reverse, reconcile
- `src/lib/services/transportRequestService.ts` — masters, request CRUD, 8-check validation, transitions
- `src/ui/components/Transit/LedgerView.tsx`, `TransportRequestForm.tsx`
- `src/app/transit/page.tsx`, `src/ui/components/AppShell.tsx` nav
- `tests/stage5-ledger.test.ts` 11 tests

## Verification
- `typecheck` pass
- `build` 14 routes: `/transit` 12.1 kB/400 kB, `/shipments` 9.8 kB, `/shipments/[id]` 52.2 kB, shared 103 kB
- `vitest` 12 suites **136 pass** (11 new ledger: B4 formulas, B5 idempotency/negative/integer/concurrency/reconciliation, B3 eligibility, B6 reserve/release/dispatch idempotency/reversal)

## Known limitations (PROPOSED)
- Routes/checkpoints master list not official — configurable, labeled PROPOSED until approved.
- QR/vehicle/checkpoint/dispatch/receipt/partial/cold-chain (B7-B14) deferred to Stage 6.
- Multi-device sync still local-only — reservation atomic only per device; cross-device requires shared authority service (disclosed, not silently added).
- `receiveInTransit` and `reverseEntry` minimal — full receipt workflow in Stage 6.

## Next
Stage 6 — QR Permits & Physical Transport Execution (B7-B14) + SyncAdapter local queue.
