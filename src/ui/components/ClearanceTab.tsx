'use client';
import { useEffect, useState } from 'react';
import { Table, Tag, Button, Modal, Form, Input, Select, DatePicker, Alert, Space, Descriptions, Typography, message, Popconfirm } from 'antd';
import { SafetyCertificateOutlined, PlusOutlined } from '@ant-design/icons';
import { createClearanceMemo, transitionClearanceMemo, getClearanceMemosForShipment, checkAndExpireMemos } from '@/lib/services/clearanceService';
import { useLocale } from '@/i18n/useLocale';
import { tokens } from '@/ui/theme/tokens';
import { fmtDate } from '@/lib/utils/formatters';
import type { Batch, ClearanceMemo } from '@/lib/db/types';
import dayjs from 'dayjs';

const { Text } = Typography;

export function ClearanceTab({ shipmentId, batches, onReload }: { shipmentId: string; batches: Batch[]; onReload: () => void }) {
  const { t } = useLocale();
  const [msgApi, ctx] = message.useMessage();
  const [memos, setMemos] = useState<ClearanceMemo[]>([]);
  const [open, setOpen] = useState<'TEMPORARY' | 'FINAL' | null>(null);
  const [form] = Form.useForm();

  const batchMap = Object.fromEntries(batches.map((b) => [b.id, b.batchNumber]));

  const load = async () => {
    await checkAndExpireMemos();
    setMemos(await getClearanceMemosForShipment(shipmentId));
  };
  useEffect(() => { load(); }, [shipmentId]);

  const handleCreate = async (vals: Record<string, unknown>) => {
    if (!open) return;
    try {
      const scopes = vals.batchIds ? (vals.batchIds as string[]).map((bid) => {
        const b = batches.find((x) => x.id === bid);
        return { batchId: bid, quantity: vals.quantities ? (vals.quantities as Record<string, number>)[bid] || b?.quantity || 0 : b?.quantity || 0 };
      }) : undefined;
      await createClearanceMemo(shipmentId, {
        memoType: open,
        memoNumber: vals.memoNumber as string,
        issueDate: vals.issueDate ? (vals.issueDate as dayjs.Dayjs).toISOString() : undefined,
        batchScopes: scopes,
        purposeConfigurable: vals.purposeConfigurable as string,
      });
      msgApi.success(t('savedSuccess')); setOpen(null); form.resetFields(); await load(); onReload();
    } catch (e) { msgApi.error((e as Error).message); }
  };

  const statusColor: Record<string, string> = { DRAFT: 'default', SIGNED_CONTROL: 'processing', APPROVED_DG: 'processing', ISSUED: 'success', EXPIRED: 'error', SUPERSEDED: 'default' };

  return (
    <div>
      {ctx}
      <Alert type="info" showIcon message={t('tempNotCommercial')} description={`${t('finalRequiresLab')} — ${t('multipleFinalMemos')} — ${t('expiryNote')} — ${t('purposeConfigurable')}`} style={{ marginBottom: 12, borderRadius: 12 }} />
      <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
        <Button type="primary" icon={<SafetyCertificateOutlined />} onClick={() => setOpen('TEMPORARY')}>{t('createTempClearance')}</Button>
        <Button type="primary" ghost icon={<SafetyCertificateOutlined />} onClick={() => setOpen('FINAL')}>{t('createFinalClearance')}</Button>
        <Button onClick={load}>تحديث وحساب المنتهي</Button>
      </div>

      <Table
        dataSource={memos as unknown as Record<string, unknown>[]}
        rowKey="id"
        pagination={false}
        size="small"
        expandable={{
          expandedRowRender: (r: Record<string, unknown>) => {
            const scopes = r.batchScopes as { batchId: string; quantity: number }[] | undefined;
            return (
              <div>
                <Descriptions size="small" column={1} bordered>
                  <Descriptions.Item label="الغرض (قابل للضبط)">{String((r.purposeConfigurable as string) || '— بانتظار تأكيد: جمارك أم تداول')}</Descriptions.Item>
                  <Descriptions.Item label={t('allowsCommercial') as unknown as string}>{String(r.allowsCommercialCirculation ? 'نعم' : 'لا — نقل للمستودع فقط')}</Descriptions.Item>
                  <Descriptions.Item label={t('memoExpiryDate' as never) as string}>{fmtDate(r.expiryDate as string, 'ar')}</Descriptions.Item>
                  {!!r.signedByControlAt && <Descriptions.Item label={t('signedByControl') as string}>{fmtDate(r.signedByControlAt as string, 'ar')}</Descriptions.Item>}
                  {!!r.approvedByDGAt && <Descriptions.Item label={t('approvedByDG') as string}>{fmtDate(r.approvedByDGAt as string, 'ar')}</Descriptions.Item>}
                </Descriptions>
                {scopes && scopes.length > 0 && (
                  <Table style={{ marginTop: 8 }} dataSource={scopes as unknown as Record<string, unknown>[]} rowKey="batchId" pagination={false} size="small" columns={[
                    { title: 'التشغيلة', dataIndex: 'batchId', key: 'batchId', render: (v: string) => batchMap[v] || v },
                    { title: 'الكمية', dataIndex: 'quantity', key: 'quantity' },
                  ]} />
                )}
                <Space style={{ marginTop: 8 }} wrap>
                  {r.status === 'DRAFT' && <Popconfirm title="توقيع مدير الرقابة؟" onConfirm={async () => { try { await transitionClearanceMemo(r.id as string, 'SIGNED_CONTROL', 'CONTROL_DIRECTOR'); msgApi.success(t('transitionSuccess')); await load(); } catch (e) { msgApi.error((e as Error).message); } }}><Button size="small" type="primary">{t('signedByControl')}</Button></Popconfirm>}
                  {r.status === 'SIGNED_CONTROL' && <Popconfirm title="اعتماد المدير العام؟" onConfirm={async () => { try { await transitionClearanceMemo(r.id as string, 'APPROVED_DG', 'DIRECTOR_GENERAL'); msgApi.success(t('transitionSuccess')); await load(); } catch (e) { msgApi.error((e as Error).message); } }}><Button size="small" type="primary">{t('approvedByDG')}</Button></Popconfirm>}
                  {r.status === 'APPROVED_DG' && <Popconfirm title="إصدار المذكرة؟" onConfirm={async () => { try { await transitionClearanceMemo(r.id as string, 'ISSUED', 'CONTROL_DIRECTOR'); msgApi.success(t('transitionSuccess')); await load(); onReload(); } catch (e) { msgApi.error((e as Error).message); } }}><Button size="small" type="primary" danger>{t('issued')}</Button></Popconfirm>}
                </Space>
              </div>
            );
          },
        }}
        columns={[
          { title: t('memoNumber'), dataIndex: 'memoNumber', key: 'memoNumber', render: (v: string) => <Text strong style={{ color: tokens.color.primary }}>{v}</Text> },
          { title: 'النوع', dataIndex: 'memoType', key: 'memoType', render: (v: string) => <Tag color={v === 'TEMPORARY' ? 'warning' : 'success'}>{v === 'TEMPORARY' ? t('tempClearance') : t('finalClearance')}</Tag> },
          { title: t('memoStatus'), dataIndex: 'status', key: 'status', render: (v: string) => <Tag color={statusColor[v]}>{v}</Tag> },
          { title: t('memoIssueDate' as never) as string, dataIndex: 'issueDate', key: 'issueDate', render: (v: string) => fmtDate(v, 'ar') },
          { title: t('memoExpiryDate' as never) as string, dataIndex: 'expiryDate', key: 'expiryDate', render: (v: string) => fmtDate(v, 'ar') },
          { title: 'السماح بالتداول', dataIndex: 'allowsCommercialCirculation', key: 'allowsCommercialCirculation', render: (v: boolean) => v ? <Tag color="success">نعم</Tag> : <Tag color="warning">نقل فقط</Tag> },
        ]}
      />
      {memos.length === 0 && <Text type="secondary">لا توجد مذكرات — أنشئ إفراجاً مؤقتاً قبل النتائج أو نهائياً بعد الموافقات</Text>}

      <Modal open={!!open} onCancel={() => setOpen(null)} footer={null} title={open === 'TEMPORARY' ? t('createTempClearance') : t('createFinalClearance')} destroyOnClose>
        <Alert type={open === 'TEMPORARY' ? 'warning' : 'info'} showIcon message={open === 'TEMPORARY' ? t('tempNotCommercial') : t('finalRequiresLab')} style={{ marginBottom: 12, borderRadius: 12 }} />
        <Form form={form} layout="vertical" onFinish={handleCreate}>
          <Form.Item name="memoNumber" label={t('memoNumber')} rules={[{ required: true }]}><Input placeholder="CLR-2026-001" /></Form.Item>
          <Form.Item name="issueDate" label={t('memoIssueDate' as never) as string}><DatePicker style={{ width: '100%' }} /></Form.Item>
          <Form.Item name="batchIds" label="التشغيلات (للنهائي: يجب تحديد كل تشغيلة بكمية دقيقة)" rules={open === 'FINAL' ? [{ required: true, message: 'مطلوب للنهائي' }] : []}><Select mode="multiple" placeholder="اختر التشغيلات" options={batches.map((b) => ({ value: b.id, label: `${b.batchNumber} — ${b.quantity} — ${b.status}` }))} /></Form.Item>
          <Form.Item name="purposeConfigurable" label={t('purposeConfigurable')}><Select allowClear placeholder="جمارك / تداول / كلاهما — قابل للضبط" options={[{ value: 'CUSTOMS', label: 'تقديم للجمارك' }, { value: 'COMMERCIAL', label: 'تصريح تداول' }, { value: 'BOTH', label: 'كلاهما' }]} /></Form.Item>
          <Alert type="info" showIcon message={t('expiryNote')} description={t('noExpiryFine')} style={{ marginBottom: 12, borderRadius: 12 }} />
          <Button type="primary" htmlType="submit" block>{t('save')}</Button>
        </Form>
      </Modal>
    </div>
  );
}
