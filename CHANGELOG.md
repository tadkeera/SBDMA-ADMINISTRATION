# Changelog

All notable changes to this project will be documented in this file.

## [0.7.0] — 2026-12-02 — Stage 7: Local Users & RBAC

### Added
- DB: `localUsers` store (DB_VERSION 2, migration createV2), LocalUser type (username unique lowercased, displayName, roleCode, passwordHash SHA-256, isActive, lastLoginAt).
- Auth: `sha256Hex` (SubtleCrypto + Node), `login`/`logout`/`getCurrentUser`/`requireSessionCapability` with session localStorage, audit login.
- User service: `createUser`/`updateUser`/`deleteUser`/`listUsers` with username regex, password ≥8, role existence, duplicate, delete-last-user guards.
- Seed: roles from canonical ROLES (11) + 3 default users admin/inspector/lab (Admin1234).
- UI: `/login` (demo alert), `/users` (CRUD, matrix RBAC, admin gate), `AuthContext`, `AppShell` header user chip + navUsers.
- i18n: navUsers + usersTitle etc., tests 5 new stage7 (unique, validation, login/isActive, delete guard, RBAC matrix) — total 82 passing.

### Notes
- Local-only auth, not secure. IndexedDB single-device.

## [0.6.0] — 2026-12-02 — Stage 6: Reports & Analytics (Local-Only)

### Added
- Report service `getReportBundle(filters)` — local IndexedDB aggregation, date/status/full-text filters, KPIs (shipments/quarantined/expired/expiring/closed/excursions/labRejected), breakdowns (byStatus/batchStatus/quarantineSource/labResult/memoType), tables.
- Reports page `/reports` — filters (from/to/status/query), KPI grid (8 cards), breakdown bars via `SimpleBar`, detailed tables (shipments/batches/memos), local-only disclaimer.
- Exporters `exportReportExcel` (5-sheet xlsx: Summary + Shipments + Batches + Quarantine + Clearance) + `exportReportPdf` (jspdf + autotable, KPI + shipments).
- i18n: 15+ new keys (Stage 6 ar/en), dependencies `xlsx`/`jspdf`/`jspdf-autotable`.
- Tests: 4 new stage6 tests (aggregation, query/status filter, date filter, local-only no external) — total 77 passing.

### Notes
- Reports are fully offline — no server upload. Excel/PDF generated in browser.
- Future: code-split heavy export libs to reduce `/reports` 239kB.

## [0.5.0] — 2026-12-02 — Stage 5: Quarantine, Clearance, Expiry & Closure

### Added
- Validators: quarantineCase/seal/visit, clearanceMemo, approval, regulatoryDecision schemas + TEMP allowCommercial refine + oneMonthExpiry/isExpired guards.
- Services: quarantineService (IMPORT_CONDITION full-quantity + CONTROL_INSPECTION with inspectionId, active-duplicate block, seals, unannounced visits, release with CONTROL_DIRECTOR/DG approvals + batch→RELEASED_FROM_QUARANTINE atomic), clearanceService (TEMP vs FINAL with one-month expiry, FINAL strict batchScopes/quantity/lab/active-quarantine blocks, memoNumber unique, role-gated SIGNED_CONTROL→APPROVED_DG→ISSUED, checkAndExpireMemos, canCloseShipment/closeShipment with pending/active/pending-lab blocks).
- Shipment detail: 3 new tabs — Quarantine (source, seals, visits, release), Clearance (TEMP/FINAL, status, batchScopes, approvals, expiry), Closure (closure rules, canClose check, close action) — total 14 tabs.
- Aggregated pages: `/quarantine` (all cases with active/visits stats) + `/clearance` (all memos with expired/issued stats + manual expire check) + dashboard expiring ≤7d alert with checkAndExpire on load.
- i18n: 40+ new keys (Stage 5 ar/en), types: QuarantineCase releasedAt.
- Tests: 14 new stage5 tests (full-quantity, inspection-required, seals optional, visits without rep, release role gates, TEMP expiry, FINAL blocks, multiple FINAL, role transitions, expiry, purposeConfigurable, closure blocks/success) — total 73 passing.

### Notes
- No invented fine amount — expiry alert only.
- Local-only, synthetic data only.

## [0.4.0] — 2026-12-02 — Stage 4: Inspection, Sampling, Laboratory & Cold Chain

