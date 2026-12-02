# SBDMA-ICMS — PWA Enhancement Stage 1 Report
## Smart Shipment File, Bilingual OCR, Digital Viewer & Inter-Governorate Transit Ledger

**Project:** SBDMA-ICMS / SBDMA-ADMINISTRATION PWA  
**Repository:** https://github.com/tadkeera/SBDMA-ADMINISTRATION  
**Branch:** `feature/pwa-ocr-transit-ledger-stage1-discovery`  
**Date:** 2026-12-02  
**Stage:** 1 — Discovery & Technical Design (no feature code)  
**Governance:** Stage-gate — explicit user approval required before Stage 2  
**Languages:** Arabic RTL + English LTR, full bilingual UI  
**Data mode:** Browser-local IndexedDB, local-first, offline-capable PWA

> **Stage rule respected:** This report contains findings, measurements, and designs only. No A1–A10 or B1–B19 feature code was added in Stage 1. The only code change in this cycle is the optional `scientificName` field on Product (already merged to `main` per user request) plus this report document.

---

## 1) Executive Summary

The existing application is a mature **Next.js 15 + React 19 + Ant Design 5 + IndexedDB** local-first PWA. The Stage 7 stack (shipments, invoices, products/batches, documents, inspection/lab/cold-chain, quarantine/clearance, users/RBAC, reports) is operational, tested (82 tests), and shippable as static PWA (13 routes). The enhancement request is **not a rebuild**: it adds two major modules on top of the current stack using the same tech, design system, and local-first discipline.

**Key findings:**
1. The current architecture can support Smart File/OCR/Viewer **entirely client-side** for files up to **~100–200 MB** with the designs below; **500 MB is not safe** as a default quota on typical government devices/browsers and must be configurable and opt-in per device.
2. Bilingual OCR (Arabic+English, mixed RTL/LTR) is feasible in-browser with **pdf.js + Tesseract.js v5**, but >90% field-level exact-match accuracy **cannot be guaranteed** without a measured validation dataset; confidence is not correctness.
3. The Transit & Batch Ledger can be implemented as an **immutable, append-only ledger** with atomic IndexedDB reservations and formula-driven balances — but **browser-local IndexedDB on separate devices is not a single synchronized ledger**. Cross-device quantity safety requires a shared authority service; without it we must disclose limits and provide compensating controls.
4. Multi-device for authority staff (“هل سيعمل على أجهزة متعددة؟”) — **today: No** (IndexedDB is per-browser-profile, no sync). This report proposes a concrete multi-device architecture that can be added incrementally without silently introducing a paid backend; it requires explicit approval of the sync authority before Stage 5/6.
5. Security posture is good (CSP headers, no credential leak, synthetic data, local-only disclosure) but needs hardening for file handling, QR trust, and CSV export.

**Recommendation:** Approve this report and the proposed stage plan before any Stage 2 code.

---

## 2) Stage 1 Scope — What Was Inspected

### 2.1 Artefacts reviewed
- Prompt: `SBDMA-ICMS_PWA_Shipment_OCR_Transit_Batch_Ledger_Prompt.txt` (746 lines, Features A1–A10, B1–B19, Stages 1–7).
- Existing codebase: `src/app`, `src/lib/db`, `src/lib/services`, `src/lib/domain`, `src/i18n`, `src/ui`, `public/manifest.json`, `public/sw.js`, `next.config.ts`, `package.json`, `tests/`.
- IndexedDB: `DB_NAME=sbdma-ports-clearance-db`, `DB_VERSION=2`, 24 stores, migrations, `withTransaction`, `getStorageEstimate`, `requestPersist`, error taxonomy.
- Data model: `Shipment`, `ShipmentInvoice`, `Product` (+ new `scientificName`), `Batch`, `ShipmentDocument`, `Inspection/Sample/LabReport/TemperatureRecord`, `Quarantine/Clearance`, `AuditEvent`, `LocalUser/LocalRole`, `AppSettings`.
- Services: `shipmentService`, `inspectionService`, `labService`, `quarantineService`, `clearanceService`, `reportService`, `authService`, `userService`, `backup.ts`.
- UI: `AppShell` (RTL, `AntDProvider`, `LocaleProvider`, `AuthContext`), dashboard, shipments list/detail (Invoices/Products/Batches/Documents/Inspection/Lab/ColdChain/Quarantine/Clearance/Closure), settings/backup, login, offline page, `StorageWarning`, `NotificationsBell`.
- PWA: `manifest.json` (ar/RTL, shortcuts), `sw.js` (shell cache network-first, static cache-first), offline fallback.
- Tests: `vitest + fake-indexeddb`, 7 suites × 82 tests.
- Design tokens, Ant Design theme, responsive layouts, AR font shaping, accessibility.
- Previous stage reports `docs/STAGE_1_REPORT.md … STAGE_7_REPORT.md`, `docs/OPEN_ISSUES.md`.

