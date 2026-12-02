/**
 * Repositories registry — one instance per store, shared across app.
 */
import { STORES } from '../constants';
import { BaseRepository } from './baseRepository';
import type {
  Shipment, ShipmentInvoice, Product, Batch, ShipmentDocument,
  DocumentReceipt, HandoverRecord, Inspection, InspectionFinding,
  Sample, SampleTransfer, LabReport, LabResultVersion, TemperatureRecord,
  QuarantineCase, QuarantineSeal, QuarantineVisit, ClearanceMemo,
  Approval, RegulatoryDecision, AuditEvent, AppSettings, LocalRole, LocalUser,
  ShipmentFile, FileChunk, FileProcessingEvent,
  FilePage, FileCsvRow, ExtractionResult,
  SectionReview, FileDerivative,
  Governorate, Warehouse, TransportRequest, TransportRequestLine,
  BatchLedgerEntry, BatchReservation, BatchBalanceProjection,
} from '../types';

export const repos = {
  shipments: new BaseRepository<Shipment>(STORES.shipments),
  invoices: new BaseRepository<ShipmentInvoice>(STORES.invoices),
  products: new BaseRepository<Product>(STORES.products),
  batches: new BaseRepository<Batch>(STORES.batches),
  documents: new BaseRepository<ShipmentDocument>(STORES.documents),
  documentReceipts: new BaseRepository<DocumentReceipt>(STORES.documentReceipts),
  handoverRecords: new BaseRepository<HandoverRecord>(STORES.handoverRecords),
  inspections: new BaseRepository<Inspection>(STORES.inspections),
  inspectionFindings: new BaseRepository<InspectionFinding>(STORES.inspectionFindings),
  samples: new BaseRepository<Sample>(STORES.samples),
  sampleTransfers: new BaseRepository<SampleTransfer>(STORES.sampleTransfers),
  labReports: new BaseRepository<LabReport>(STORES.labReports),
  labResultVersions: new BaseRepository<LabResultVersion>(STORES.labResultVersions),
  temperatureRecords: new BaseRepository<TemperatureRecord>(STORES.temperatureRecords),
  quarantineCases: new BaseRepository<QuarantineCase>(STORES.quarantineCases),
  quarantineSeals: new BaseRepository<QuarantineSeal>(STORES.quarantineSeals),
  quarantineVisits: new BaseRepository<QuarantineVisit>(STORES.quarantineVisits),
  clearanceMemos: new BaseRepository<ClearanceMemo>(STORES.clearanceMemos),
  approvals: new BaseRepository<Approval>(STORES.approvals),
  regulatoryDecisions: new BaseRepository<RegulatoryDecision>(STORES.regulatoryDecisions),
  auditEvents: new BaseRepository<AuditEvent>(STORES.auditEvents),
  appSettings: new BaseRepository<AppSettings & { key: string }>(STORES.appSettings),
  localRoles: new BaseRepository<LocalRole>(STORES.localRoles),
  localUsers: new BaseRepository<LocalUser>(STORES.localUsers),
  shipmentFiles: new BaseRepository<ShipmentFile>(STORES.shipmentFiles),
  fileChunks: new BaseRepository<FileChunk>(STORES.fileChunks),
  fileProcessingEvents: new BaseRepository<FileProcessingEvent>(STORES.fileProcessingEvents),
  filePages: new BaseRepository<FilePage>(STORES.filePages),
  fileCsvRows: new BaseRepository<FileCsvRow>(STORES.fileCsvRows),
  extractionResults: new BaseRepository<ExtractionResult>(STORES.extractionResults),
  sectionReviews: new BaseRepository<SectionReview>(STORES.sectionReviews),
  fileDerivatives: new BaseRepository<FileDerivative>(STORES.fileDerivatives),
  governorates: new BaseRepository<Governorate>(STORES.governorates),
  warehouses: new BaseRepository<Warehouse>(STORES.warehouses),
  transportRequests: new BaseRepository<TransportRequest>(STORES.transportRequests),
  transportRequestLines: new BaseRepository<TransportRequestLine>(STORES.transportRequestLines),
  batchLedgerEntries: new BaseRepository<BatchLedgerEntry>(STORES.batchLedgerEntries),
  batchReservations: new BaseRepository<BatchReservation>(STORES.batchReservations),
  batchBalanceProjections: new BaseRepository<BatchBalanceProjection>(STORES.batchBalanceProjections),
} as const;

export type Repos = typeof repos;
