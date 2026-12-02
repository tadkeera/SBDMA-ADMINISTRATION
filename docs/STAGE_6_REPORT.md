# Stage 6 — Reports & Analytics (Local-Only)

**Branch:** `feature/ports-clearance-stage-6-reports`
**Base:** `fcab6be` (Stage 5 main)
**Date:** 2026-12-02

## Scope
- **Local analytics only:** All aggregations run client-side from IndexedDB. No server, no external sync. Disclaimer in UI.
- **Filters:** date range (from/to), status, full-text query across shipmentNumber/invoice/product/batch/memo.
- **KPIs:** shipments, quarantined batches, expired/expiring memos, closed, excursions, labRejected, etc.
- **Breakdowns:** by shipment status, batch status, quarantine source, lab result, memo type — rendered via lightweight `SimpleBar` (inline SVG bars, no external chart lib to keep bundle small).
- **Detailed tables:** shipments, batches, memos with pagination, links to detail pages.
- **Exports:** Excel (`xlsx`) with 5 sheets (Summary + Shipments + Batches + Quarantine + Clearance) and PDF (`jspdf` + `jspdf-autotable`) with KPI table + shipments sample. Filenames default `sbdma-report.*`.

## Files Added/Changed
- `src/lib/services/reportService.ts` — `getReportBundle(filters)` aggregates all stores, applies date/status/query filters, computes kpi + breakdowns + tables.
- `src/lib/utils/exporters.ts` — `exportReportExcel`, `exportReportPdf` (xlsx + jspdf).
- `src/ui/components/SimpleBar.tsx` — reusable bar chart (no external deps).
- `src/app/reports/page.tsx` — full reports page with filters, KPI grid, breakdown bars, detailed tables, export buttons, local-only alert.
- `src/i18n/messages.ts` — 20+ new ar/en keys (reportsTitle, filters, export, kpi*, breakdown*, localReportNote).
- `package.json` — added `xlsx`, `jspdf`, `jspdf-autotable`, `dayjs` (already present but ensured).
- `tests/stage6.test.ts` — 4 tests: aggregation, query/status filter, date filter, local-only no external send.

## Verification
- `typecheck` pass
- `lint` 0 errors (44 warnings pre-existing)
- `test` 77/77 (20 db +10 pwa +16 shipment +13 stage4 +14 stage5 +4 stage6)
- `build` 11 routes: `/reports` 239kB/641kB (large due to xlsx/jspdf — acceptable, code-split candidate for future), others unchanged.

## How to Test Locally
1. Create diverse data: shipments with different statuses, batches quarantined, lab results, memos (TEMP/FINAL, expired), temp excursions.
2. Go to `/reports` — check KPIs update.
3. Use **بحث شامل** with shipment number, invoice, product name, batch, memo — verify filtering.
4. Use **from/to** date — verify old shipment excluded.
5. Export Excel — open file, check 5 sheets.
6. Export PDF — check KPI table + shipments.

## PWA Note
Reports are fully offline. Export files are generated in browser memory, no upload. Keep external encrypted backups via Settings.
