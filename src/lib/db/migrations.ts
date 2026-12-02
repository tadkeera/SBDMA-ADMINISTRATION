import { DB_NAME, DB_VERSION, STORES } from './constants';

/**
 * Migrations — safe upgrade paths.
 * v1: initial schema. Future versions add stores/indexes without deleting.
 * Never delete stores/records during upgrade without backup.
 */

export function applyMigrations(db: IDBDatabase, oldVersion: number, newVersion: number): void {
  if (oldVersion < 1 && newVersion >= 1) createV1(db);
  if (oldVersion < 2 && newVersion >= 2) createV2(db);
  if (oldVersion < 3 && newVersion >= 3) createV3(db);
  if (oldVersion < 4 && newVersion >= 4) createV4(db);
  if (oldVersion < 5 && newVersion >= 5) createV5(db);
  if (oldVersion < 6 && newVersion >= 6) createV6(db);
  if (oldVersion < 7 && newVersion >= 7) createV7(db);
}

function createV1(db: IDBDatabase): void {
  // shipments
  if (!db.objectStoreNames.contains(STORES.shipments)) {
    const s = db.createObjectStore(STORES.shipments, { keyPath: 'id' });
    s.createIndex('shipmentNumber', 'shipmentNumber', { unique: true });
    s.createIndex('status', 'status', { unique: false });
    s.createIndex('portId', 'portId', { unique: false });
    s.createIndex('createdAt', 'createdAt', { unique: false });
  }
  // invoices
  if (!db.objectStoreNames.contains(STORES.invoices)) {
    const o = db.createObjectStore(STORES.invoices, { keyPath: 'id' });
    o.createIndex('shipmentId', 'shipmentId', { unique: false });
    o.createIndex('invoiceNumber', 'invoiceNumber', { unique: false });
  }
  // products
  if (!db.objectStoreNames.contains(STORES.products)) {
    const o = db.createObjectStore(STORES.products, { keyPath: 'id' });
    o.createIndex('shipmentId', 'shipmentId', { unique: false });
    o.createIndex('productCode', 'productCode', { unique: false });
  }
  // batches
  if (!db.objectStoreNames.contains(STORES.batches)) {
    const o = db.createObjectStore(STORES.batches, { keyPath: 'id' });
    o.createIndex('shipmentId', 'shipmentId', { unique: false });
    o.createIndex('productId', 'productId', { unique: false });
    o.createIndex('batchNumber', 'batchNumber', { unique: false });
    o.createIndex('status', 'status', { unique: false });
  }
  // documents
  if (!db.objectStoreNames.contains(STORES.documents)) {
    const o = db.createObjectStore(STORES.documents, { keyPath: 'id' });
    o.createIndex('shipmentId', 'shipmentId', { unique: false });
    o.createIndex('type', 'type', { unique: false });
    o.createIndex('status', 'status', { unique: false });
  }
  // documentReceipts
  if (!db.objectStoreNames.contains(STORES.documentReceipts)) {
    const o = db.createObjectStore(STORES.documentReceipts, { keyPath: 'id' });
    o.createIndex('shipmentId', 'shipmentId', { unique: false });
    o.createIndex('receivedAt', 'receivedAt', { unique: false });
  }
  // handoverRecords
  if (!db.objectStoreNames.contains(STORES.handoverRecords)) {
    const o = db.createObjectStore(STORES.handoverRecords, { keyPath: 'id' });
    o.createIndex('shipmentId', 'shipmentId', { unique: false });
    o.createIndex('handoverAt', 'handoverAt', { unique: false });
  }
  // inspections
  if (!db.objectStoreNames.contains(STORES.inspections)) {
    const o = db.createObjectStore(STORES.inspections, { keyPath: 'id' });
    o.createIndex('shipmentId', 'shipmentId', { unique: false });
    o.createIndex('batchId', 'batchId', { unique: false });
    o.createIndex('inspectedAt', 'inspectedAt', { unique: false });
  }
  // inspectionFindings
  if (!db.objectStoreNames.contains(STORES.inspectionFindings)) {
    const o = db.createObjectStore(STORES.inspectionFindings, { keyPath: 'id' });
    o.createIndex('inspectionId', 'inspectionId', { unique: false });
    o.createIndex('batchId', 'batchId', { unique: false });
    o.createIndex('severity', 'severity', { unique: false });
  }
  // samples
  if (!db.objectStoreNames.contains(STORES.samples)) {
    const o = db.createObjectStore(STORES.samples, { keyPath: 'id' });
    o.createIndex('shipmentId', 'shipmentId', { unique: false });
    o.createIndex('batchId', 'batchId', { unique: false });
    o.createIndex('sampleCode', 'sampleCode', { unique: true });
    o.createIndex('status', 'status', { unique: false });
  }
  // sampleTransfers
  if (!db.objectStoreNames.contains(STORES.sampleTransfers)) {
    const o = db.createObjectStore(STORES.sampleTransfers, { keyPath: 'id' });
    o.createIndex('sampleId', 'sampleId', { unique: false });
    o.createIndex('transferredAt', 'transferredAt', { unique: false });
  }
  // labReports
  if (!db.objectStoreNames.contains(STORES.labReports)) {
    const o = db.createObjectStore(STORES.labReports, { keyPath: 'id' });
    o.createIndex('shipmentId', 'shipmentId', { unique: false });
    o.createIndex('batchId', 'batchId', { unique: false });
    o.createIndex('reportNumber', 'reportNumber', { unique: true });
    o.createIndex('issuedAt', 'issuedAt', { unique: false });
  }
  // labResultVersions
  if (!db.objectStoreNames.contains(STORES.labResultVersions)) {
    const o = db.createObjectStore(STORES.labResultVersions, { keyPath: 'id' });
    o.createIndex('labReportId', 'labReportId', { unique: false });
    o.createIndex('batchId', 'batchId', { unique: false });
    o.createIndex('version', 'version', { unique: false });
    o.createIndex('issuedAt', 'issuedAt', { unique: false });
  }
  // temperatureRecords
  if (!db.objectStoreNames.contains(STORES.temperatureRecords)) {
    const o = db.createObjectStore(STORES.temperatureRecords, { keyPath: 'id' });
    o.createIndex('shipmentId', 'shipmentId', { unique: false });
    o.createIndex('batchId', 'batchId', { unique: false });
    o.createIndex('recordedAt', 'recordedAt', { unique: false });
  }
  // quarantineCases
  if (!db.objectStoreNames.contains(STORES.quarantineCases)) {
    const o = db.createObjectStore(STORES.quarantineCases, { keyPath: 'id' });
    o.createIndex('shipmentId', 'shipmentId', { unique: false });
    o.createIndex('batchId', 'batchId', { unique: false });
    o.createIndex('status', 'status', { unique: false });
    o.createIndex('source', 'source', { unique: false });
  }
  // quarantineSeals
  if (!db.objectStoreNames.contains(STORES.quarantineSeals)) {
    const o = db.createObjectStore(STORES.quarantineSeals, { keyPath: 'id' });
    o.createIndex('quarantineCaseId', 'quarantineCaseId', { unique: false });
    o.createIndex('sealNumber', 'sealNumber', { unique: false });
  }
  // quarantineVisits
  if (!db.objectStoreNames.contains(STORES.quarantineVisits)) {
    const o = db.createObjectStore(STORES.quarantineVisits, { keyPath: 'id' });
    o.createIndex('quarantineCaseId', 'quarantineCaseId', { unique: false });
    o.createIndex('visitedAt', 'visitedAt', { unique: false });
  }
  // clearanceMemos
  if (!db.objectStoreNames.contains(STORES.clearanceMemos)) {
    const o = db.createObjectStore(STORES.clearanceMemos, { keyPath: 'id' });
    o.createIndex('shipmentId', 'shipmentId', { unique: false });
    o.createIndex('memoType', 'memoType', { unique: false });
    o.createIndex('issueDate', 'issueDate', { unique: false });
    o.createIndex('expiryDate', 'expiryDate', { unique: false });
  }
  // approvals
  if (!db.objectStoreNames.contains(STORES.approvals)) {
    const o = db.createObjectStore(STORES.approvals, { keyPath: 'id' });
    o.createIndex('entityType', 'entityType', { unique: false });
    o.createIndex('entityId', 'entityId', { unique: false });
    o.createIndex('decidedAt', 'decidedAt', { unique: false });
  }
  // regulatoryDecisions
  if (!db.objectStoreNames.contains(STORES.regulatoryDecisions)) {
    const o = db.createObjectStore(STORES.regulatoryDecisions, { keyPath: 'id' });
    o.createIndex('shipmentId', 'shipmentId', { unique: false });
    o.createIndex('batchId', 'batchId', { unique: false });
    o.createIndex('decisionType', 'decisionType', { unique: false });
    o.createIndex('decidedAt', 'decidedAt', { unique: false });
  }
  // auditEvents
  if (!db.objectStoreNames.contains(STORES.auditEvents)) {
    const o = db.createObjectStore(STORES.auditEvents, { keyPath: 'id' });
    o.createIndex('entityType', 'entityType', { unique: false });
    o.createIndex('entityId', 'entityId', { unique: false });
    o.createIndex('actorRole', 'actorRole', { unique: false });
    o.createIndex('occurredAt', 'occurredAt', { unique: false });
  }
  // appSettings (key-based)
  if (!db.objectStoreNames.contains(STORES.appSettings)) {
    db.createObjectStore(STORES.appSettings, { keyPath: 'key' });
  }
  // localRoles
  if (!db.objectStoreNames.contains(STORES.localRoles)) {
    const o = db.createObjectStore(STORES.localRoles, { keyPath: 'id' });
    o.createIndex('roleCode', 'roleCode', { unique: true });
  }
}

