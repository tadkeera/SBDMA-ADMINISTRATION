import { z } from 'zod';

/** Centralized Zod schemas — domain boundary validation */

export const shipmentSchema = z.object({
  id: z.string().min(1),
  shipmentNumber: z.string().min(3).max(40),
  portId: z.string().optional(),
  portNameAr: z.string().min(1).max(80).optional(),
  originCountry: z.string().min(2).max(60).optional(),
  importerName: z.string().min(1).max(120).optional(),
  importApprovalNumber: z.string().min(1).max(60).optional(),
  importApprovalDate: z.string().optional(),
  status: z.enum(['DRAFT','DOCUMENTS_RECEIVED','UNDER_INSPECTION','LAB_TESTING','QUARANTINED','TEMP_CLEARED','FINAL_CLEARED_PARTIAL','FINAL_CLEARED','CLOSED','REJECTED']),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const invoiceSchema = z.object({
  id: z.string().min(1),
  shipmentId: z.string().min(1),
  invoiceNumber: z.string().min(1).max(40),
  invoiceDate: z.string().optional(),
  totalAmount: z.number().nonnegative().max(1e12).optional(),
  currency: z.string().min(1).max(10).optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const productSchema = z.object({
  id: z.string().min(1),
  shipmentId: z.string().min(1),
  productCode: z.string().max(40).optional(),
  nameAr: z.string().min(2).max(120),
  nameEn: z.string().max(120).optional(),
  manufacturer: z.string().max(120).optional(),
  scientificName: z.string().max(200).optional(),
  tempMinC: z.number().min(-30).max(40).optional(),
  tempMaxC: z.number().min(-30).max(40).optional(),
  tempUnit: z.enum(['C']).optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
}).refine((d) => d.tempMinC == null || d.tempMaxC == null || d.tempMinC <= d.tempMaxC, { message: 'الحد الأدنى يجب أن يكون ≤ الحد الأعلى', path: ['tempMinC'] });

export const batchSchema = z.object({
  id: z.string().min(1),
  shipmentId: z.string().min(1),
  productId: z.string().min(1),
  batchNumber: z.string().min(1).max(60),
  quantity: z.number().positive().max(1_000_000_000),
  unit: z.string().max(20).optional(),
  expiryDate: z.string().optional(),
  manufacturingDate: z.string().optional(),
  status: z.enum(['PENDING_INSPECTION','PENDING_SAMPLING','LAB_TESTING','QUARANTINED','TEMP_CLEARED','FINAL_CLEARED','REJECTED','RELEASED_FROM_QUARANTINE']),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const documentSchema = z.object({
  id: z.string().min(1),
  shipmentId: z.string().min(1),
  type: z.enum(['IMPORT_REQUEST','DIRECTOR_INSTRUCTION','HANDOVER_RECORD','COMMERCIAL_INVOICE','PACKING_LIST','CERTIFICATE_OF_ORIGIN','COA','SHIPPING_DOCUMENT','CONTAINER_DOCUMENT','INSPECTION_REPORT','SAMPLING_RECORD','LAB_REPORT','TEMPERATURE_REPORT','QUARANTINE_REPORT','QUARANTINE_VISIT_REPORT','QUARANTINE_RELEASE_MEMO','TEMP_CLEARANCE_MEMO','FINAL_CLEARANCE_MEMO','OTHER']),
  titleAr: z.string().max(120).optional(),
  status: z.enum(['PENDING','RECEIVED','VERIFIED','REJECTED','MISSING']),
  receivedAt: z.string().optional(),
  sourceReference: z.string().max(120).optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const handoverSchema = z.object({
  id: z.string().min(1),
  shipmentId: z.string().min(1),
  fromDept: z.string().min(1).max(60),
  toDept: z.string().min(1).max(60),
  handoverAt: z.string(),
  physicalFileRef: z.string().max(40).optional(),
  notes: z.string().max(500).optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
}).refine((d) => d.fromDept !== d.toDept, { message: 'جهة التسليم يجب أن تختلف عن جهة الاستلام', path: ['toDept'] });

export const receiptSchema = z.object({
  id: z.string().min(1),
  shipmentId: z.string().min(1),
  physicalRefNumber: z.string().max(40).optional(),
  receivedAt: z.string(),
  receivedByRole: z.string().min(1),
  fromDept: z.string().max(60).optional(),
  toDept: z.string().max(60).optional(),
  documentIds: z.array(z.string()).max(50),
  completenessChecked: z.boolean(),
  missingNotes: z.string().max(500).optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const inspectionSchema = z.object({
  id: z.string().min(1),
  shipmentId: z.string().min(1),
  batchId: z.string().optional(),
  inspectorRole: z.string().min(1),
  inspectedAt: z.string(),
  portLocation: z.string().max(120).optional(),
  summary: z.string().max(1000).optional(),
  hasViolation: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const inspectionFindingSchema = z.object({
  id: z.string().min(1),
  inspectionId: z.string().min(1),
  batchId: z.string().optional(),
  severity: z.enum(['LOW','MEDIUM','HIGH','CRITICAL']),
  descriptionAr: z.string().min(3).max(1000),
  evidenceRef: z.string().max(200).optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const sampleSchema = z.object({
  id: z.string().min(1),
  shipmentId: z.string().min(1),
  batchId: z.string().min(1),
  productId: z.string().min(1),
  sampleCode: z.string().min(3).max(40),
  status: z.enum(['COLLECTED','TRANSFERRED','IN_LAB','REPORTED','RETEST']),
  collectedAt: z.string(),
  collectedByRole: z.string().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const sampleTransferSchema = z.object({
  id: z.string().min(1),
  sampleId: z.string().min(1),
  transferredAt: z.string(),
  fromRole: z.string().optional(),
  toDept: z.string().min(1).max(60),
  notes: z.string().max(500).optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const labReportSchema = z.object({
  id: z.string().min(1),
  shipmentId: z.string().min(1),
  batchId: z.string().min(1),
  sampleId: z.string().min(1),
  reportNumber: z.string().min(2).max(40),
  issuedAt: z.string(),
  issuedByRole: z.string().min(1),
  overallResult: z.enum(['ACCEPTED','REJECTED','CONDITIONAL','PENDING']),
  currentVersion: z.number().int().min(1),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const labResultVersionSchema = z.object({
  id: z.string().min(1),
  labReportId: z.string().min(1),
  batchId: z.string().min(1),
  version: z.number().int().min(1),
  issuedAt: z.string(),
  result: z.enum(['ACCEPTED','REJECTED','CONDITIONAL']),
  detailsAr: z.string().max(2000).optional(),
  retestReason: z.string().max(500).optional(),
  decidedByRole: z.string().min(1),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const temperatureRecordSchema = z.object({
  id: z.string().min(1),
  shipmentId: z.string().min(1),
  batchId: z.string().optional(),
  productId: z.string().optional(),
  recordedAt: z.string(),
  loggerId: z.string().max(40).optional(),
  readings: z.array(z.object({ at: z.string(), tempC: z.number().min(-80).max(80) })).min(1).max(500),
  excursionDetected: z.boolean(),
  reportRef: z.string().max(200).optional(),
  reviewedByRole: z.string().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

// ── Stage 5 ────────────────────────────
export const quarantineCaseSchema = z.object({
  id: z.string().min(1),
  shipmentId: z.string().min(1),
  batchId: z.string().min(1),
  productId: z.string().min(1),
  source: z.enum(['IMPORT_CONDITION','CONTROL_INSPECTION']),
  status: z.enum(['ACTIVE','RELEASED','ESCALATED']),
  reasonAr: z.string().min(3).max(1000),
  authorityRole: z.string().min(1),
  quantity: z.number().positive().max(1_000_000_000),
  storageLocation: z.string().max(200).optional(),
  quarantinedAt: z.string(),
  conditionsAr: z.string().max(2000).optional(),
  supportingDocumentIds: z.array(z.string()).max(20).optional(),
  releaseMemoId: z.string().optional(),
  releasedAt: z.string().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const quarantineSealSchema = z.object({
  id: z.string().min(1),
  quarantineCaseId: z.string().min(1),
  sealNumber: z.string().max(40).optional(),
  appliedAt: z.string(),
  location: z.string().max(200).optional(),
  notes: z.string().max(500).optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const quarantineVisitSchema = z.object({
  id: z.string().min(1),
  quarantineCaseId: z.string().min(1),
  visitedAt: z.string(),
  officerRole: z.string().min(1),
  sealsChecked: z.boolean(),
  quantitiesChecked: z.boolean(),
  findingsAr: z.string().max(2000).optional(),
  warehouseRepPresent: z.boolean().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const clearanceMemoSchema = z.object({
  id: z.string().min(1),
  shipmentId: z.string().min(1),
  memoType: z.enum(['TEMPORARY','FINAL']),
  memoNumber: z.string().min(2).max(40),
  issueDate: z.string(),
  expiryDate: z.string().optional(),
  status: z.enum(['DRAFT','SIGNED_CONTROL','APPROVED_DG','ISSUED','EXPIRED','SUPERSEDED']),
  importRequestNumber: z.string().max(40).optional(),
  importApprovalNumber: z.string().max(40).optional(),
  batchScopes: z.array(z.object({ batchId: z.string().min(1), quantity: z.number().positive() })).min(1).max(100).optional(),
  purposeConfigurable: z.string().max(200).optional(),
  signedByControlAt: z.string().optional(),
  approvedByDGAt: z.string().optional(),
  allowsCommercialCirculation: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
}).refine((d) => d.memoType !== 'TEMPORARY' || d.allowsCommercialCirculation === false, { message: 'الإفراج المؤقت لا يُصرّح بالتداول التجاري', path: ['allowsCommercialCirculation'] });

export const approvalSchema = z.object({
  id: z.string().min(1),
  entityType: z.string().min(1),
  entityId: z.string().min(1),
  approverRole: z.string().min(1),
  decision: z.enum(['APPROVED','REJECTED','RECOMMENDED','RETURNED']),
  decidedAt: z.string(),
  reasonAr: z.string().max(1000).optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const regulatoryDecisionSchema = z.object({
  id: z.string().min(1),
  shipmentId: z.string().min(1),
  batchId: z.string().optional(),
  decisionType: z.enum(['TEMP_CLEARANCE','FINAL_CLEARANCE','REJECTION','QUARANTINE','QUARANTINE_RELEASE','RETEST','CASE_CLOSURE']),
  decidedAt: z.string(),
  decidedByRole: z.string().min(1),
  reasonAr: z.string().max(1000).optional(),
  evidenceRefs: z.array(z.string()).max(20).optional(),
  supersedesId: z.string().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const localUserSchema = z.object({
  id: z.string().min(1),
  username: z.string().min(3).max(30).regex(/^[a-z0-9._-]+$/, 'اسم المستخدم أحرف صغيرة/أرقام فقط'),
  displayName: z.string().min(2).max(60),
  roleCode: z.string().min(1),
  passwordHash: z.string().length(64),
  isActive: z.boolean(),
  lastLoginAt: z.string().optional(),
  createdBy: z.string().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export const localRoleSchema = z.object({
  id: z.string().min(1),
  roleCode: z.string().min(2).max(40),
  labelAr: z.string().min(2).max(80),
  labelEn: z.string().max(80).optional(),
  capabilities: z.array(z.string()).min(1),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export const fileUploadSchema = z.object({
  name: z.string().min(1).max(255),
  type: z.string().min(1),
  size: z.number().max(10 * 1024 * 1024, 'حجم الملف كبير جداً — الحد 10MB'),
}).refine((f) => !/(\.\.|\/|\\|%2e|%2f)/i.test(f.name), 'اسم ملف غير آمن')
  .refine((f) => {
    const allowed = ['application/pdf','image/jpeg','image/png','image/webp','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','text/csv'];
    return allowed.includes(f.type);
  }, 'نوع الملف غير مسموح');

export const backupFileNameSchema = z.string().regex(/^sbdma-backup-[\dT\-:Z]+\.json$/, 'اسم ملف النسخ غير صالح');
