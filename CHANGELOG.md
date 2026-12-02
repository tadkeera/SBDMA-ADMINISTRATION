# Changelog

All notable changes to this project will be documented in this file.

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
- Stage 3 (Shipments domain) awaits explicit approval.

## [0.1.0] — 2026-12-02 — Stage 1: Discovery, Requirements, and Architecture Assessment

### Added
- `docs/STAGE_1_REPORT.md` with repository findings, reference UI analysis, evidence classification, proposed local-first PWA architecture, IndexedDB schema, state machines, role/permission matrix, screen map, backup/security model, test plan, risks, and delivery plan.
- `docs/OPEN_ISSUES.md` with architecture decisions, business questions requiring confirmation, and local-only limitations.
- Initial `README.md`.

### Notes
- Stage 1 is assessment/documentation only. No application code, database, PWA shell, or deployment was implemented.