function createV2(db: IDBDatabase): void {
  if (!db.objectStoreNames.contains(STORES.localUsers)) {
    const o = db.createObjectStore(STORES.localUsers, { keyPath: 'id' });
    o.createIndex('username', 'username', { unique: true });
    o.createIndex('roleCode', 'roleCode', { unique: false });
    o.createIndex('isActive', 'isActive', { unique: false });
  }
}

function createV3(db: IDBDatabase): void {
  // shipmentFiles — metadata separate from binary
  if (!db.objectStoreNames.contains(STORES.shipmentFiles)) {
    const o = db.createObjectStore(STORES.shipmentFiles, { keyPath: 'id' });
    o.createIndex('shipmentId', 'shipmentId', { unique: false });
    o.createIndex('checksum', 'checksum', { unique: false });
    o.createIndex('processingStatus', 'processingStatus', { unique: false });
    o.createIndex('uploadDate', 'uploadDate', { unique: false });
    o.createIndex('fileFormat', 'fileFormat', { unique: false });
    o.createIndex('bundleId', 'bundleId', { unique: false });
  }
  // fileChunks — Blob/ArrayBuffer storage, incremental
  if (!db.objectStoreNames.contains(STORES.fileChunks)) {
    const o = db.createObjectStore(STORES.fileChunks, { keyPath: 'id' });
    o.createIndex('fileId', 'fileId', { unique: false });
    o.createIndex('chunkIndex', 'chunkIndex', { unique: false });
    o.createIndex('fileId_chunkIndex', ['fileId', 'chunkIndex'], { unique: true });
  }
  // fileProcessingEvents — audit trail for files
  if (!db.objectStoreNames.contains(STORES.fileProcessingEvents)) {
    const o = db.createObjectStore(STORES.fileProcessingEvents, { keyPath: 'id' });
    o.createIndex('fileId', 'fileId', { unique: false });
    o.createIndex('shipmentId', 'shipmentId', { unique: false });
    o.createIndex('eventType', 'eventType', { unique: false });
    o.createIndex('occurredAt', 'occurredAt', { unique: false });
  }
}

