'use client';
import { Tag } from 'antd';
import { statusColor } from '@/lib/utils/formatters';

const LABELS_AR: Record<string, string> = {
  DRAFT: 'مسودة',
  DOCUMENTS_RECEIVED: 'مستندات مستلمة',
  UNDER_INSPECTION: 'قيد التفتيش',
  LAB_TESTING: 'قيد الفحص المخبري',
  QUARANTINED: 'محجور',
  TEMP_CLEARED: 'إفراج مؤقت',
  FINAL_CLEARED_PARTIAL: 'إفراج نهائي جزئي',
  FINAL_CLEARED: 'إفراج نهائي',
  CLOSED: 'مغلقة',
  REJECTED: 'مرفوضة',
  PENDING_INSPECTION: 'بانتظار التفتيش',
  PENDING_SAMPLING: 'بانتظار العينة',
  LAB_TESTING_BATCH: 'قيد المختبر',
  RELEASED_FROM_QUARANTINE: 'مُفرج من الحجر',
  PENDING: 'معلق',
  RECEIVED: 'مستلم',
  VERIFIED: 'تم التحقق',
  REJECTED_DOC: 'مرفوض',
  MISSING: 'مفقود',
};

export function StateTag({ status, size }: { status: string; size?: 'small' | 'default' }) {
  const color = statusColor(status);
  const label = LABELS_AR[status] || status;
  return (
    <Tag
      color={color}
      style={{ borderRadius: 99, paddingInline: 10, fontWeight: 600, border: 'none', margin: 0, fontSize: size === 'small' ? 12 : 13 }}
    >
      {label}
    </Tag>
  );
}

export function DocStatusTag({ status }: { status: string }) {
  const map: Record<string, string> = {
    PENDING: 'default',
    RECEIVED: 'processing',
    VERIFIED: 'success',
    REJECTED: 'error',
    MISSING: 'warning',
  };
  const labels: Record<string, string> = {
    PENDING: 'معلق', RECEIVED: 'مستلم', VERIFIED: 'تم التحقق', REJECTED: 'مرفوض', MISSING: 'مفقود',
  };
  return <Tag color={map[status] || 'default'} style={{ borderRadius: 99 }}>{labels[status] || status}</Tag>;
}
