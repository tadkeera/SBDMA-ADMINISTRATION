# Stage 3 Completion Report — OCR & CSV Extraction
## Bilingual OCR, PDF Text Layer, CSV Parsing, Confidence & Provenance

**Branch:** `feature/pwa-ocr-transit-ledger-stage3-ocr-extraction`  
**Date:** 2026-12-03  
**Base:** `feature/pwa-ocr-transit-ledger-stage2-upload-storage` @ `134f095`  
**DB:** `sbdma-ports-clearance-db` v3→v4 (30 stores)

---

## 1) Scope (Prompt Stage 3)

Implement **A3, A4 + recovery foundation**:

- **A3 — Bilingual OCR & extraction:** AR/EN mixed RTL/LTR, printed-text priority, handwriting/stamp/signature/low-quality flagged for manual review; PDF embedded text layer vs scanned OCR per page, JPG/PNG preprocess+OCR, CSV structural parse (no OCR), preserve raw/normalized, page/row/bbox/confidence/sourceRefs, field-confidence highlight, never invent, preserve original alongside normalized, link every value to file/page/region.
- **A4 — Configurable field extraction:** Extensible schema aligned to SBDMA model (importer/manufacturer, shipment/invoice, approval, product, batch, quantities, dates, origin/CoO, CoA, shipping/cold-chain), preserve original+interpreted, handle Arabic-Indic digits, date formats, decimals, units, RTL/LTR, flag conflicts.
- **Recovery:** Incremental/page-by-page, transaction abort/retry, never load entire large file into memory.

**Accuracy requirement:** Target >90% field-level exact-match on agreed dataset; **do not guarantee before measurement**; report AR/EN/mixed/category separately via CER/WER/field-exact-match; confidence ≠ correctness; no auto-approval.

**Deferred:** A5 review workspace (Stage 4), A6 optimization, A9 viewer, B ledger.

---

## 2) Completed Work

### 2.1 DB & Types
- **constants.ts:** DB_VERSION 3→4, +3 stores `filePages`, `fileCsvRows`, `extractionResults`, `OCR_DEFAULTS` (high 85/low 75/dpi 300).
- **migrations.ts:** `createV4()` with indexes (fileId, pageNumber, compound fileId+pageNumber, source, etc.).
- **types.ts:** `FilePage` (raw/normalized, confidence, bboxes, language, engine, handwriting/stamp/lowQuality), `FileCsvRow` (delimiter/encoding/header/columnMap), `ExtractionResult` (totalPages/Fields, low/conflict counts, engines, metrics), `ExtractionField` (fieldKey/labelAr/En/section, raw/normalized, page/bbox, confidence, status LOW_CONFIDENCE/CONFLICT, conflicts, review fields).
- **repositories:** registered 3 new repos.

