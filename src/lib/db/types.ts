/**
 * Domain entity types for IndexedDB — Stage 2 + OCR (Stage 3)
 * IDs are strings (nanoid/uuid). Dates stored as ISO strings for JSON/backup portability.
 * Evidence discipline: only confirmed fields are required; unknowns are optional/configurable.
 */

// ── Common ──────────────────────────────
export type IsoDateTime = string; // ISO 8601
export type EntityId = string;

export interface BaseEntity {
  id: EntityId;
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
}

export interface ActorContext {
  /** Local role label — NOT secure identity */
  actorRole: string;
  actorLabel?: string;
  deviceId?: string;
}

// ── Shipment ───────────────────────────
export type ShipmentStatus =
  | 'DRAFT'
  | 'DOCUMENTS_RECEIVED'
  | 'UNDER_INSPECTION'
  | 'LAB_TESTING'
  | 'QUARANTINED'
  | 'TEMP_CLEARED'
  | 'FINAL_CLEARED_PARTIAL'
  | 'FINAL_CLEARED'
  | 'CLOSED'
  | 'REJECTED';

export interface Shipment extends BaseEntity {
  shipmentNumber: string; // unique business key
  portId?: string;
  portNameAr?: string;
  originCountry?: string;
  importerName?: string;
  status: ShipmentStatus;
  importApprovalNumber?: string;
  importApprovalDate?: IsoDateTime;
  clearanceIssueDate?: IsoDateTime;
  clearanceExpiryDate?: IsoDateTime; // +1 month logic
  notes?: string;
}

// ── Invoice / Product / Batch ──────────
export interface ShipmentInvoice extends BaseEntity {
  shipmentId: EntityId;
  invoiceNumber: string;
  invoiceDate?: IsoDateTime;
  totalAmount?: number;
  currency?: string;
}

export interface Product extends BaseEntity {
  shipmentId: EntityId;
  productCode?: string;
  nameAr: string;
  nameEn?: string;
  manufacturer?: string;
  /** Scientific name (generic/INN) for regulatory identification */
  scientificName?: string;
  /** Product-specific temp limits — no global threshold */
  tempMinC?: number;
  tempMaxC?: number;
  tempUnit?: 'C';
}

export type BatchStatus =
  | 'PENDING_INSPECTION'
  | 'PENDING_SAMPLING'
  | 'LAB_TESTING'
  | 'QUARANTINED'
  | 'TEMP_CLEARED'
  | 'FINAL_CLEARED'
  | 'REJECTED'
  | 'RELEASED_FROM_QUARANTINE';

export interface Batch extends BaseEntity {
  shipmentId: EntityId;
  productId: EntityId;
  batchNumber: string;
  quantity: number;
  unit?: string;
  expiryDate?: IsoDateTime;
  manufacturingDate?: IsoDateTime;
  status: BatchStatus;
}

// ── Documents ──────────────────────────
export type DocumentType =
  | 'IMPORT_REQUEST'
  | 'DIRECTOR_INSTRUCTION'
  | 'HANDOVER_RECORD'
  | 'COMMERCIAL_INVOICE'
  | 'PACKING_LIST'
  | 'CERTIFICATE_OF_ORIGIN'
  | 'COA'
  | 'SHIPPING_DOCUMENT'
  | 'CONTAINER_DOCUMENT'
  | 'INSPECTION_REPORT'
  | 'SAMPLING_RECORD'
  | 'LAB_REPORT'
  | 'TEMPERATURE_REPORT'
  | 'QUARANTINE_REPORT'
  | 'QUARANTINE_VISIT_REPORT'
  | 'QUARANTINE_RELEASE_MEMO'
  | 'TEMP_CLEARANCE_MEMO'
  | 'FINAL_CLEARANCE_MEMO'
  | 'OTHER';

export type DocumentStatus = 'PENDING' | 'RECEIVED' | 'VERIFIED' | 'REJECTED' | 'MISSING';

export interface ShipmentDocument extends BaseEntity {
  shipmentId: EntityId;
  type: DocumentType;
  titleAr?: string;
  status: DocumentStatus;
  receivedAt?: IsoDateTime;
  verifiedByRole?: string;
  sourceReference?: string; // who entered, from which paper
  fileName?: string;
  fileType?: string;
  fileSize?: number;
  storageKey?: string; // if blob stored elsewhere
  checklistItems?: { labelAr: string; labelEn?: string; checked: boolean }[];
}