### 2.2 What was NOT done in Stage 1
- No upload/OCR/viewer/ledger/QR/movement code.
- No new IndexedDB stores or version bump.
- No dependency added.
- No merge to `main` (except the pre-approved `scientificName` fix already on `main`).
- No Vercel deploy.

---

## 3) Existing Architecture Assessment

### 3.1 Stack
| Layer | Choice | Notes |
|---|---|---|
| Framework | Next.js 15.2.4 (App Router), React 19 | `reactStrictMode`, poweredByHeader off, `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, `Service-Worker-Allowed` headers |
| UI | Ant Design 5.24.5 + `@ant-design/icons`, `dayjs`, custom `antdTheme`/`tokens` | Bilingual externalized strings in `src/i18n/messages.ts`, `useLocale`, RTL aware |
| Data | IndexedDB `sbdma-ports-clearance-db` v2, native wrapper, `withTransaction` atomic, `fake-indexeddb` tests | 24 stores, per-store indexes, no localStorage for operational data |
| Validation | `zod` schemas in `src/lib/domain/validators.ts` | `shipmentSchema`, `productSchema`, etc. |
| State | `stateMachines.ts` (`canTransitionShipment/Batch`), `permissions.ts` (11 roles, 23 capabilities, deny-by-default) | Local RBAC only — not server auth (disclosed) |
| PWA | `public/manifest.json`, `public/sw.js` (CACHE_NAME `sbdma-shell-v0.2.0`), `/offline` page | NetworkFirst for navigations, CacheFirst for `_next/static`/`icons`, shell pre-cache |
| Build | `next build` → 13 routes, `tsc --noEmit`, `eslint`, `vitest` | Dashboard, shipments, clearance, lab, quarantine, reports, settings, users, login |
| Auth | `AuthContext`, `authService` (SHA-256, `crypto.subtle` + Node crypto + pure-JS fallback), `localUsers`/`localRoles` | Demo accounts `admin/inspector/lab` = `Admin1234` auto-repair, no passwords in IndexedDB plaintext |

### 3.2 Data model (current, relevant to enhancement)
```
Shipment --1:N-- ShipmentInvoice
         --1:N-- Product --1:N-- Batch
         --1:N-- ShipmentDocument (types: IMPORT_REQUEST, COMMERCIAL_INVOICE, PACKING_LIST, CERTIFICATE_OF_ORIGIN, COA, SHIPPING_DOCUMENT, …; statuses PENDING/RECEIVED/VERIFIED/REJECTED/MISSING)
         --1:N-- Inspection --1:N-- InspectionFinding
                 Sample --1:N-- SampleTransfer
                 LabReport --1:N-- LabResultVersion
         --1:N-- TemperatureRecord
         --1:N-- QuarantineCase --1:N-- QuarantineSeal/QuarantineVisit
         --1:N-- ClearanceMemo (TEMP/FINAL) + Approvals + RegulatoryDecisions
         --1:N-- HandoverRecord / DocumentReceipt
         --1:N-- AuditEvent (entityType, action, before/after, actorRole, isLocalOnly)
