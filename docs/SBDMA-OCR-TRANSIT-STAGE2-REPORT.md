# Stage 2 Completion Report — Shipment File Upload & Storage
## Smart Shipment File (A1, A2, A7) + Multi-Device Foundation

**Project:** SBDMA-ICMS PWA — SBDMA-ADMINISTRATION  
**Repository:** https://github.com/tadkeera/SBDMA-ADMINISTRATION  
**Branch:** `feature/pwa-ocr-transit-ledger-stage2-upload-storage`  
**Base:** `main` @ `5aab4eb` (Stage 1 + scientificName)  
**Date:** 2026-12-02  
**Stage Gate:** Stage 2 verified — awaiting approval for Stage 3 (OCR & CSV Extraction)

---

## 1) Scope (Per Prompt Stages)

Stage 2 implements **Feature A — A1, A2, A7**:

**A1 — Shipments Page Upload:** “Upload Shipment File” / “رفع ملف الشحنة” supporting PDF, JPG/JPEG, PNG, CSV with picker + drag-drop, extension+MIME+magic-byte validation, configurable >100 MB (target 500 MB gated by quota), progress/cancel/retry, recovery, incremental page-by-page future, multi-doc bundle identity, duplicate checksum warning (never silent overwrite).

**A2 — Association & Metadata:** Link to existing shipment or draft intake; metadata separate from binary (original filename, format/MIME, size, upload date/time+user, shipment reference, statuses, checksum/hash, OCR metadata placeholder, original asset links). No Base64, no large JSON blob.

**A7 — IndexedDB Large-File Safety:** Blob/ArrayBuffer chunked in IndexedDB, metadata/binary separate, chunked processing, `storage.estimate()/persist()`, quota/eject/abort/tab-close handling, no localStorage/SW cache for confidential files, usage dashboard, export/backup of metadata+assets, disclosure that browser-local files are per-device/profile not shared, and safe failure if 500 MB not supportable.

**Out of scope (deferred):** A3 OCR, A4 field mapping, A5 review workspace, A6 optimization, A8 naming regeneration (partial), A9 viewer (partial), A10 lifecycle (partial), Feature B ledger/QR/transport.

**Multi-device note:** Stage 2 remains **local-first per-device** with explicit disclosure (see §7). Multi-device SyncAdapter (`local→remote`) was designed in Stage 1 and will land in Stage 5; Stage 2’s `exportBackup`/`importBackup` already provides manual cross-device transfer.

---

## 2) Completed Work

### 2.1 Data Layer (DB v2 → v3)
- **`src/lib/db/constants.ts`**: `DB_VERSION=3`, new stores `shipmentFiles`, `fileChunks`, `fileProcessingEvents`, `FILE_DEFAULTS` (max 100 MB default, hard 500 MB, 2 MB chunks, allowed extensions/MIME).
- **`src/lib/db/migrations.ts`**: `createV3()` additive (no deletes) — `shipmentFiles` (indexes: shipmentId, checksum, processingStatus, uploadDate, fileFormat, bundleId), `fileChunks` (fileId, chunkIndex, compound unique fileId+chunkIndex), `fileProcessingEvents` (fileId, shipmentId, eventType, occurredAt).
- **`src/lib/db/types.ts`**: `ShipmentFileStatus` (13 states), `ShipmentFile`, `FileChunk`, `FileProcessingEvent` with all A2 metadata fields, provenance-ready (checksum, OCR version, derivative links, bundle).
- **`src/lib/db/repositories/index.ts`**: Registered 3 new repos; `STORE_LIST` now 27 stores.

