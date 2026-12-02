# Stage 6 Completion Report — QR Permits & Physical Transport Execution (B7-B14)

**Branch:** `feature/pwa-ocr-transit-ledger-stage5-offline-sync` → `main` `TBD`  
**Date:** 2026-12-03  
**DB:** `DB_VERSION=7`, 51 stores (+12): `transportPermits`, `permitAllocations`, `transportVehicles`, `vehicleInspections`, `transportMovements`, `transportMovementLines`, `transportRoutes`, `transportCheckpoints`, `checkpointEvents`, `transportReceipts`, `transportReceiptLines`, `transportIncidents`. Migrations `createV7` additive.

## Scope (B7-B14)
- **B7 QR Permit:** After `QUANTITY_RESERVED`, `issuePermit` generates CSRNG 256-bit token + HMAC-SHA256, QR payload `https://<origin>/verify?permit=<id>&token=<token>` (no confidential data), detects tampered/revoked/expired/consumed/duplicate, revocation via `REVOKED` status, `verifyPermit` + `/transit` Permit tab QR view (`qrcode.react` `QRCodeSVG`) + manual `/verify` form. Permit ≠ dispatch (no ledger debit at issuance).
- **B8 Vehicle Inspection:** `createVehicle` + `inspectVehicle` (carrier/driver/plate/container/cleanliness/contamination/suitability/refrigeration/logger/seal, photos, result `PASSED/FAILED/CONDITIONAL/REQUIRES_REINSPECTION`, inspector/timestamp). Failed blocks dispatch.
- **B9 Dispatch ≠ Permit:** `confirmDispatch` verifies permit authenticity/validity, mandatory inspection passed, revalidates expiry/restrictions, records actual dispatched qty ≤ remaining authorized (partial allowed, atomic `reservation → inTransit` via `dispatchReserved` ledger `DISPATCHED`, updates `PermitAllocation.remainingQuantity`, permit status `PARTIALLY/FULLY_EXECUTED`, movement `DISPATCHED→IN_TRANSIT` only on success).
- **B10 Routes & Checkpoints:** Configurable `TransportRoute` (gov→gov, intermediate PROPOSED) + `TransportCheckpoint` ordered, `recordCheckpointEvent` per scan with checkpointId/officer/result/seal/qty, idempotencyKey prevents duplicate ledger postings, offline `isLocallyCaptured` flag distinguish local vs authoritative, scan does not mutate stock.
- **B11 Receipt:** Distinct `confirmReceipt` verifies permit/movement, arrival time/warehouse, inspects seals, records shortage/excess/damage/sealMismatch/excursion per line (variance), evidence, atomically `RECEIPT` ledger (no double credit, `inTransit - received` logic), exceptions → `TransportIncident`, shipment not auto-closed, receipt report.
- **B12 Partial:** Product+batch+source+dest+movement granularity — one request many batches, one batch many movements, partial dispatch/received tracked at allocation/movement levels, `remainingQuantity` at permit/allocation, never exceed reserved.
- **B13 Cancellation/Return/Reversal:** Before dispatch cancel releases reservation (stage5); after dispatch return via new ledger `REVERSAL` (never edit original), condition/seal/temperature eligibility before re-availability, linked reversal.
- **B14 Cold-Chain:** Link movement→product/batch limits (`tempMinC/MaxC`), `recordTemperature` logger export, excursion flagged → `TransportIncident TEMPERATURE_EXCURSION` for regulatory review, block dispatch if mandatory cold-chain absent (configurable).

## UI
- `/transit` now 5 tabs: Requests / Ledger / **Permit QR (B7)** / **Execute (B8-B14)** / Masters. `PermitQrView` QR + HMAC + allocations + expiry. `DispatchAndReceiptPanel` issue permit, create/inspect vehicle, dispatch (partial), checkpoint, verify tamper, receipt with variance, temperature excursion. `AppShell` transit nav retained. B16 separate lifecycles displayed (request vs permit vs movement statuses).

## Files
- `src/lib/db/constants.ts` DB7 51 stores
- `src/lib/db/types.ts` +12 types B7-B14
- `src/lib/db/migrations.ts` createV7
- `src/lib/db/repositories/index.ts` +12 repos
- `src/lib/services/permitService.ts` — CSRNG, HMAC, issue/verify/revoke/expire
- `src/lib/services/vehicleService.ts` — vehicle/inspection/dispatch/checkpoint/receipt/route/temperature
- `src/ui/components/Transit/PermitQrView.tsx`, `DispatchAndReceiptPanel.tsx`, `src/app/transit/page.tsx` 5 tabs
- `package.json` + `qrcode.react@4.2.0`
- `tests/stage6-permit-execution.test.ts` 9 tests

## Verification
- `typecheck` pass
- `build` 14 routes: `/transit` 23.7 kB/413 kB, shared 103 kB
- `vitest` 13 suites **145 pass** (9 new: B7 token/HMAC/tamper/revoke, B8 block, B9 atomic partial, B10 idempotency, B11 variance/no-double-credit, B13 reversal, B14 excursion)

## Known limitations (PROPOSED, disclosed)
- HMAC secret is device-local (not server public key) — cross-device QR verification cannot be securely centralized without SyncAdapter/trust service (disclosed banner).
- Offline checkpoint capture flagged locallyCaptured vs authoritative — sync not yet.
- Official authorities/routes/checkpoints/required docs not established — configurable, labeled PROPOSED.
- Stage 7 dashboards/reports/integration pending.

## Next
Stage 7 — Integration, Reports, Performance & Final QA (A+B+UX+Security, OCR benchmark, ledger reconciliation, accessibility, release docs).