function createV4(db: IDBDatabase): void {
  if (!db.objectStoreNames.contains(STORES.filePages)) {
    const o = db.createObjectStore(STORES.filePages, { keyPath: 'id' });
    o.createIndex('fileId', 'fileId', { unique: false });
    o.createIndex('pageNumber', 'pageNumber', { unique: false });
    o.createIndex('fileId_pageNumber', ['fileId', 'pageNumber'], { unique: true });
    o.createIndex('source', 'source', { unique: false });
  }
  if (!db.objectStoreNames.contains(STORES.fileCsvRows)) {
    const o = db.createObjectStore(STORES.fileCsvRows, { keyPath: 'id' });
    o.createIndex('fileId', 'fileId', { unique: false });
    o.createIndex('rowNumber', 'rowNumber', { unique: false });
  }
  if (!db.objectStoreNames.contains(STORES.extractionResults)) {
    const o = db.createObjectStore(STORES.extractionResults, { keyPath: 'id' });
    o.createIndex('fileId', 'fileId', { unique: false });
    o.createIndex('shipmentId', 'shipmentId', { unique: false });
    o.createIndex('status', 'status', { unique: false });
  }
}

function createV5(db: IDBDatabase): void {
  if (!db.objectStoreNames.contains(STORES.sectionReviews)) {
    const o = db.createObjectStore(STORES.sectionReviews, { keyPath: 'id' });
    o.createIndex('fileId', 'fileId', { unique: false });
    o.createIndex('sectionId', 'sectionId', { unique: false });
    o.createIndex('status', 'status', { unique: false });
    o.createIndex('fileId_sectionId', ['fileId', 'sectionId'], { unique: true });
  }
  if (!db.objectStoreNames.contains(STORES.fileDerivatives)) {
    const o = db.createObjectStore(STORES.fileDerivatives, { keyPath: 'id' });
    o.createIndex('originalFileId', 'originalFileId', { unique: false });
    o.createIndex('derivativeType', 'derivativeType', { unique: false });
  }
}

