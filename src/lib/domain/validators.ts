import { z } from 'zod';

/** Centralized Zod schemas — domain boundary validation */

export const shipmentSchema = z.object({
  id: z.string().min(1),
  shipmentNumber: z.string().min(3).max(40),
  portId: z.string().optional(),
  status: z.enum(['DRAFT','DOCUMENTS_RECEIVED','UNDER_INSPECTION','LAB_TESTING','QUARANTINED','TEMP_CLEARED','FINAL_CLEARED_PARTIAL','FINAL_CLEARED','CLOSED','REJECTED']),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const batchSchema = z.object({
  id: z.string().min(1),
  shipmentId: z.string().min(1),
  productId: z.string().min(1),
  batchNumber: z.string().min(1).max(60),
  quantity: z.number().positive().max(1_000_000_000),
  status: z.enum(['PENDING_INSPECTION','PENDING_SAMPLING','LAB_TESTING','QUARANTINED','TEMP_CLEARED','FINAL_CLEARED','REJECTED','RELEASED_FROM_QUARANTINE']),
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
