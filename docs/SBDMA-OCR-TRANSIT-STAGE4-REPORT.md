# Stage 4 Completion Report — Review Workspace, Optimization & Viewer (A5/A6/A9)

**Branch:** `feature/pwa-ocr-transit-ledger-stage4-review-viewer` → merged to `main` `55056c4`  
**Date:** 2026-12-03  
**Prev:** `4850be4` (stage3) → PR #3 `8515c14` (stage2)

## Scope (A5/A6/A9)
- **A5 Review workspace:** 11-section independent approve/reject/needs-correction/draft, per-field editable inline (reviewer role-gated), save-draft, no auto-approval — audit logged with before/after + actorRole. Side-by-side source doc preview; click field source badge highlights page. Safe naming regeneration uses *approved* section edits only.
- **A6 Non-destructive optimization:** rotation/deskew/contrast/crop, low/med/high profiles, blank-page detection (heuristic), `fileDerivatives` store (separate from original), saving %, settings, preview-before-lossy, transformation history. Original file never overwritten — invariant.
- **A9 Full-page viewer:** PDF (iframe) / JPG/PNG (img) / CSV (table) with thumbnail index, zoom/rotation/fit/fullscreen, lazy paging, indexed search across OCR text, OCR bbox refs sidebar, original vs optimized toggle, capability-aware alerts (loading/offline/unsupported/error).

## DB
- **v5** (`DB_VERSION=5`, 32 stores): added `sectionReviews` (fileId+sectionId unique), `fileDerivatives` (originalFileId). Migrations `createV5` additive.

## Key files
- `src/lib/services/reviewService.ts` — 11 sections, DRAFT/APPROVED/REJECTED/NEEDS_CORRECTION, audit, naming
- `src/lib/services/optimizationService.ts` — canvas-based image derivative, simulated PDF compression, non-destructive
- `src/ui/components/ReviewWorkspace/ReviewWorkspace.tsx` — split view, Collapse 11, inline edit, transition buttons
- `src/ui/components/FileViewer/FileViewer.tsx` — 3-col viewer (index/main/sidebar), search, pagination, OCR refs
- `src/ui/components/FileProcessing/OptimizationPanel.tsx` — profiles, blank detection, derivatives table
- `src/app/shipments/[id]/ShipmentDetailClient.tsx` — Files/Review/Optimize/Viewer tabs + “Open Shipment File” modal

## Build & Tests
- `typecheck` pass, `build` 13 routes (`/shipments/[id]` 53.5 kB, shared 103 kB)
- `vitest` 10 suites **122 pass** (stage4-review-viewer 4 new)

## Compliance
- No overwrite of original evidence (enforced by separate stores + UI copy)
- OCR not auto-approver (human transition only)
- Permit ≠ dispatch (unchanged)
- RTL/LTR bilingual

## Next (Stage 5)
Offline-first sync, multi-device conflict resolution (deferred SyncAdapter), background sync queue.