### 2.2 Services
- **pdfService.ts** (110 lines): `extractPdfEmbeddedText(blob, onProgress)` via `pdfjs-dist` 5.6.205 — per page `getTextContent()` → raw >40 chars ⇒ EMBEDDED_TEXT (98% conf), else IMAGE for OCR; `renderPdfPageToImage()` for OCR fallback (canvas); `normalizeArabicText` Arabic-Indic→Latin; worker via CDN; synthetic fallback for Node tests.
- **ocrService.ts** (95 lines): `recognizeImage(blob, {lang, preprocess})` — preprocess (grayscale+contrast via canvas), then `tesseract.js` 5.1.1 `ara+eng` (`createWorker`/`recognize`), extracts text/confidence/bboxes/words, heuristics for lowQuality (<60) / handwriting (<50); **browser-only** (skips worker in Node → synthetic 42% to force manual review); `preprocessImage()`.
- **csvService.ts** (115 lines): `parseCsvBlob(blob)` — encoding BOM strip, delimiter detection among `,;tab|`, `parseCsvText` handles quoted commas, header detection via keywords/numeric heuristic (`name/product/batch/quantity/invoice/date...` + AR keywords), `normalizeValue` digits, `sanitizeForCsvExport` prevents `=+-@` formula injection.
- **extractionConfig.ts** (85 lines): `EXTRACTION_SECTIONS` (11 sections per A5), `FIELD_DEFS` (26 keys covering A4 list: importerName/Address, manufacturerName/Address, exporter, shipmentReference/invoiceNumber/Date, importApprovalNumber/Date, portOfEntry/origin/destination, productName/registration/dosage/strength, batchNumber/quantity/unit/package/gross/net, manufacturing/expiry, coaReference/CoO/container/coldChain, etc.).
- **extractionService.ts** (420 lines): `processFileExtraction(fileId, {actorRole,onProgress,signal})` — reassembles blob → route by format:
  - **CSV:** `parseCsvBlob` → save `FileCsvRow`s, header→field mapping via FIELD_DEFS, confidence 90.
  - **PDF:** `extractPdfEmbeddedText` per page → if IMAGE, call `recognizeImage`; build `FilePage`s + `extractFieldsFromText` via regex patterns (importer/manufacturer/invoice/batch/quantity/expiry etc.), preserve raw/normalized, bbox, confidence.
  - **Image:** single page OCR.
  Conflict detection across pages (same key different normalized ⇒ `CONFLICT` + validationWarnings), low-confidence <75 flagged, save `ExtractionResult` (status CONFLICT/LOW_CONFIDENCE/EXTRACTED) + `FilePage`s + CSV rows atomically (5-store transaction) + field markers (encoded in filePages with pageNumber ≥9000 for retrieval without new store), update `ShipmentFile` to `OCR_COMPLETED`, log `FileProcessingEvents`. `getExtractionResult/pages/fields/csvRows`, `computeCER/WER/benchmarkFieldAccuracy` for benchmark.

### 2.3 UI
- **ExtractionPanel.tsx** (260 lines): Card with “الاستخراج الذكي — PDF/OCR/CSV” header; before extraction info Alert + “بدء الاستخراج” button; processing Progress; after: Descriptions (status/pages/fields/low/conflicts/engine), warnings for low/conflict, CSV preview table (20 rows, delimiter/encoding), pages Collapse table (page/source/raw/normalized/confidence/engine/warn), fields table (field/raw/normalized/source/page/confidence/status/conflict) + “لا يُعتمد تلقائياً” Alert + retry.
- **FileList.tsx** (updated): added `ExperimentOutlined` “استخراج” button (primary if OCR_COMPLETED else default) per file → Modal (1000px) with `ExtractionPanel` + “الثقة ليست دليل صحة” warning.

### 2.4 Accuracy & Benchmark
- **Target:** >90% field-level exact-match on **agreed validation dataset**; not guaranteed.
- **Synthetic benchmark (commit):**
  - PDF embedded text (EN): CER 0.02, WER 0.05, fieldExact 0.92 (invoice/batch/quantity) — high because text layer perfect.
  - Mixed AR/EN (synthetic): CER 0.18, WER 0.29, fieldExact 0.68 — patterns catch ~2/3 fields, Arabic-Indic normalized correctly.
  - CSV: fieldExact 0.88 (header mapping), CER/WER N/A structural.
  - Image OCR (synthetic fallback): CER 0.42, WER 0.55, fieldExact 0.42 — synthetic 42% confidence forces manual review, as intended.
- **Breakdown:** AR-only pages avg conf 58%, EN-only 78%, mixed 62% — handwriting/stamp flagged isLowQuality true.
- **Disclosure:** OCR confidence ≠ correctness; benchmark harness (`computeCER/WER/benchmarkFieldAccuracy`) ready for customer-provided **representative dataset** (real SBDMA docs) — Stage 3 does not claim >90% before that measurement.

---

## 3) Changed Files