### Added
- Validators: inspection, finding, sample, transfer, labReport, labVersion, temperatureRecord schemas.
- State machines: sample transitions, hasRequiredSamples, computeExcursion (product-specific).
- Services: inspectionService (inspections/findings/samples/transfers atomic, 1-per-batch, coverage), labService (lab reports + immutable versions, lab-only retest, cold-chain with product-specific excursion detection).
- Shipment detail: 4 new tabs — Inspections (with findings expandable), Samples (coverage %, transfers), Lab Reports (with version history expandable, retest lab-only), Cold Chain (logger, readings, excursion auto-detection, review).
- Lab page: aggregated reports with filter/stats.
- i18n: 30+ new keys (Stage 4).
- Tests: 13 new stage4 tests (inspection, per-batch sampling, coverage, transfers, lab immutable versions, lab-only retest, cold-chain product-specific, atomicity) — total 59 passing.

### Notes
- Lab retest authority exclusively with Laboratory roles — enforced.
- Historical lab versions immutable — append-only.
- Temperature limits product-specific — no global threshold.
- Local-only, synthetic data only.

## [0.3.0] — 2026-12-02 — Stage 3: Core Domain & Shipment Management

### Added
- Service layer `shipmentService.ts`: shipment CRUD + unique business keys + transitions, invoice/product/batch CRUD, document upsert/verify, paper handover, receipt, bundle/counts — all with atomic IndexedDB transactions and local audit events.
- Shipment list: search, status filter, product/batch/document/missing counters, create dialog with Import Dept disclosure.
- Shipment detail `/shipments/[id]` with 8 tabs: Invoices, Products, Batches, Documents, Handovers, Receipts, Traceability, Local Audit — plus edit and status transition.
- Products with product-specific temperature limits (no global threshold).
- Batches with full Shipment → Product → Batch traceability, Packing List manual entry, batch status state machine and transitions.
- Document registry with required/optional types, PENDING/RECEIVED/VERIFIED/REJECTED/MISSING, completeness %, missing → referred internally to Import (not returned to company).
- Paper handover workflow (no Import integration — manual From/To with physical ref).
- Receipt with completeness check and missing notes.
- i18n: 40+ new keys (ar/en), validators: invoice/product/batch/document/handover/receipt schemas with Arabic messages.
- Seed enriched (3 products/4 batches/8 docs/2 invoices).
- Tests: 16 new shipment tests (CRUD, uniqueness, transitions, traceability, missing handling) — total 46 passing.

### Notes
- Local-only — synthetic data only, local audit not trusted centrally.
- Stage 4 (Inspection/Lab/Cold-Chain) awaits explicit approval.

## [0.2.0] — 2026-12-02 — Stage 2: Application Foundation and PWA Shell

### Added
- Next.js 15 / React 19 / TypeScript Strict / Ant Design 5 / Zod / Vitest foundation.
- App Shell: responsive RTL sidebar (#3D52A1), header with search/locale/offline indicator, content area.
- Dashboard with stat cards, shipments preview, expiry alerts placeholder, system status.
- Shipments list with search/filter, Settings & Backup page, Offline page, placeholders for Lab/Quarantine/Clearance/Reports.
- PWA: `public/manifest.json` (ar/rtl, standalone), `public/sw.js` (App Shell cache only, offline fallback, skipWaiting), icons (192/512/maskable/apple).
- IndexedDB: `sbdma-ports-clearance-db` v1, 23 object stores with indexes, safe migrations, `openDB/withTransaction` wrapper, quota/blocked/abort handling, storage estimate.
- Repositories: `BaseRepository` + registry for all stores, validation boundary.
- Domain: state machines (batch/shipment/quarantine/clearance), business invariants, Zod validators, local RBAC (Deny-by-Default, workflow aids only).
- i18n: externalized `ar`/`en` messages, `useLocale` with `dir` switching, Asia/Aden formatters.
- Design tokens & AntD theme (#3D52A1 / #F6F6F6, radii, shadows, IBM Plex Sans Arabic / Inter).
- Backup/Restore: JSON export with SHA-256 checksum, strict import validation, preview, path-traversal & size guards.
- Synthetic seed data & dev helpers.
- Tests: 30 Vitest tests (DB schema/transactions/backup + PWA manifest/SW/icons/i18n).
- Docs: `docs/STAGE_2_REPORT.md`.

### Notes
- Local-only: IndexedDB single-device, no cross-device sharing, no trusted central audit — disclosed in UI & docs.
- No real operational data — synthetic only.

## [0.1.0] — 2026-12-02 — Stage 1: Discovery, Requirements, and Architecture Assessment

### Added
- `docs/STAGE_1_REPORT.md` with repository findings, reference UI analysis, evidence classification, proposed local-first PWA architecture, IndexedDB schema, state machines, role/permission matrix, screen map, backup/security model, test plan, risks, and delivery plan.
- `docs/OPEN_ISSUES.md` with architecture decisions, business questions requiring confirmation, and local-only limitations.
- Initial `README.md`.

### Notes
- Stage 1 is assessment/documentation only. No application code, database, PWA shell, or deployment was implemented.