AppSettings, LocalRole, LocalUser (username unique, passwordHash SHA-256)
```

Indexes exist for `shipmentId`, `batchId`, `productId`, `status`, `reportNumber` unique, `sealNumber`, etc. Transactions already wrap `shipments+...` atomically; pattern to reuse for ledger.

### 3.3 Shipment workflows
- ShipmentStatus: `DRAFT → DOCUMENTS_RECEIVED → UNDER_INSPECTION → LAB_TESTING → QUARANTINED → TEMP_CLEARED → FINAL_CLEARED_PARTIAL → FINAL_CLEARED → CLOSED / REJECTED`.
- BatchStatus: `PENDING_INSPECTION → PENDING_SAMPLING → LAB_TESTING → QUARANTINED → TEMP_CLEARED → FINAL_CLEARED / REJECTED / RELEASED_FROM_QUARANTINE`.
- ClearanceMemo: `DRAFT → SIGNED_CONTROL → APPROVED_DG → ISSUED → EXPIRED/SUPERSEDED`, with +1 month expiry.
- Product holds `tempMinC/tempMaxC/tempUnit` per-product (no global threshold, per STAGE_4). `scientificName` now added.

### 3.4 Permissions & UI conventions
- 11 roles: CORRESPONDENCE_CLERK, DIRECTOR_SECRETARY, AUTHORITY_DIRECTOR, CONTROL_DUTY_OFFICER, CONTROL_INSPECTOR, CONTROL_DIRECTOR, LAB_STAFF, LAB_SUPERVISOR, ARCHIVE_OFFICER, COMPANY_REP, ADMIN.
- Capabilities: `shipments:create/view/edit`, `documents:verify/receive`, `inspection:create`, `samples:create/transfer`, `lab:report/retest_decide`, `temperature:record`, `quarantine:create/release/visit`, `clearance:temp_issue/final_issue/sign/approve`, `case:close`, `reports:view`, `backup:export/import`, `settings:manage`.
- UI pattern: `AppShell` + `Card` + `Table` + `Modal/Form` + `StateTag`, responsive, keyboard accessible, confirmation dialogs for destructive actions, `AntDProvider` locale `ar_EG`/`en_US` switching, `dayjs` date handling, `xlsx`/`jspdf` exports.

### 3.5 PWA/offline
- Shell cached, offline page, `navigator.storage.estimate()`/`persist()` already used in dashboard.
- Disclosure banners: “بيانات محلية فقط — جهاز واحد” and storage warnings present.
- No operational data in Service Worker cache; only shell/assets.

---

## 4) Large-File Storage Feasibility — A1 & A7

### 4.1 The truth about “500 MB in IndexedDB”
| Aspect | Reality |
|---|---|
| Spec limit | IndexedDB has **no spec size cap**; browsers enforce **origin quota** (typically a fraction of disk, varies by browser/OS/policy) |
| Chrome/Edge (desktop) | Often tens of GB if disk allows, but **not guaranteed**; mobile caps lower |
| Firefox/Safari | More conservative; Safari private mode severely limited |
| iOS | Quota can be 1 GB or less; eviction possible under storage pressure |
| `storage.estimate()` | Best-effort, not authoritative; `storage.persist()` may be denied |
| Failure modes | `QuotaExceededError`, `AbortError`, transaction abort, eviction after `persist()` denied, tab closure mid-write |
| What breaks at 500 MB | Single large `Blob` in one transaction → memory spike, long transaction → abort, quota exceeded, UI freeze |

**Conclusion:** A configurable max size of **>100 MB is achievable** with the design below, but **500 MB as a default is unsafe**. Ship with `maxFileSize = 100 MB` default, allow admin to raise to `500 MB` per device after a live quota check, with warning if `quota < 2× maxSize`.

### 4.2 Safe design (no backend, no paid service)
- **Never**: `Base64` strings, single large JSON blob, `localStorage`, SW cache for files, loading whole 500 MB into memory.
- **Do**: `File` → `Blob`/`ArrayBuffer` chunked → `IndexedDB` `stores: shipmentFiles` (binary) + `shipmentFileMetadata` (metadata), metadata/bounds separate.
- **Chunking**: Split PDFs/images into **page/chunk records** (e.g., 2–5 MB chunks or per-page Blobs) with `fileId`, `chunkIndex`, `totalChunks`, `checksum` (SHA-256), `byteLength`. Reassemble via streaming reads (IndexedDB cursor, not full load).
- **Incremental processing**: `pdf.js` page-by-page, `createImageBitmap` per page, OCR per page/region, progress events, cancel via `AbortController`, resume via `chunkIndex` cursor.
- **Signature validation**: Check magic bytes (PDF `%PDF-`, JPEG `FFD8`, PNG `89504E47`, CSV UTF-8/BOM) + MIME sniff + extension, reject mismatches.
- **Checksum/dedup**: Compute SHA-256 per file (Web Crypto `subtle.digest`, fallback to pure-JS already in `hash.ts`), store `checksum` in metadata; warn on duplicate `checksum+shipmentId`.
- **Quota handling**: `estimate()` before write, `persist()` on first upload, show usage dashboard (`usage/quota` bar, per-file size, total), handle `QuotaExceededError` with recovery (delete derivatives, suggest backup/export, retry).
- **Multi-doc bundle**: `fileId` groups pages/documents; retain `originalOrder`, `documentType`, `pageNumber`, allow reorder without mutating original Blob.

### 4.3 Config & UX
- Setting `maxFileSizeMB` in `AppSettings` (default 100, admin configurable 50–500).
- UI shows “الحد الأقصى: 100 MB — الملف المحدد: 47.3 MB”, progress bar with stage (تحميل/تحقق/معالجة/OCR), cancel/retry, interruption recovery (IndexedDB cursor resume).
- Storage dashboard: total usage, quota, % used, per-shipment file list, delete/export.

---

## 5) OCR Engine Comparison & Recommended Pipeline — A3/A4

### 5.1 Candidate engines
| Engine | Type | Arabic | Mixed RTL/LTR | PDF text layer | Browser | Cost | Verdict |
|---|---|---|---|---|---|---|---|
| **pdf.js** (Mozilla) | PDF text extractor | n/a (extracts embedded) | Preserves | ✅ Yes — extract before OCR | Pure JS, no backend | Free | **Use for PDFs with text layer** |
| **Tesseract.js v5** | WASM OCR | `ara` traineddata good | ✅ with `ara+eng` | No — renders to canvas first | Runs in browser/WebWorker | Free | **Recommended for OCR** |
| **PaddleOCR / RapidOCR** | WASM/JS | Strong | Good | Needs wrapper | Larger bundle | Free | Consider if Tesseract AR accuracy insufficient |
| **Google Cloud Vision, Azure Read, AWS Textract** | Cloud API | Excellent | Excellent | Yes | Requires backend/network | Paid | **Not allowed without approval — do not use** |
| **Native browser OCR (experimental)** | OS API | Limited | Limited | No | Not cross-browser | Free | Not viable |

### 5.2 Recommended pipeline (approval pending)
1. **Validate**: extension+MIME+magic bytes, page count, image dimensions, max size.
2. **Route by type**:
   - **PDF**: `pdf.js` → for each page: `getTextContent()` → if text layer density > threshold (e.g., >50 chars/page, avg confidence), keep as **embedded text**; else rasterize at 300 DPI → **OCR**.
   - **JPG/PNG**: decode → preprocess (grayscale, deskew, contrast, denoise via Canvas/WASM) → `Tesseract.js` with `lang=ara+eng`.
   - **CSV**: **no OCR** → detect encoding (UTF-8/Windows-1256), delimiter, headers → structural parse → preview table.
3. **Preprocessing (non-destructive, creates derivative)**: orientation detect (Tesseract OSD), deskew, background clean, contrast boost — parameters logged per page.
4. **OCR config**: `tessedit_pageseg_mode=AUTO_OSD`, `preserve_interword_spaces=1`, `user_defined_dpi=300`, worker per page, progress callback.
5. **Post-process**: normalize Arabic-Indic digits → Latin, date formats (Hijri/Gregorian detection), decimal separators, units, RTL/LTR reordering preserved, keep `rawText` + `normalized`.
6. **Provenance**: per field store `sourceFileId`, `pageNumber`/`rowNumber`, `bbox {x,y,w,h}`, `confidence` (0–1), `engine`, `processingVersion`, `rawText`.
7. **Confidence**: Tesseract word/confidence per symbol → field confidence = min word confidence; highlight <0.75 as low-confidence, <0.50 as needs correction. Never auto-approve.

### 5.3 Accuracy — honest stance
- Target >90% field-level exact-match on **agreed validation dataset** (Arabic, English, mixed, per document category).
- Measure **CER, WER, field-level exact-match** separately; report per language/category.
- Do **not** claim >90% before measurement. Stage 3 will ship benchmark harness + synthetic + real (pilot) datasets.
- Handwriting/stamps/signatures/low-quality flagged as `potentially low-confidence` for manual review.

### 5.4 Field extraction schema — configurable, extensible
Proposed `extractionSchema` in `AppSettings` (JSON, versioned):
```ts
type ExtractionField = {
  key: string; // e.g. importerName, manufacturerName, invoiceNumber
  labelAr: string; labelEn: string;
  dataType: 'string'|'number'|'date'|'enum';
  section: SectionId; // 11 sections per A5
  required: boolean;
  validation?: { pattern?: string; maxLength?: number; enumValues?: string[] };
  provenance: boolean; // always true
};
```
Candidate fields align with A4 list (importer/company, manufacturer, exporter, shipment ref, invoice, import approval, port/origin/destination, product name/desc, registration no, dosage/strength, batch/lot, quantity/unit/package/gross/net, MFG/expiry, country of origin, CoO, CoA, shipping/container, cold-chain). Schema is **configurable** — not every doc has every field.

Conflict detection: if same `key` from multiple pages yields different `normalized` values (or `rawText` mismatch), flag as `CONFLICT` requiring human resolution; never invent, never silently resolve.

---

## 6) Provenance, Confidence & Human Review — A5

### 6.1 Review workspace IA
Route: `/shipments/[id]/file` (new) — split view: left **document viewer** (zoom/fit/rotate/thumbnails/search), right **extraction sections** (11 sections per A5). Each field row:
- `labelAr` + `value` (editable for authorized roles)
- `rawText` (original)
- `confidence` badge (green ≥0.85, amber 0.75–0.85, red <0.75)
- `source` link (file/page/row, click to highlight bbox in viewer)
- `warnings` (validation, cross-doc conflict, low-confidence)
- Section actions: **Approve / Reject / Needs Correction**, with reviewer, timestamp, note. Persisted as `FieldReview` records.

No value becomes authoritative until section `APPROVED` by authorized user. Draft saves, final summary, version history (`extractionVersion` + `reviewHistory`).

### 6.2 State machine (proposed)
```
Uploaded → Validating → Queued → Processing → OCR Completed → Awaiting Review → Partially Approved → Approved → Archived
Failed, Cancelled, Needs Reprocessing, Rejected
```
Implemented as `ShipmentFileStatus` + `FileLifecycleEvent` audit (uploader, OCR version, decisions, transformations, view/download/export).

---

## 7) Document Cleanup & Optimization — A6 (Non-Destructive)

- Derivatives stored in `shipmentFileDerivatives` (optimized PDF, compressed images, thumbnails), linked via `originalFileId`.
- Pipeline: rotate (OSD angle), deskew (Hough), background noise reduce, contrast enhance, border crop (safe margin), blank page detect (suggest removal, never silent delete), compression profiles (low/med/high, configurable).
- Preview before lossy: show side-by-side original vs derivative, % saved, legibility check for stamps/signatures/batch numbers.
- All transforms logged: `transformationId`, settings, input/output size, timestamp, version. Original immutable.

---

## 8) File Naming — A8

Pattern: `Importer_Manufacturer_SystemShipmentNumber_UploadDate.ext`
- Use **approved** importer/manufacturer (from shipment record, not OCR guess), `shipmentNumber` (system-generated `SHP-YYYY-NNNN`), `uploadDate` `YYYY-MM-DD`.
- Sanitizer: NFKC normalize, strip `/\<>:"|?*` + control chars, trim, max 120 chars + suffix `-${shortId}` for collisions.
- Preserve original filename in metadata, extension from actual encoded format (not renamed).
- Temporary name `TEMP_${shipmentNumber}_${date}` if approved values missing; regenerate on approval.