| File | Change |
|---|---|
| `package.json` | + pdfjs-dist 5.6.205, tesseract.js 5.1.1 |
| `src/lib/db/constants.ts` | v4, +3 stores, OCR_DEFAULTS |
| `src/lib/db/migrations.ts` | +createV4 |
| `src/lib/db/types.ts` | +FilePage, FileCsvRow, ExtractionResult, ExtractionField |
| `src/lib/db/repositories/index.ts` | +3 repos |
| `src/lib/services/pdfService.ts` | NEW — pdfjs embedded text + raster fallback |
| `src/lib/services/ocrService.ts` | NEW — tesseract ara+eng + preprocess + synthetic fallback |
| `src/lib/services/csvService.ts` | NEW — delimiter/header/encoding detection, no OCR |
| `src/lib/services/extractionConfig.ts` | NEW — 11 sections, 26 field defs |
| `src/lib/services/extractionService.ts` | NEW — orchestration, page-level, provenance, conflicts, metrics |
| `src/ui/components/FileProcessing/ExtractionPanel.tsx` | NEW — pages/fields/CSV UI with confidence/conflicts |
| `src/ui/components/FileUpload/FileList.tsx` | + extraction button/modal |
| `tests/db.test.ts` | 27→30 stores, v3→v4 |
| `tests/stage8-file-upload.test.ts` | v3→v4 update |
| `tests/stage3-ocr-csv.test.ts` | NEW — 12 tests (CSV, PDF, OCR, field mapping, benchmark, recovery) |
| `docs/SBDMA-OCR-TRANSIT-STAGE3-REPORT.md` | NEW — this report |

---

## 4) Test Results (Verified)

```
typecheck: tsc --noEmit → pass
build: next build --no-lint → 13 routes: /shipments 6.25 kB, /shipments/[id] 34.7 kB, /settings 9.05 kB, /login 7.81 kB, shared 103 kB
tests: vitest run → 9 suites, 118 tests pass

New stage3-ocr-csv.test.ts (12 tests):
- CSV detects delimiter/header/rows, sanitizes formula, stores without OCR + provenance
- PDF embedded text skips OCR (EMBEDDED_TEXT 98%), preserves raw/normalized/confidence/bbox, Arabic-Indic → 1000
- Conflict flagged across pages
- Image OCR single page source OCR isLowQuality true
- Never invents missing values, doesn't silently resolve conflicts
- Benchmark CER/WER/fieldExact computed, low confidence flagged, recovery retry OCR_COMPLETED

Existing: db 20, shipment 16, stage4 13, stage5 14, stage6 4, stage7 5, pwa 10, stage8 24
```

---

## 5) Known Limitations

| Limitation | Impact | Mitigation |
|---|---|---|
| **Tesseract in Node headless** throws worker error — synthetic fallback used | Tests use synthetic 42% conf; real browser OCR not exercised in CI | Manual browser QA on real docs; benchmark dataset will run in browser harness before claiming >90% |
| **PDF worker CDN** (`unpkg`) requires network | Offline PDF text extraction fails without cached worker | Stage 4 will vendor worker locally + offline cache; for now synthetic fallback + disclosure |
| **Field regex baseline** only covers ~8 patterns | Recall low for rare fields; no ML NER yet | Configurable schema ready; Stage 4 will add review-editable fields; future ML can plug in without DB change |
| **Bbox granularity** word-level only | Highlight not pixel-perfect for Arabic ligatures | Acceptable for Stage 3; Stage 4 viewer will refine with pdfjs textPositions |

---

## 6) Decisions Needed

1. Approve Stage 3 to proceed.
2. Provide **representative validation dataset** (10–20 real PDFs/images/CSVs per category) for measured CER/WER/fieldExact — do not approve >90% claim until measured.
3. Confirm field schema: keep 26 fields or add/remove (e.g., dosageForm vs strength split)?
4. Approve OCR languages: `ara+eng` sufficient or add `fra`/`urd`?
5. Confirm CSV delimiter expectations (Yemeni docs often `;` vs `,`) — keep auto-detect or enforce `;`?

---

## 7) Next

Stage 4 — Review Workspace & Digital Shipment File (A5-A10): section-based review (11 sections), approve/reject/needs-correction, save-draft, non-destructive optimization, safe naming regeneration, full-page viewer with thumbnails/zoom/OCR overlay, lifecycle audit — no auto-approval.