export interface DocumentReceipt extends BaseEntity {
  shipmentId: EntityId;
  physicalRefNumber?: string;
  receivedAt: IsoDateTime;
  receivedByRole: string;
  fromDept?: string;
  toDept?: string;
  documentIds: EntityId[];
  completenessChecked: boolean;
  missingNotes?: string;
}

export interface HandoverRecord extends BaseEntity {
  shipmentId: EntityId;
  fromDept: string;
  toDept: string;
  handoverAt: IsoDateTime;
  handedByRole?: string;
  receivedByRole?: string;
  physicalFileRef?: string;
  notes?: string;
}

// ── Inspection / Sample / Lab ──────────
export interface Inspection extends BaseEntity {
  shipmentId: EntityId;
  batchId?: EntityId; // if batch-specific
  inspectorRole: string;
  inspectedAt: IsoDateTime;
  portLocation?: string;
  summary?: string;
  hasViolation: boolean;
}

export interface InspectionFinding extends BaseEntity {
  inspectionId: EntityId;
  batchId?: EntityId;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  descriptionAr: string;
  evidenceRef?: string;
}

export type SampleStatus = 'COLLECTED' | 'TRANSFERRED' | 'IN_LAB' | 'REPORTED' | 'RETEST';

export interface Sample extends BaseEntity {
  shipmentId: EntityId;
  batchId: EntityId;
  productId: EntityId;
  sampleCode: string;
  status: SampleStatus;
  collectedAt: IsoDateTime;
  collectedByRole?: string;
}

export interface SampleTransfer extends BaseEntity {
  sampleId: EntityId;
  transferredAt: IsoDateTime;
  fromRole?: string;
  toDept: string; // Laboratory
  notes?: string;
}

export interface LabReport extends BaseEntity {
  shipmentId: EntityId;
  batchId: EntityId;
  sampleId: EntityId;
  reportNumber: string;
  issuedAt: IsoDateTime;
  issuedByRole: string;
  overallResult: 'ACCEPTED' | 'REJECTED' | 'CONDITIONAL' | 'PENDING';
  /** Immutable: new version for retest */
  currentVersion: number;
}

export interface LabResultVersion extends BaseEntity {
  labReportId: EntityId;
  batchId: EntityId;
  version: number;
  issuedAt: IsoDateTime;
  result: 'ACCEPTED' | 'REJECTED' | 'CONDITIONAL';
  detailsAr?: string;
  retestReason?: string;
  decidedByRole: string; // Laboratory only
}

// ── Cold Chain ─────────────────────────
export interface TemperatureRecord extends BaseEntity {
  shipmentId: EntityId;
  batchId?: EntityId;
  productId?: EntityId;
  recordedAt: IsoDateTime;
  loggerId?: string;
  readings: { at: IsoDateTime; tempC: number }[];
  excursionDetected: boolean;
  reportRef?: string;
  reviewedByRole?: string;
}

// ── Quarantine ─────────────────────────
export type QuarantineSource = 'IMPORT_CONDITION' | 'CONTROL_INSPECTION';
export type QuarantineStatus = 'ACTIVE' | 'RELEASED' | 'ESCALATED';

export interface QuarantineCase extends BaseEntity {
  shipmentId: EntityId;
  batchId: EntityId;
  productId: EntityId;
  source: QuarantineSource;
  status: QuarantineStatus;
  reasonAr: string;
  authorityRole: string;
  quantity: number; // For IMPORT_CONDITION: must equal full batch qty
  storageLocation?: string;
  quarantinedAt: IsoDateTime;
  conditionsAr?: string;
  supportingDocumentIds?: EntityId[];
  releaseMemoId?: EntityId;
  releasedAt?: IsoDateTime;
}

export interface QuarantineSeal extends BaseEntity {
  quarantineCaseId: EntityId;
  sealNumber?: string; // optional/configurable per spec
  appliedAt: IsoDateTime;
  location?: string;
  notes?: string;
}

export interface QuarantineVisit extends BaseEntity {
  quarantineCaseId: EntityId;
  visitedAt: IsoDateTime;
  officerRole: string;
  sealsChecked: boolean;
  quantitiesChecked: boolean;
  findingsAr?: string;
  // Warehouse rep signature NOT required by default
  warehouseRepPresent?: boolean;
}

