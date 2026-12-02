/**
 * IndexedDB constants — Stage 2 Foundation
 * Centralized DB name/version/stores. Never scatter.
 */
export const DB_NAME = 'sbdma-ports-clearance-db';
export const DB_VERSION = 2;

/** All object stores for v1 — must stay in sync with migrations.ts */
export const STORES = {
  shipments: 'shipments',
  invoices: 'invoices',
  products: 'products',
  batches: 'batches',
  documents: 'documents',
  documentReceipts: 'documentReceipts',
  handoverRecords: 'handoverRecords',
  inspections: 'inspections',
  inspectionFindings: 'inspectionFindings',
  samples: 'samples',
  sampleTransfers: 'sampleTransfers',
  labReports: 'labReports',
  labResultVersions: 'labResultVersions',
  temperatureRecords: 'temperatureRecords',
  quarantineCases: 'quarantineCases',
  quarantineSeals: 'quarantineSeals',
  quarantineVisits: 'quarantineVisits',
  clearanceMemos: 'clearanceMemos',
  approvals: 'approvals',
  regulatoryDecisions: 'regulatoryDecisions',
  auditEvents: 'auditEvents',
  appSettings: 'appSettings',
  localRoles: 'localRoles',
  localUsers: 'localUsers',
} as const;

export type StoreName = (typeof STORES)[keyof typeof STORES];

export const STORE_LIST = Object.values(STORES) as StoreName[];
