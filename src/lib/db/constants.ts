/**
 * IndexedDB constants — Stage 3 + Smart File
 * Centralized DB name/version/stores. Never scatter.
 */
export const DB_NAME = 'sbdma-ports-clearance-db';
export const DB_VERSION = 3;

/** All object stores — must stay in sync with migrations.ts */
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
  // Smart File (Stage 2)
  shipmentFiles: 'shipmentFiles',
  fileChunks: 'fileChunks',
  fileProcessingEvents: 'fileProcessingEvents',
} as const;

export type StoreName = (typeof STORES)[keyof typeof STORES];

export const STORE_LIST = Object.values(STORES) as StoreName[];

/** File upload defaults — configurable via AppSettings */
export const FILE_DEFAULTS = {
  /** Default max size in MB (user can raise to 500 after quota check) */
  maxFileSizeMB: 100,
  /** Hard upper limit — never allow beyond this without code change */
  maxFileSizeMBHardLimit: 500,
  /** Chunk size for IndexedDB Blob storage (2 MB) */
  chunkSizeBytes: 2 * 1024 * 1024,
  /** Allowed extensions (lowercase) */
  allowedExtensions: ['pdf', 'jpg', 'jpeg', 'png', 'csv'] as const,
  /** Allowed MIME types */
  allowedMimeTypes: ['application/pdf', 'image/jpeg', 'image/png', 'text/csv', 'application/vnd.ms-excel'] as const,
} as const;

