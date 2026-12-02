'use client';
import { Form, Input, Select, DatePicker, Button, Space, Alert } from 'antd';
import type { Shipment } from '@/lib/db/types';
import { useLocale } from '@/i18n/useLocale';
import dayjs from 'dayjs';

const PORTS = [
  { value: 'ADEN', label: 'ميناء عدن' },
  { value: 'HODEIDAH', label: 'ميناء الحديدة' },
  { value: 'MUKALLA', label: 'ميناء المكلا' },
  { value: 'NASHITON', label: 'ميناء نشطون' },
  { value: 'MOKHA', label: 'ميناء المخا' },
];

interface Props {
  initial?: Partial<Shipment>;
  onSubmit: (values: {
    shipmentNumber: string; portId?: string; portNameAr?: string; originCountry?: string; importerName?: string;
    importApprovalNumber?: string; importApprovalDate?: string; notes?: string;
  }) => Promise<void>;
  onCancel: () => void;
  submitting?: boolean;
}

export function ShipmentForm({ initial, onSubmit, onCancel, submitting }: Props) {
  const { t } = useLocale();
  const [form] = Form.useForm();

  const handle = async (vals: Record<string, unknown>) => {
    await onSubmit({
      shipmentNumber: vals.shipmentNumber as string,
      portId: vals.portId as string,
      portNameAr: PORTS.find((p) => p.value === vals.portId)?.label,
      originCountry: vals.originCountry as string,
      importerName: vals.importerName as string,
      importApprovalNumber: vals.importApprovalNumber as string,
      importApprovalDate: vals.importApprovalDate ? (vals.importApprovalDate as dayjs.Dayjs).toISOString() : undefined,
      notes: vals.notes as string,
    });
  };

  return (
    <Form
      form={form}
      layout="vertical"
      initialValues={{
        shipmentNumber: initial?.shipmentNumber || '',
        portId: initial?.portId,
        originCountry: initial?.originCountry,
        importerName: initial?.importerName,
        importApprovalNumber: initial?.importApprovalNumber,
        importApprovalDate: initial?.importApprovalDate ? dayjs(initial.importApprovalDate) : undefined,
        notes: initial?.notes,
      }}
      onFinish={handle}
      requiredMark="optional"
    >
      <Alert type="info" showIcon message={t('importDeptNote')} style={{ marginBottom: 16, borderRadius: 12 }} />
      <Form.Item name="shipmentNumber" label={t('shipmentNumber')} rules={[{ required: true, message: t('requiredField') }, { min: 3, message: '3 أحرف على الأقل' }]}>
        <Input placeholder="SHP-2026-0004" />
      </Form.Item>
      <Form.Item name="portId" label={t('port')}>
        <Select placeholder="اختر المنفذ" allowClear options={PORTS} />
      </Form.Item>
      <Form.Item name="originCountry" label={t('originCountry')}>
        <Input placeholder="مثال: IN / CN / DE" maxLength={60} />
      </Form.Item>
      <Form.Item name="importerName" label={t('importer')}>
        <Input placeholder="اسم المستورد / الشركة" />
      </Form.Item>
      <Form.Item name="importApprovalNumber" label="رقم موافقة الاستيراد">
        <Input placeholder="IMP-2026-..." />
      </Form.Item>
      <Form.Item name="importApprovalDate" label="تاريخ موافقة الاستيراد">
        <DatePicker style={{ width: '100%' }} />
      </Form.Item>
      <Form.Item name="notes" label="ملاحظات">
        <Input.TextArea rows={3} placeholder="ملاحظات إضافية (اختياري)" maxLength={500} />
      </Form.Item>
      <Space>
        <Button type="primary" htmlType="submit" loading={submitting}>{t('save')}</Button>
        <Button onClick={onCancel}>{t('cancel')}</Button>
      </Space>
    </Form>
  );
}