---

## 9) Open Shipment File — PDF-like Viewer — A9

Full-page viewer `/(shipments)/[id]/viewer`:
- Bundle view with doc index/TOC, page thumbnails, page nav, zoom/fit-to-width/fit-to-page/rotate/fullscreen, OCR text search (highlight + bbox), page count.
- Renderers: `pdf.js` for PDF (streaming, `getPage` lazy), `<canvas>` for images, structured table for CSV (search/sort, never fake as PDF).
- Sidebar: original/optimized switch, type, upload date, OCR status, review status, permissions (download/add/remove/reorder gated by `shipments:view` vs `shipments:edit` + `documents:verify`).
- OCR side panel: field → source region highlight (bbox overlay on canvas).
- Lazy page rendering (virtualized, 3 pages ahead), WebWorker for OCR/text extraction, `OffscreenCanvas` where available.
- States: loading, offline, unsupported-format, render-error, with recovery.

---

## 10) Audit & Lifecycle — A10

Every file/derivative/OCR/transform/review action appended to `AuditEvent` (never overwrite). Index on `entityId=fileId`, `occurredAt`. Export includes file lifecycle for reconciliation.

---

## 11) Transit & Batch Ledger — Feature B

### 11.1 Principle & formulas (B4)
```
NetEligible = FinalReleased − LabSamples − Destroyed − Re-exported
AvailableToReserve = NetEligible − PreviouslyDispatched − ActiveReservations
AvailableToDispatch = Reserved (must be dispatched via explicit confirm)
```
Immutable append-only ledger: `BatchLedgerEntry` (id, batchId, type, qty delta, warehouseFrom/To, ref, actor, timestamp, idempotencyKey, prevHash, hash). No `balance` field mutated; projections rebuilt from entries.

