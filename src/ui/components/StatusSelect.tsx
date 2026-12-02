'use client';
import { Select } from 'antd';

export const SHIPMENT_STATUS_OPTIONS = [
  { value: 'DRAFT', labelAr: 'مسودة', labelEn: 'Draft' },
  { value: 'DOCUMENTS_RECEIVED', labelAr: 'مستندات مستلمة', labelEn: 'Docs Received' },
  { value: 'UNDER_INSPECTION', labelAr: 'قيد التفتيش', labelEn: 'Under Inspection' },
  { value: 'LAB_TESTING', labelAr: 'قيد الفحص المخبري', labelEn: 'Lab Testing' },
  { value: 'QUARANTINED', labelAr: 'محجور', labelEn: 'Quarantined' },
  { value: 'TEMP_CLEARED', labelAr: 'إفراج مؤقت', labelEn: 'Temp Cleared' },
  { value: 'FINAL_CLEARED_PARTIAL', labelAr: 'إفراج نهائي جزئي', labelEn: 'Partial Final' },
  { value: 'FINAL_CLEARED', labelAr: 'إفراج نهائي', labelEn: 'Final Cleared' },
  { value: 'CLOSED', labelAr: 'مغلقة', labelEn: 'Closed' },
  { value: 'REJECTED', labelAr: 'مرفوضة', labelEn: 'Rejected' },
];

export const BATCH_STATUS_OPTIONS = [
  { value: 'PENDING_INSPECTION', labelAr: 'بانتظار التفتيش', labelEn: 'Pending Inspection' },
  { value: 'PENDING_SAMPLING', labelAr: 'بانتظار العينة', labelEn: 'Pending Sampling' },
  { value: 'LAB_TESTING', labelAr: 'قيد المختبر', labelEn: 'Lab Testing' },
  { value: 'QUARANTINED', labelAr: 'محجور', labelEn: 'Quarantined' },
  { value: 'TEMP_CLEARED', labelAr: 'إفراج مؤقت', labelEn: 'Temp Cleared' },
  { value: 'FINAL_CLEARED', labelAr: 'إفراج نهائي', labelEn: 'Final Cleared' },
  { value: 'REJECTED', labelAr: 'مرفوضة', labelEn: 'Rejected' },
  { value: 'RELEASED_FROM_QUARANTINE', labelAr: 'مُفرج من الحجر', labelEn: 'Released from Quarantine' },
];

export function ShipmentStatusSelect({ value, onChange, allowClear, placeholder, style }: { value?: string; onChange?: (v: string) => void; allowClear?: boolean; placeholder?: string; style?: React.CSSProperties }) {
  return (
    <Select
      value={value}
      onChange={onChange}
      allowClear={allowClear}
      placeholder={placeholder}
      style={style}
      options={SHIPMENT_STATUS_OPTIONS.map((o) => ({ value: o.value, label: o.labelAr }))}
    />
  );
}