// ── Clearance ──────────────────────────
export type ClearanceMemoType = 'TEMPORARY' | 'FINAL';
export type ClearanceMemoStatus = 'DRAFT' | 'SIGNED_CONTROL' | 'APPROVED_DG' | 'ISSUED' | 'EXPIRED' | 'SUPERSEDED';

export interface ClearanceMemo extends BaseEntity {
  shipmentId: EntityId;
  memoType: ClearanceMemoType;
  memoNumber: string;
  issueDate: IsoDateTime;
  expiryDate?: IsoDateTime; // +1 month for clearance
  status: ClearanceMemoStatus;
  importRequestNumber?: string;
  importApprovalNumber?: string;
  // For FINAL: exact batch scope
  batchScopes?: { batchId: EntityId; quantity: number }[];
  purposeConfigurable?: string; // REQUIRES CONFIRMATION
  signedByControlAt?: IsoDateTime;
  approvedByDGAt?: IsoDateTime;
  allowsCommercialCirculation: boolean; // false for TEMPORARY
}

export interface Approval extends BaseEntity {
  entityType: string; // e.g. 'ClearanceMemo' | 'LabReport' | 'QuarantineRelease'
  entityId: EntityId;
  approverRole: string;
  decision: 'APPROVED' | 'REJECTED' | 'RECOMMENDED' | 'RETURNED';
  decidedAt: IsoDateTime;
  reasonAr?: string;
}

export interface RegulatoryDecision extends BaseEntity {
  shipmentId: EntityId;
  batchId?: EntityId;
  decisionType: 'TEMP_CLEARANCE' | 'FINAL_CLEARANCE' | 'REJECTION' | 'QUARANTINE' | 'QUARANTINE_RELEASE' | 'RETEST' | 'CASE_CLOSURE';
  decidedAt: IsoDateTime;
  decidedByRole: string;
  reasonAr?: string;
  evidenceRefs?: string[];
  // Never overwrite: new decision record supersedes via reference
  supersedesId?: EntityId;
}

// ── Audit / Settings / Roles ───────────
export interface AuditEvent extends BaseEntity {
  entityType: string;
  entityId: EntityId;
  action: string;
  actorRole: string;
  actorLabel?: string;
  occurredAt: IsoDateTime;
  before?: unknown;
  after?: unknown;
  reason?: string;
  documentRefs?: string[];
  /** Disclosure */
  isLocalOnly: true;
}

export interface AppSettings {
  key: string; // PK
  value: unknown;
  updatedAt: IsoDateTime;
}

export interface LocalRole {
  id: EntityId;
  roleCode: string; // e.g. 'CONTROL_INSPECTOR'
  labelAr: string;
  labelEn?: string;
  capabilities: string[];
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
}

export interface LocalUser extends BaseEntity {
  username: string; // unique, lowercased
  displayName: string;
  roleCode: string;
  passwordHash: string; // SHA-256 hex
  isActive: boolean;
  lastLoginAt?: IsoDateTime;
  createdBy?: string;
}

// ═════════════════════════════════════════
// Feature A — Smart Shipment File (Stage 2+)
// ═════════════════════════════════════════

export type ShipmentFileStatus =
  | 'UPLOADED'
  | 'VALIDATING'
  | 'QUEUED'
  | 'PROCESSING'
  | 'OCR_COMPLETED'
  | 'AWAITING_REVIEW'
  | 'PARTIALLY_APPROVED'
  | 'APPROVED'
  | 'ARCHIVED'
  | 'FAILED'
  | 'CANCELLED'
  | 'NEEDS_REPROCESSING'
  | 'REJECTED';

export type ShipmentFileFormat = 'PDF' | 'JPG' | 'PNG' | 'CSV';