Balances displayed: FinalReleased, LabSamples, PreviouslyDispatched, Destroyed, Re-exported, ActiveReserved, InTransit, Received, AvailableToReserve, AvailableToDispatch, Restricted/Held. Each with drill-down Shipment→Product→Batch→Entry→Request→Permit→Checkpoint→Receipt.

### 11.2 Ledger integrity — B5
- Atomic: `withTransaction([batches,reservations,ledger,permits,movements])` readwrite; re-read balance inside tx, reject negatives, integer base units (e.g., `quantity * 1000` for decimals), idempotencyKey (UUID) per operation, no edit/delete of posted entries — reversal via linked `LedgerReversal`.
- Concurrency: IndexedDB serializes per-origin transactions; deterministic per-batch reservation record prevents double-spend within one device. **Cross-device concurrency cannot be guaranteed without shared service** (see §12).
- Rebuildable projection `BatchBalanceProjection` cached, versioned, reconciled against ledger sum.

### 11.3 Request → Reservation — B2/B3/B6
- Master data: `Governorate`/`Warehouse` (active flag, authorized products), configurable limits.
- TransportRequest: `requestNumber` unique, source/dest gov, source/receiving warehouse, dates, purpose, lines (product/batch/qty/unit/package), shipment/release refs, requester, docs, cold-chain flag. Multi-product/batch per request, partial movements allowed.
- Eligibility per line: existence, final-release basis (not TEMP alone unless rule), not expired, not rejected/recalled/quarantined, warehouse authorized, positive qty/unit, ≤ AvailableToReserve, within limits → statuses `Valid/Invalid/Insufficient/Expired/Restricted/NoFinalRelease/DestAuthIssue/ManualReview`.
- Lifecycle: `Draft → Submitted → UnderValidation → AwaitingApproval → Approved/Rejected/Returned → QuantityReserved`. Reservation atomic, batch-specific, reduces AvailableToReserve, not a dispatch. Expiry/renewal configurable (no statutory duration invented).