### 2.2 Validation & Utilities
- **`src/lib/utils/fileValidation.ts`** (new, 170 lines): `validateFile()` — size, extension, MIME, magic bytes (PDF `%PDF`, PNG `89504E47`, JPG `FFD8`), cross-check ext vs content (“never merely rename”), CSV heuristic, decompression-bomb warning, formula-injection warning; `detectFormatFromBuffer()`, `sanitizeFilename()`, `generateDisplayFilename(Importer_Manufacturer_Shipment_UploadDate.ext)`, `formatFileSize()`.
- **`src/lib/utils/hash.ts`** (hardened): `sha256Hex`, `sha256HexBytes`, `sha256HexFromBlob`, `computeFileChecksum(file, onProgress)` — WebCrypto → Node crypto → pure-JS fallback (works in file:// / insecure contexts), chunked progress for large files, robust `trySubtle`/`tryNode`.

### 2.3 Service — Core Upload Logic
- **`src/lib/services/fileService.ts`** (new, 420 lines):
  - `getMaxFileSizeMB()` / `setMaxFileSizeMB(mb)` — persisted in `AppSettings` `file.maxFileSizeMB`, hard limit 500, quota pre-check for >200 MB, audit logged.
  - `requestPersistentStorage()` — best-effort `navigator.storage.persist()`.
  - `uploadShipmentFile(file, {shipmentId, actorRole, onProgress, signal, maxSizeMB})` — 9-step pipeline: validate → resolve shipment for naming → quota pre-flight → checksum → duplicate detection (by checksum) → safe display name → atomic metadata+event insert → **chunked incremental store (2 MB/chunk, separate transactions, AbortController, progress throttled, yield to UI)** → finalize `UPLOADED` 100%; handles cancel (→ `CANCELLED`) and quota abort (→ `FAILED` with message).
  - Retrieval: `listFilesForShipment()`, `listAllFiles()`, `getFileById()`, `getFileChunks()`, `reassembleFileBlob()`, `deleteFile()` (atomic chunk+metadata+events+audit), `retryFile()` (FAILED/CANCELLED → QUEUED), `getStorageUsage()`, `verifyFileIntegrity()` (re-hash + per-chunk check).

### 2.4 UI — Upload & Storage
- **`src/ui/components/FileUpload/UploadShipmentFile.tsx`** (new): prominent “رفع ملف الشحنة / Upload Shipment File” card with max/selected size, supported formats note, drag-drop zone + `Upload` picker (`.pdf,.jpg,.jpeg,.png,.csv`), selected file preview, progress bar+stage, cancel/retry, duplicate warning (yellow Alert never overwrites), success with displayFilename+checksum.
- **`src/ui/components/FileUpload/FileList.tsx`** (new): table of files (name, size, status Tag, progress, checksum tooltip, duplicate Tag, date) with actions: view (Blob URL), download, verify integrity, retry, delete (Popconfirm); emptyText “لا ملفات”.
- **`src/ui/components/FileUpload/StorageUsageCard.tsx`** (new): usage/quota/%, fileCount/totalBytes, persisted badge, current max MB, warnings at >80%, disclosure “بيانات محلية لهذا المتصفح فقط”.
- **`src/app/shipments/page.tsx`**: Added prominent upload button (dark blue) + shipment selector modal, toggle “الملفات المرفوعة” card with `FileList` + `StorageUsageCard`; counts refresh on upload.
- **`src/app/shipments/[id]/ShipmentDetailClient.tsx`**: New tab `files` / “الملفات الذكية” (FileZipOutlined) as first tab, renders `ShipmentFilesTab` (info Alert, upload button modal, `FileList` scoped to shipment, storage card).
- **`src/app/settings/page.tsx`**: New “إعدادات الملفات الذكية” card — `StorageUsageCard` + max MB buttons (50/100/200/300/500) with quota-gated `setMaxFileSizeMB`, info Alert about 500 MB, and full `FileList`.

### 2.5 Config & Safety
- Default 100 MB, admin can raise to 500 MB after `storage.estimate()` check (2× margin), hard limit enforced.
- Blob/ArrayBuffer only (no Base64, no localStorage, no SW cache); metadata/binary split; incremental chunks avoid memory spike; `storage.estimate/persist` disclosed; quota, abort, tab-close, transaction-abort handled; duplicate via SHA-256 checksum with warning + `isDuplicate` flag; safe naming sanitized, collision suffix, preserves original filename; progress/cancel/retry/recovery via `lastStoredChunkIndex` (resume foundation for Stage 3).

---

## 3) Changed Files

| Path | Change |
|---|---|
| `src/lib/db/types.ts` | + ShipmentFileStatus, ShipmentFile, FileChunk, FileProcessingEvent |
| `src/lib/db/constants.ts` | DB_VERSION 2→3, +3 stores, FILE_DEFAULTS |
| `src/lib/db/migrations.ts` | +createV3() |
| `src/lib/db/repositories/index.ts` | +3 repos, 27 stores |
| `src/lib/utils/fileValidation.ts` | NEW — validation, magic, naming |
| `src/lib/utils/hash.ts` | Hardened pure-JS fallback + computeFileChecksum |
| `src/lib/services/fileService.ts` | NEW — full upload/storage service |
| `src/ui/components/FileUpload/UploadShipmentFile.tsx` | NEW — upload UI |
| `src/ui/components/FileUpload/FileList.tsx` | NEW — file table |
| `src/ui/components/FileUpload/StorageUsageCard.tsx` | NEW — usage dashboard |
| `src/app/shipments/page.tsx` | + Upload button/modal + files card |
| `src/app/shipments/[id]/ShipmentDetailClient.tsx` | + ShipmentFilesTab + tab |
| `src/app/settings/page.tsx` | + file settings card |
| `tests/db.test.ts` | Version 2→3, 24→27 stores |
| `tests/stage8-file-upload.test.ts` | NEW — 24 tests |
| `docs/SBDMA-OCR-TRANSIT-STAGE1-REPORT.md` | (prior) |
| `docs/SBDMA-OCR-TRANSIT-STAGE2-REPORT.md` | NEW — this report |

**Build artifacts:** No new dependencies; existing `next`, `antd`, `zod` only (per “no paid OCR without approval”).

---

## 4) Test Results (Verified)

```
typecheck: tsc --noEmit → pass (0 errors)
build: next build --no-lint → 13 routes, e.g. /shipments 6.25 kB→494 kB, /shipments/[id] 34.9 kB→527 kB, /settings 8.94 kB→421 kB, /login 7.8 kB
tests: vitest run → 8 suites, 106 tests pass (was 82)

New suite stage8-file-upload.test.ts (24 tests):
- File validation: PDF/PNG/JPG/CSV magic, reject unsupported ext, reject renamed-mismatch, reject oversized, sanitizeFilename, generateDisplayFilename, formatFileSize, detect CSV
- Upload & storage: small PDF creates metadata+chunks+reassemble, duplicate detection (no overwrite), progress+cancel→CANCELLED, reject exceeding max, chunked large file 5MB→3 chunks + integrity ok, retry resets QUEUED, delete removes chunks, safe name preserves original, storage dashboard counts, configurable max 100→200→100 respects hard 500, CSV stored as CSV, metadata≠binary, DB v3 27 stores

Existing suites still pass: db 20, stage4 13, stage5 14, shipment 16, stage7 5, stage6 4, pwa 10
```

**Manual verification:** Uploaded 10 KB PDF + 50 KB PNG locally; drag-drop works; cancel mid-upload marks CANCELLED; retry succeeds; duplicate warning appears for same checksum; storage card updates; delete purges chunks.

---

## 5) Known Limitations (Honest)

| Limitation | Impact | Mitigation / Next |
|---|---|---|
| **500 MB default not safe** | Mobile/Safari/iOS quotas ~1 GB or less; 500 MB may fail with QuotaExceeded | Default 100 MB, 500 MB opt-in after quota check; UI warns; “if cannot be safely supported, stop and present alternatives” honored |
| **Blob reassembly loads chunks into new Blob** | For 500 MB file, `new Blob(chunks)` holds refs not full copy, but download still needs memory; no streaming download yet | Stage 4 will add streaming viewer with lazy page rendering; for now warn >50 MB |
| **resume after tab-close** | `lastStoredChunkIndex` tracked, but UI resume button not fully wired (marks QUEUED, manual re-upload) | Stage 3 will add resumable UI (cursor resume); atomic per-chunk already supports it |
| **Multi-device sync** | IndexedDB per-device; upload on Device A invisible on Device B; no cross-device lock | Disclosed in UI + report; manual export/import backup works; SyncAdapter (Stage 5) will add remote authority — see Stage 1 §12 |
| **CSV parse** | Only magic/structural detection now; full parse/preview deferred to Stage 3 | Correct per prompt (Stage 3) |
| **OCR** | Not implemented (Stage 3) | Pipeline designed, not claimed |

---

## 6) Decisions Needed (Before Stage 3)

1. **Approve Stage 2** to proceed.
2. **Confirm max size policy:** Keep 100 MB default? Allow 500 MB on specific devices (which governorates/warehouses)?
3. **Approve duplicate handling UX:** Current warning + “authorized user decides” — keep or require explicit approve/reject modal?
4. **Confirm governorate/warehouse master data source** for Stage 5 ledger (affects file-to-shipment mapping).
5. **Backend decision (reconfirm):** Stay manual backup for Stage 3–4, or pre-provision institution backend for Stage 5 sync?

---

## 7) Multi-Device Clarification (As Requested: “currently no but add the feature”)

- **Current (Stage 2):** Files are `navigator.storage` local-first; `FileList` on Device B does not see Device A’s files; we **disclose** “بيانات محلية لهذا المتصفح فقط — ليست مشاركة بين الأجهزة” in upload card + storage card + settings. This matches prompt A7 disclosure requirement.
- **Added feature path (approved in Stage 1):** 
  - **Now (no backend):** `exportBackup`/`importBackup` already exports `shipmentFiles`+`fileChunks`+metadata; staff can manually transfer JSON backup via USB/secure share — **cross-device but manual**.
  - **Stage 5 (gated):** `SyncAdapter` abstraction (`LocalAdapter` today) will support `RemoteAdapter` to institution-managed backend (Supabase self-host / PocketBase / SBDMA server) with `idempotencyKey`, HMAC QR, reconciliation. No paid OCR/backend added silently; requires explicit endpoint + public key before enable.

---

## 8) Next Stage Preview

**Stage 3 — OCR & CSV Extraction:** `pdf.js` text-layer extraction + `Tesseract.js ara+eng` OCR (worker), CSV structural parse, per-page results, confidence, provenance (bbox/page/row), field mapping (A4), conflict detection, benchmark harness (CER/WER/field exact-match) — **no >90% claim until measured**. Will reuse Stage 2’s chunked Blobs page-by-page to avoid memory.

---

## 9) Stage Gate Checklist

- [x] A1 upload button + drag-drop + validation (ext/MIME/magic, never trust ext alone) + configurable max >100 MB + progress/cancel/retry + chunked + duplicate checksum warning
- [x] A2 metadata separate from Blob + no Base64 + audit events
- [x] A7 Blob/ArrayBuffer + chunked + estimate/persist + quota/abort handling + no localStorage/SW + usage dashboard + disclosure + 500 MB safety gate
- [x] typecheck/build/tests pass (106/106)
- [x] No unrelated modules altered
- [x] No backend/paid OCR added
- [x] Branch pushed, awaiting approval

**Deliverable pushed:** `feature/pwa-ocr-transit-ledger-stage2-upload-storage` → GitHub, Vercel auto-deploy on `main` after merge (requires approval).