export interface ShipmentFile extends BaseEntity {
  /** Associated shipment — optional for draft intake */
  shipmentId?: EntityId | null;
  /** System shipment reference for traceability */
  shipmentNumber?: string;
  /** Original filename as uploaded */
  originalFilename: string;
  /** Safe display filename: Importer_Manufacturer_Shipment_UploadDate.ext */
  displayFilename: string;
  /** Actual extension derived from encoded format, not renamed */
  fileExtension: string;
  /** Actual MIME after signature validation */
  mimeType: string;
  /** Detected format */
  fileFormat: ShipmentFileFormat;
  /** Size in bytes */
  fileSize: number;
  /** SHA-256 hex of entire file */
  checksum: string;
  /** Number of chunks (1 if not chunked) */
  chunkCount: number;
  /** Chunk size used */
  chunkSize: number;
  /** Upload timestamp */
  uploadDate: IsoDateTime;
  uploadTime: IsoDateTime;
  uploadedByRole?: string;
  uploadedByLabel?: string;
  /** Lifecycle */
  processingStatus: ShipmentFileStatus;
  /** OCR / parser version for later stages */
  ocrEngine?: string;
  ocrVersion?: string;
  processingMetadata?: Record<string, unknown>;
  /** Duplicate warning — checksum already exists */
  duplicateOfFileId?: EntityId;
  isDuplicate?: boolean;
  /** Progress for UI (0-100) */
  progress?: number;
  /** Error message if FAILED */
  errorMessage?: string;
  /** For recovery — last successfully stored chunk index */
  lastStoredChunkIndex?: number;
  /** Derivative links (stage 4) */
  originalFileId?: EntityId; // null for originals
  derivativeIds?: EntityId[];
  /** Bundle — ordering for multi-doc */
  bundleOrder?: number;
  /** Multi-doc bundle id */
  bundleId?: string;
}

export interface FileChunk extends BaseEntity {
  fileId: EntityId;
  chunkIndex: number; // 0-based
  totalChunks: number;
  byteLength: number;
  /** Blob data */
  data: Blob;
  /** SHA-256 of this chunk */
  chunkChecksum?: string;
}

export interface FileProcessingEvent extends BaseEntity {
  fileId: EntityId;
  shipmentId?: EntityId;
  eventType: 'UPLOADED' | 'VALIDATED' | 'CHECKSUM_COMPUTED' | 'CHUNK_STORED' | 'COMPLETED' | 'FAILED' | 'CANCELLED' | 'RETRY' | 'DUPLICATE_DETECTED' | 'DELETED' | 'RENAMED';
  actorRole?: string;
  details?: Record<string, unknown>;
  occurredAt: IsoDateTime;
}

// ═════════════════════════════════════════
// Feature A — OCR & Extraction (Stage 3)
// ═════════════════════════════════════════

export type FilePageSource = 'EMBEDDED_TEXT' | 'OCR' | 'CSV_ROW' | 'IMAGE';

export interface FilePage extends BaseEntity {
  fileId: EntityId;
  pageNumber: number; // 1-based; for CSV: row group
  source: FilePageSource;
  /** Raw extracted text (embedded or OCR) */
  rawText: string;
  /** Normalized text (digits, dates cleaned) */
  normalizedText?: string;
  /** Confidence 0-100 (OCR) or 100 for embedded/CSV */
  confidence: number;
  /** Bounding boxes per word/line when available */
  bboxes?: { text: string; x: number; y: number; w: number; h: number; confidence: number }[];
  width?: number;
  height?: number;
  language?: string; // ara, eng, ara+eng
  engine?: string; // pdfjs, tesseract, csv-parser
  engineVersion?: string;
  processingTimeMs?: number;
  /** Low-quality flags */
  hasHandwriting?: boolean;
  hasStamp?: boolean;
  hasSignature?: boolean;
  isLowQuality?: boolean;
}

export interface FileCsvRow extends BaseEntity {
  fileId: EntityId;
  rowNumber: number; // 1-based, header is row 1 if detected
  isHeader?: boolean;
  rawValues: string[];
  normalizedValues?: string[];
  columnMap?: Record<string, string>; // header -> value
  delimiter?: string;
  encoding?: string;
}

export type ExtractionFieldStatus = 'PENDING' | 'EXTRACTED' | 'LOW_CONFIDENCE' | 'CONFLICT' | 'APPROVED' | 'REJECTED' | 'NEEDS_CORRECTION';