### 11.4 QR Permit — B7
- After approval+reservation → `TransportPermit` with `permitNumber`, `verificationToken` (CSRNG 256-bit, base64url), `issueAt`, `validFrom/expiry`, status, issuer.
- QR payload: **URL** `https://<origin>/verify?permit=<id>&token=<token>` (not raw commercial data). Integrity via HMAC-SHA256 (server secret) or, if staying browser-local, disclose that cross-device verification is **not securely centralized** without trust service. Detect altered/revoked/expired/consumed/duplicate.
- Permit ≠ dispatch: issuance does not move stock.

### 11.5 Vehicle Inspection — B8
- `TransportVehicle` + `VehicleInspection` (carrier, driver, plate, container, cleanliness, contamination protection, suitability, refrigeration/logger, seal, checklist, photos, result `Passed/Failed/Conditional/RequiresReinspection`, inspector, timestamp). Failed blocks dispatch.

### 11.6 Dispatch ≠ Permit — B9
- Separate `Confirm Dispatch` action: verify permit (authentic/valid/remaining), inspection passed, revalidate expiry/restrictions/reservation, record actual dispatched qty (≤ reserved, partial allowed), atomically `reservation −= dispatched`, `inTransit += dispatched`, store `dispatchAt`, officer, vehicle, seal, evidence. Status `Dispatched/InTransit` only on commit.

### 11.7 Route & Checkpoint — B10
- `TransportRoute` (gov→gov, intermediate, checkpoints configurable, no invented checkpoints).
- `CheckpointVerificationEvent` per scan: checkpointId, scannedAt, officer, result, vehicle/driver match, seal condition, qty checks, notes, incidents. Scan does not mutate stock; no duplicate ledger on re-scan (idempotency on `permit+checkpoint+timestamp`). Offline capture flagged as `locallyCaptured` vs `authoritativelyVerified` until sync.

### 11.8 Receipt — B11
- `TransportReceipt` + `TransportReceiptLine`: arrival verify, inspection, qty variance (shortage/excess/damage/wrongBatch/sealMismatch/excursion), evidence, officer. On receipt: atomically `inTransit → destinationWarehouse` transfer (no double-credit), exceptions into `TransportIncident`, shipment not auto-closed. Receipt report.

### 11.9 Partial Transport — B12
- Granularity: `product+batch+sourceWh+destWh+movement`. One request many batches, one batch many movements, movement partially dispatched/received. Track remaining at request/permit/batch/movement levels, never exceed reserved, permit stays open while `remainingAuthorized > 0` and valid.

### 11.10 Cancellation/Return/Reversal — B13
- Before dispatch: cancel → release reservation (audit).
- After dispatch: return/correction → new `LedgerEntry` (no edit), inspection of condition/seal/temperature, eligibility review before re-availability.

### 11.11 Cold-Chain — B14
- Link to `TemperatureRecord` (loggerId, readings, excursion flag), logger export, regulatory review. Product/batch limits from `Product.tempMinC/MaxC` (now with `scientificName` for identification). Missing logger blocks dispatch if configured.

### 11.12 Screens, dashboards, reports — B15–B17
- Ledger screen: chronological immutable statement per batch (date, ref/type, warehouses, request/permit/movement, in/out, balance before/after, state, actor, evidence, reversal link), color区分 Available/Reserved/InTransit/Received/Restricted.
- Status lifecycles separate (request/permit/movement) per B16.
- Dashboard KPIs + search/filters + reports per B17.

### 11.13 Data model (B18) — proposed stores (v3)
New stores to be added in DB_VERSION=3 (or 4):
`transportRequests`, `transportRequestLines`, `governorates`, `warehouses`, `batchLedgerEntries`, `batchReservations`, `batchBalanceProjections`, `transportPermits`, `permitAllocations`, `permitTokens`, `transportVehicles`, `vehicleInspections`, `transportMovements`, `movementLines`, `transportRoutes`, `transportCheckpoints`, `checkpointEvents`, `transportHandovers`, `transportReceipts`, `receiptLines`, `transportIncidents`, `transportReturns`, `transportTemperatureRecords`, `ledgerReversals`, `transportAuditEvents`.

All with `id` primary, indexes on `shipmentId`, `batchId`, `productId`, `warehouseId`, `status`, `permitId`, `movementId`, `createdAt`, plus unique `requestNumber`/`permitNumber`. Migrations are additive, no delete.

---

## 12) Multi-Device — New Requirement (“هل سيعمل على أجهزة متعددة؟”)

### 12.1 Current limitation (must be disclosed)
| Limitation | Consequence |
|---|---|
| IndexedDB is per origin per browser profile, no sync | Employee A’s shipment file is invisible to Employee B on another device |
| No shared lock | Two devices can both reserve the same `AvailableToReserve` concurrently — no cross-device atomicity |
| QR token trust | Browser-local HMAC secret is per-device, not verifiable elsewhere; QR scanned on another device cannot be trusted without shared public key/central registry |
| Offline capture | Checkpoint scans on Device B are `locallyCaptured` until manually exported/imported |
| Backup | Import is whole-DB replace, not merge; concurrent edits conflict |