function createV6(db: IDBDatabase): void {
  if (!db.objectStoreNames.contains(STORES.governorates)) {
    const o = db.createObjectStore(STORES.governorates, { keyPath: 'id' });
    o.createIndex('code', 'code', { unique: true });
    o.createIndex('isActive', 'isActive', { unique: false });
  }
  if (!db.objectStoreNames.contains(STORES.warehouses)) {
    const o = db.createObjectStore(STORES.warehouses, { keyPath: 'id' });
    o.createIndex('code', 'code', { unique: true });
    o.createIndex('governorateId', 'governorateId', { unique: false });
    o.createIndex('isActive', 'isActive', { unique: false });
  }
  if (!db.objectStoreNames.contains(STORES.transportRequests)) {
    const o = db.createObjectStore(STORES.transportRequests, { keyPath: 'id' });
    o.createIndex('requestNumber', 'requestNumber', { unique: true });
    o.createIndex('status', 'status', { unique: false });
    o.createIndex('sourceGovernorateId', 'sourceGovernorateId', { unique: false });
    o.createIndex('destinationGovernorateId', 'destinationGovernorateId', { unique: false });
  }
  if (!db.objectStoreNames.contains(STORES.transportRequestLines)) {
    const o = db.createObjectStore(STORES.transportRequestLines, { keyPath: 'id' });
    o.createIndex('requestId', 'requestId', { unique: false });
    o.createIndex('batchId', 'batchId', { unique: false });
    o.createIndex('productId', 'productId', { unique: false });
  }
  if (!db.objectStoreNames.contains(STORES.batchLedgerEntries)) {
    const o = db.createObjectStore(STORES.batchLedgerEntries, { keyPath: 'id' });
    o.createIndex('batchId', 'batchId', { unique: false });
    o.createIndex('productId', 'productId', { unique: false });
    o.createIndex('shipmentId', 'shipmentId', { unique: false });
    o.createIndex('entryType', 'entryType', { unique: false });
    o.createIndex('idempotencyKey', 'idempotencyKey', { unique: true });
    o.createIndex('occurredAt', 'occurredAt', { unique: false });
  }
  if (!db.objectStoreNames.contains(STORES.batchReservations)) {
    const o = db.createObjectStore(STORES.batchReservations, { keyPath: 'id' });
    o.createIndex('batchId', 'batchId', { unique: false });
    o.createIndex('requestId', 'requestId', { unique: false });
    o.createIndex('status', 'status', { unique: false });
    o.createIndex('idempotencyKey', 'idempotencyKey', { unique: true });
  }
  if (!db.objectStoreNames.contains(STORES.batchBalanceProjections)) {
    const o = db.createObjectStore(STORES.batchBalanceProjections, { keyPath: 'id' });
    o.createIndex('batchId', 'batchId', { unique: true });
    o.createIndex('productId', 'productId', { unique: false });
  }
}