export interface ExtractionResult extends BaseEntity {
  fileId: EntityId;
  shipmentId?: EntityId;
  /** Overall status */
  status: ExtractionFieldStatus;
  /** Total pages/rows processed */
  totalPages: number;
  totalFields: number;
  lowConfidenceCount: number;
  conflictCount: number;
  /** Engine metadata */
  engines: { engine: string; version: string; pages: number }[];
  /** Benchmark metrics placeholder */
  metrics?: { cer?: number; wer?: number; fieldExactMatch?: number };
  completedAt?: IsoDateTime;
  errorMessage?: string;
}

export interface ExtractionField extends BaseEntity {
  extractionResultId: EntityId;
  fileId: EntityId;
  /** Field key aligned to shipment model */
  fieldKey: string; // e.g. importerName, invoiceNumber
  labelAr: string;
  labelEn?: string;
  section: string; // section id per A5
  /** Values */
  rawValue: string; // original source text
  normalizedValue?: string; // interpreted
  /** Provenance */
  sourcePageNumber?: number;
  sourceFileId: EntityId;
  bbox?: { x: number; y: number; w: number; h: number };
  confidence: number; // 0-100
  /** Validation */
  status: ExtractionFieldStatus;
  validationWarnings?: string[];
  conflicts?: { otherFileId?: string; otherValue: string; reason: string }[];
  /** Review */
  approvedByRole?: string;
  reviewedAt?: IsoDateTime;
  reviewNote?: string;
}

// ── Review & Optimization (Stage 4) ──────────

export type SectionReviewStatus = 'PENDING' | 'DRAFT' | 'APPROVED' | 'REJECTED' | 'NEEDS_CORRECTION';

export interface SectionReview extends BaseEntity {
  fileId: EntityId;
  extractionResultId?: EntityId;
  sectionId: string; // e.g. importer_manufacturer
  sectionLabelAr: string;
  sectionLabelEn?: string;
  status: SectionReviewStatus;
  // Per-field overrides (editable by authorized user)
  fieldEdits?: Record<string, { normalizedValue: string; rawValue?: string; note?: string }>;
  reviewedByRole?: string;
  reviewedAt?: IsoDateTime;
  reviewNote?: string;
  // History preserved as audit events
  previousStatuses?: { status: SectionReviewStatus; at: IsoDateTime; by: string; note?: string }[];
}

export type DerivativeType = 'OPTIMIZED_PDF' | 'COMPRESSED_IMAGE' | 'THUMBNAIL' | 'VIEWER_PDF';

export interface FileDerivative extends BaseEntity {
  originalFileId: EntityId;
  derivativeType: DerivativeType;
  fileName: string;
  mimeType: string;
  fileSize: number;
  checksum: string;
  // Blob stored separately as FileChunk-like? For now small derivatives inline as Blob
  data?: Blob;
  settings: Record<string, unknown>; // e.g. { quality: 80, rotation: 90, compression: 'medium' }
  originalSize: number;
  savedPercent: number;
  previewUrl?: string; // object URL cache
  createdByRole?: string;
}

// ── Transit & Batch Ledger (Stage 5) ─────

export interface Governorate extends BaseEntity {
  code: string; // unique e.g. ADEN
  nameAr: string;
  nameEn?: string;
  isActive: boolean;
}

export interface Warehouse extends BaseEntity {
  code: string; // unique
  nameAr: string;
  nameEn?: string;
  governorateId: EntityId;
  isActive: boolean;
  authorizedProductIds?: EntityId[]; // empty = all
}

export type TransportRequestStatus = 'DRAFT' | 'SUBMITTED' | 'UNDER_VALIDATION' | 'AWAITING_APPROVAL' | 'APPROVED' | 'REJECTED' | 'RETURNED_FOR_CORRECTION' | 'QUANTITY_RESERVED' | 'CANCELLED' | 'EXPIRED';

export interface TransportRequest extends BaseEntity {
  requestNumber: string; // unique business key
  sourceGovernorateId: EntityId;
  destinationGovernorateId: EntityId;
  sourceWarehouseId: EntityId;
  receivingWarehouseId: EntityId;
  requestDate: IsoDateTime;
  intendedMovementDate?: IsoDateTime;
  purpose?: string;
  shipmentId?: EntityId;
  finalReleaseReference?: string;
  requestingEmployee?: string;
  specialHandling?: string;
  status: TransportRequestStatus;
  idempotencyKey?: string;
  reservationExpiryAt?: IsoDateTime;
  notes?: string;
}