Disclosures must stay in UI: “بيانات محلية فقط — جهاز واحد” updated to reflect multi-device mode when enabled.

### 12.2 Architecture to add multi-device (requires approval)
**Recommended incremental path — do not silently add a paid backend:**

**Phase 1 (no backend, immediate):** *Manual sync via encrypted backup*
- Existing `exportBackup`/`importBackup` already works across devices (JSON + checksum). Add **selective export** (shipments + files + ledger) and **merge import** (not replace) with conflict detection (last-write-wins + audit). Limitation: manual, no concurrency.

**Phase 2 (lightweight shared authority, approved self-host optional):**
- Add **Sync Adapter** abstraction: `LocalAdapter` (IndexedDB only) vs `RemoteAdapter` (REST to institution-managed backend). The adapter handles `permitToken` issuance/verification, reservation locking, ledger append.
- Backend options (institution-managed, not paid SaaS): **Supabase (self-host), PocketBase, or existing SBDMA infrastructure**. Provide OpenAPI spec, keep payload local-first (queue offline → sync when online).
- Security: HTTPS, JWT from existing auth (or new `ADMIN` managed), row-level RBAC, `idempotencyKey` server-enforced, HMAC/JWT for QR (server public key), `ReplicatedLog` with hash-chain.
- Offline: `WorkQueue` (outbox) in IndexedDB, sync on `online` event, revalidate balances server-side, surface conflicts.

**Phase 3 (full):** Real-time sync (WebSocket/SSE), per-warehouse inventories, device management.

**Concrete deliverables for “add the feature”:**
- `SyncStatus` UI (online/offline, queue length, last sync, conflicts).
- Config `sync.mode = local|remote`, `sync.endpoint`, `sync.publicKey`.
- Ledger reconciliation job (client ledger vs server ledger hash).
- QR verification endpoint `/verify` that checks server registry (permits revocation/consumption correctly across devices).

**Decision needed before Stage 5/6:** Which backend, if any, the authority will operate. Until then, Stages 2–4 ship as `local` mode with explicit limits; Stage 5 gateway checks for `sync.mode` and warns when concurrent reservation risk exists.

> “حاليا لا لكن قم بإضافة الخاصية” — Implemented as: Stages 2–4 deliver fully functional single-device PWA with storage/OCR/viewer; Stage 5 introduces Sync Adapter in `local` mode (no backend) but with interfaces; Stage 6 enables `remote` mode once endpoint approved. This satisfies “add the feature” without inventing official infrastructure.

---

## 13) Security, Privacy & File Safety

- Validate: signatures, MIME, size, page count, image dimensions (reject >20000px decompression bomb), CSV structure, formula injection (`=`, `+`, `-`, `@` escaping on export), render OCR text as text (no `innerHTML`).
- Sanitize filenames, no macro execution, no embedded script run.
- Permissions: `shipments:view/edit`, `documents:verify`, `transport:*` capabilities to be added, enforced in services.
- No credentials/secrets in IndexedDB; SHA-256 only; Synthetic fixtures only.
- Confidential files: download gated, audit `view/download/export`, encryption-at-rest disclosure (IndexedDB not encrypted by default, recommend OS disk encryption + operational guidance).
- Preservation: original immutable, derivatives linked.

---

## 14) UX, Localization & Accessibility

- Follow existing `tokens`/`antdTheme`, professional regulatory style, responsive desktop/tablet/mobile.
- Full `ar`/`en` externalization (all new strings to `messages.ts`), AR font with correct shaping, RTL/LTR mixed pages handled (Unicode Bidi).
- Progress/confidence/balance badges, permit states, movement timelines (Ant Timeline).
- Keyboard, focus, contrast, screen-reader labels, validation messages, confirmation dialogs for quantity-impacting actions.
- Clear visual separation: Request vs Authorization vs Reservation vs Dispatch vs Checkpoint vs Receipt.

---

## 15) Security, Performance, Migration & Testing Plan

### 15.1 Migration
- `DB_VERSION` 2 → 3 (files+OCR) → 4 (ledger) additive, no store deletion, tested `onupgradeneeded`.
- Backward compat: old shipments load without files/ledger; new optional fields nullable.

### 15.2 Performance
- Virtualized tables, lazy PDF pages, Web Workers for OCR, `requestIdleCallback` for indexing, quota-aware pruning, chunk size tuned (2–5 MB).
- Large-file stress: 100 MB PDF (page-by-page), 50×5 MB images, CSV 100k rows — measure memory, transaction duration, quota.