function createV7(db: IDBDatabase): void {
  if (!db.objectStoreNames.contains(STORES.transportPermits)) {
    const o = db.createObjectStore(STORES.transportPermits, { keyPath: 'id' });
    o.createIndex('permitNumber', 'permitNumber', { unique: true });
    o.createIndex('requestId', 'requestId', { unique: false });
    o.createIndex('status', 'status', { unique: false });
    o.createIndex('verificationToken', 'verificationToken', { unique: true });
  }
  if (!db.objectStoreNames.contains(STORES.permitAllocations)) {
    const o = db.createObjectStore(STORES.permitAllocations, { keyPath: 'id' });
    o.createIndex('permitId', 'permitId', { unique: false });
    o.createIndex('batchId', 'batchId', { unique: false });
  }
  if (!db.objectStoreNames.contains(STORES.transportVehicles)) {
    const o = db.createObjectStore(STORES.transportVehicles, { keyPath: 'id' });
    o.createIndex('plateNumber', 'plateNumber', { unique: false });
  }
  if (!db.objectStoreNames.contains(STORES.vehicleInspections)) {
    const o = db.createObjectStore(STORES.vehicleInspections, { keyPath: 'id' });
    o.createIndex('vehicleId', 'vehicleId', { unique: false });
    o.createIndex('permitId', 'permitId', { unique: false });
    o.createIndex('result', 'result', { unique: false });
  }
  if (!db.objectStoreNames.contains(STORES.transportMovements)) {
    const o = db.createObjectStore(STORES.transportMovements, { keyPath: 'id' });
    o.createIndex('permitId', 'permitId', { unique: false });
    o.createIndex('requestId', 'requestId', { unique: false });
    o.createIndex('status', 'status', { unique: false });
    o.createIndex('idempotencyKey', 'idempotencyKey', { unique: true });
  }
  if (!db.objectStoreNames.contains(STORES.transportMovementLines)) {
    const o = db.createObjectStore(STORES.transportMovementLines, { keyPath: 'id' });
    o.createIndex('movementId', 'movementId', { unique: false });
    o.createIndex('batchId', 'batchId', { unique: false });
  }
  if (!db.objectStoreNames.contains(STORES.transportRoutes)) {
    const o = db.createObjectStore(STORES.transportRoutes, { keyPath: 'id' });
    o.createIndex('sourceGovernorateId', 'sourceGovernorateId', { unique: false });
    o.createIndex('isActive', 'isActive', { unique: false });
  }
  if (!db.objectStoreNames.contains(STORES.transportCheckpoints)) {
    const o = db.createObjectStore(STORES.transportCheckpoints, { keyPath: 'id' });
    o.createIndex('routeId', 'routeId', { unique: false });
    o.createIndex('orderIndex', 'orderIndex', { unique: false });
  }
  if (!db.objectStoreNames.contains(STORES.checkpointEvents)) {
    const o = db.createObjectStore(STORES.checkpointEvents, { keyPath: 'id' });
    o.createIndex('permitId', 'permitId', { unique: false });
    o.createIndex('checkpointId', 'checkpointId', { unique: false });
    o.createIndex('idempotencyKey', 'idempotencyKey', { unique: true });
  }
  if (!db.objectStoreNames.contains(STORES.transportReceipts)) {
    const o = db.createObjectStore(STORES.transportReceipts, { keyPath: 'id' });
    o.createIndex('permitId', 'permitId', { unique: false });
    o.createIndex('movementId', 'movementId', { unique: false });
    o.createIndex('status', 'status', { unique: false });
  }
  if (!db.objectStoreNames.contains(STORES.transportReceiptLines)) {
    const o = db.createObjectStore(STORES.transportReceiptLines, { keyPath: 'id' });
    o.createIndex('receiptId', 'receiptId', { unique: false });
    o.createIndex('batchId', 'batchId', { unique: false });
  }
  if (!db.objectStoreNames.contains(STORES.transportIncidents)) {
    const o = db.createObjectStore(STORES.transportIncidents, { keyPath: 'id' });
    o.createIndex('permitId', 'permitId', { unique: false });
    o.createIndex('movementId', 'movementId', { unique: false });
  }
}

// Re-export for tests
export { DB_NAME, DB_VERSION };