export interface TransportRequestLine extends BaseEntity {
  requestId: EntityId;
  productId: EntityId;
  batchId: EntityId;
  requestedQuantity: number; // integer base units — never float
  unit: string;
  packageCount?: number;
  packageType?: string;
  // validation snapshot
  validationStatus?: 'Valid' | 'Invalid' | 'Insufficient_Balance' | 'Expired' | 'Restricted' | 'NoFinalRelease' | 'DestinationAuthIssue' | 'RequiresManualReview';
  validationDetails?: string;
}

export type LedgerEntryType = 'FINAL_RELEASE' | 'LAB_SAMPLE' | 'DESTROYED' | 'RE_EXPORTED' | 'DISPATCHED' | 'RECEIPT' | 'RESERVATION' | 'RESERVATION_RELEASE' | 'REVERSAL';

export interface BatchLedgerEntry extends BaseEntity {
  batchId: EntityId;
  productId: EntityId;
  shipmentId?: EntityId;
  warehouseId?: EntityId; // source or dest depending on type
  entryType: LedgerEntryType;
  quantityDelta: number; // integer base units, signed: + for credit, - for debit
  referenceId?: EntityId; // request/ permit / movement id
  idempotencyKey: string; // unique per operation — prevents duplicate posting
  actorRole?: string;
  occurredAt: IsoDateTime;
  prevHash?: string; // hash-chain for integrity (simple sha256 of prev entry)
  hash?: string;
  reversalOfEntryId?: string; // if REVERSAL, link to original
  notes?: string;
}

export interface BatchReservation extends BaseEntity {
  batchId: EntityId;
  productId: EntityId;
  requestId: EntityId;
  lineId: EntityId;
  quantityReserved: number; // integer base units
  quantityDispatched?: number;
  status: 'ACTIVE' | 'RELEASED' | 'DISPATCHED' | 'EXPIRED' | 'CANCELLED';
  reservedAt: IsoDateTime;
  expiresAt?: IsoDateTime;
  idempotencyKey: string;
}

export interface BatchBalanceProjection extends BaseEntity {
  batchId: EntityId;
  productId: EntityId;
  shipmentId?: EntityId;
  // Baseline B4
  finalReleased: number;
  labSamples: number;
  destroyed: number;
  reExported: number;
  netEligible: number;
  // Dynamics
  previouslyDispatched: number;
  activeReserved: number;
  availableToReserve: number;
  availableToDispatch: number; // = activeReserved that hasn't been dispatched? For now same as activeReserved
  inTransit: number;
  received: number;
  restrictedHeld: number;
  // meta
  lastRebuiltAt: IsoDateTime;
  ledgerHash?: string;
}

// ── QR Permits & Physical Execution (Stage 6) ─

export type PermitStatus = 'ISSUED' | 'PARTIALLY_EXECUTED' | 'FULLY_EXECUTED' | 'CLOSED' | 'CANCELLED' | 'REVOKED' | 'EXPIRED';
export type MovementStatus = 'NOT_DISPATCHED' | 'DISPATCHED' | 'IN_TRANSIT' | 'ARRIVED' | 'RECEIPT_PENDING' | 'PARTIALLY_RECEIVED' | 'RECEIVED_CONFIRMED' | 'COMPLETED' | 'RETURNED' | 'SUSPENDED';

export interface TransportPermit extends BaseEntity {
  permitNumber: string; // unique
  requestId: EntityId;
  verificationToken: string; // CSRNG 256-bit base64url
  hmacSignature: string; // HMAC-SHA256 for integrity (device-local disclosure)
  status: PermitStatus;
  issuedAt: IsoDateTime;
  validFrom: IsoDateTime;
  expiryAt?: IsoDateTime;
  issuedByRole?: string;
  carrier?: string;
  vehiclePlate?: string;
  driverName?: string;
  notes?: string;
}

export interface PermitAllocation extends BaseEntity {
  permitId: EntityId;
  requestId: EntityId;
  lineId: EntityId;
  productId: EntityId;
  batchId: EntityId;
  authorizedQuantity: number; // integer base units
  dispatchedQuantity: number;
  remainingQuantity: number;
  unit: string;
}

export interface TransportVehicle extends BaseEntity {
  carrier?: string;
  driverName?: string;
  driverContact?: string;
  vehicleType?: string;
  plateNumber: string;
  containerId?: string;
  notes?: string;
}