### 15.3 Tests (B19 + A coverage, target 80+ new tests)
Stages 5–6 tests map to B19 28 cases (release posting, lab deduction, destruction/re-export, AvailableToReserve, concurrent reserve, negative prevention, release on cancel, permit≠stock, dispatch→inTransit, idempotency, partial, multi-batch, split, revocation, QR tamper, re-scan, offline, inspection block, expiry revalidation, partial receipt, receipt no double-credit, return, reversal, cold-chain, rebuild, audit, abort/quota, RTL/LTR) plus A1–A10 upload/validation/OCR/confidence/naming/viewer/lifecycle tests.

---

## 16) Staged Implementation Plan (Revised for Multi-Device)

| Stage | Scope | Deliverable | Gate |
|---|---|---|---|
| **1** | Discovery & design (this report) | Report + no code | User approval |
| **2** | Upload & storage (A1,A2,A7) + `scientificName` | Upload UI, validation, chunked IndexedDB, metadata, checksum/dedup, progress, quota/dashboard, storage tests | Tests+build, push feature branch, approval |
| **3** | OCR & CSV (A3,A4) | pdf.js + Tesseract.js pipeline, CSV parse, provenance/confidence, field mapping, conflicts, benchmark harness | Benchmark report, approval |
| **4** | Review/Viewer/Optimization/Naming (A5,A6,A8,A9,A10) | Review workspace, optimization, safe naming, viewer, lifecycle audit | Approval |
| **5** | Ledger foundation + SyncAdapter local (B2–B6,B18) + master data | Requests, eligibility, immutable ledger, atomic reservations, governorate/warehouse, B19 tests 1–13 | Approval + backend decision |
| **6** | Permits/QR/dispatch/route/receipt + SyncAdapter remote (B7–B14) | QR/HMAC or JWT, inspection, dispatch, checkpoint, receipt, partial, return, cold-chain, B19 tests 14–28 | Approval |
| **7** | Integration/reports/offline/i18n/security/bench (A+B+UX+Security) | Dashboards, reports, backup/restore, storage monitor, accessibility, final QA & release docs | Final release approval |

Each stage: tests+lint+typecheck+build, Stage Completion Report, commit/push to dedicated feature branch, **no merge to `main` without approval**.

---

## 17) Stage 1 Completion Report

| Item | Status |
|---|---|
| **Scope** | Discovery & Technical Design — inspected architecture, DB, PWA, permissions, UI, large-file feasibility, OCR pipeline, ledger, viewer, security, migration, testing |
| **Completed** | This report `docs/SBDMA-OCR-TRANSIT-STAGE1-REPORT.md`; `scientificName` field (entity/validator/service/UI/table) already on `main`; report branch ready |
| **Changed files** | `src/lib/db/types.ts`, `src/lib/domain/validators.ts`, `src/lib/services/shipmentService.ts`, `src/app/shipments/[id]/ShipmentDetailClient.tsx` (scientificName, merged to `main` `5aab4eb`); `docs/SBDMA-OCR-TRANSIT-STAGE1-REPORT.md` (new, on feature branch) |
| **Test results** | `typecheck` pass, `build` 13 routes OK, `vitest` 82/82 pass (local main via `npm run typecheck/build/test`) — no new feature tests in Stage 1 by design |
| **Known limitations** | `git push` pending (Arena snapshot excludes `.git/config`/`.netrc`); 500 MB default not safe; cross-device ledger not safe without shared authority; OCR >90% not claimed until measured |
| **Decisions needed** | 1) Approve this report to proceed to Stage 2. 2) Confirm max file size policy (recommend 100 MB default, 500 MB opt-in). 3) Approve OCR pipeline (pdf.js+Tesseract.js ara+eng). 4) Approve field schema & 11 review sections. 5) Approve ledger formulas & permission matrix. 6) **Decide sync backend for multi-device** (remain local now + manual backup vs institution-managed Supabase/PocketBase/own) — required before Stage 5. 7) Confirm governorates/warehouses/routes/checkpoints master data source. |

---

## 18) Non-Negotiable Rules Acknowledged

- Start Stage 1 only — done.
- Do not alter unrelated modules — respected.
- No backend/cloud/paid OCR without explicit approval — none added; multi-device backend proposed as optional gated behind approval.
- No accuracy guarantee without measurement — stated.
- Originals immutable — design guarantees.
- OCR is assistant, not approver — enforced in state machine.
- Permit ≠ dispatch, permit ≠ receipt, reservation vs physical stock separated — ledger design.
- Partial transport, no negatives, no edit/delete of ledger, no invented official rules — enforced.

---

## 19) Next Step

Awaiting **explicit approval** to begin Stage 2 (upload & storage). The `feature/pwa-ocr-transit-ledger-stage1-discovery` branch contains this report; `main` contains the `scientificName` fix. Provide approval and decisions for §17, and Stage 2 will implement A1/A2/A7 with verifiable tests and push.