export interface VehicleInspection extends BaseEntity {
  vehicleId: EntityId;
  permitId?: EntityId;
  movementId?: EntityId;
  checklist?: Record<string, boolean | string>;
  result: 'PASSED' | 'FAILED' | 'CONDITIONAL' | 'REQUIRES_REINSPECTION';
  inspectorRole?: string;
  inspectedAt: IsoDateTime;
  cleanliness?: string;
  contaminationProtection?: string;
  suitability?: string;
  refrigerationEquipment?: string;
  loggerId?: string;
  sealNumber?: string;
  sealCondition?: string;
  comments?: string;
  photos?: string[]; // data URLs (local)
}

export interface TransportMovement extends BaseEntity {
  permitId: EntityId;
  requestId: EntityId;
  routeId?: EntityId;
  status: MovementStatus;
  dispatchedAt?: IsoDateTime;
  dispatchedByRole?: string;
  vehicleId?: EntityId;
  driverName?: string;
  sealNumber?: string;
  evidence?: string;
  idempotencyKey: string;
  // revalidation snapshot
  revalidatedAt?: IsoDateTime;
}

export interface TransportMovementLine extends BaseEntity {
  movementId: EntityId;
  permitId: EntityId;
  allocationId: EntityId;
  productId: EntityId;
  batchId: EntityId;
  dispatchedQuantity: number; // integer
  unit: string;
  notes?: string;
}

export interface TransportRoute extends BaseEntity {
  sourceGovernorateId: EntityId;
  destinationGovernorateId: EntityId;
  nameAr: string;
  nameEn?: string;
  isActive: boolean;
  // checkpoints are separate store, ordered via index
}

export interface TransportCheckpoint extends BaseEntity {
  routeId: EntityId;
  nameAr: string;
  nameEn?: string;
  orderIndex: number;
  isActive: boolean;
  location?: string;
}

export interface CheckpointEvent extends BaseEntity {
  permitId: EntityId;
  movementId?: EntityId;
  checkpointId: EntityId;
  scannedAt: IsoDateTime;
  verifyingOfficerRole?: string;
  verificationResult: 'PASSED' | 'FAILED' | 'FLAGGED';
  vehiclePlateMatch?: boolean;
  driverMatch?: boolean;
  sealCondition?: string;
  quantityChecked?: boolean;
  notes?: string;
  evidence?: string;
  idempotencyKey: string; // prevents duplicate ledger posting on re-scan
  isLocallyCaptured?: boolean; // offline vs authoritative
}

export interface TransportReceipt extends BaseEntity {
  permitId: EntityId;
  movementId: EntityId;
  destinationWarehouseId: EntityId;
  arrivalAt: IsoDateTime;
  receivedByRole?: string;
  status: 'PENDING_VERIFICATION' | 'PARTIALLY_RECEIVED' | 'RECEIVED_CONFIRMED' | 'DISCREPANCY' | 'REFUSED';
  notes?: string;
}

export interface TransportReceiptLine extends BaseEntity {
  receiptId: EntityId;
  productId: EntityId;
  batchId: EntityId;
  allocationId?: EntityId;
  expectedQuantity: number;
  receivedQuantity: number;
  variance?: number; // received - expected
  condition?: string;
  sealMismatch?: boolean;
  temperatureExcursion?: boolean;
  notes?: string;
}

export interface TransportIncident extends BaseEntity {
  permitId?: EntityId;
  movementId?: EntityId;
  receiptId?: EntityId;
  incidentType: 'SHORTAGE' | 'EXCESS' | 'DAMAGE' | 'WRONG_BATCH' | 'SEAL_MISMATCH' | 'TEMPERATURE_EXCURSION' | 'DELAY' | 'VEHICLE_FAILURE' | 'OTHER';
  description: string;
  severity?: 'LOW' | 'MEDIUM' | 'HIGH';
  reportedByRole?: string;
  reportedAt: IsoDateTime;
  evidence?: string;
}

export interface TransportTemperatureRecord extends BaseEntity {
  movementId?: EntityId;
  batchId?: EntityId;
  productId?: EntityId;
  loggerId: string;
  recordedAt: IsoDateTime;
  temperatureC: number;
  excursion?: boolean;
  reviewedByRole?: string;
  notes?: string;
}

