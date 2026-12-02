'use client';
import { useEffect, useState } from 'react';
import { Card, Table, Tag, Button, Modal, Form, Input, InputNumber, Select, DatePicker, Alert, Space, Descriptions, Popconfirm, Timeline, Typography, message } from 'antd';
import { PlusOutlined, LockOutlined, UnlockOutlined, DeleteOutlined } from '@ant-design/icons';
import { createQuarantine, addQuarantineSeal, deleteQuarantineSeal, createQuarantineVisit, releaseQuarantine, getQuarantinesForShipment } from '@/lib/services/quarantineService';
import { getInspectionsForShipment } from '@/lib/services/inspectionService';
import { useLocale } from '@/i18n/useLocale';
import { tokens } from '@/ui/theme/tokens';
import { fmtDate } from '@/lib/utils/formatters';
import type { Batch, QuarantineCase, QuarantineSeal, QuarantineVisit, Inspection } from '@/lib/db/types';
import dayjs from 'dayjs';

const { Text } = Typography;

export function QuarantineTab({ shipmentId, batches, onReload }: { shipmentId: string; batches: Batch[]; onReload: () => void }) {
  const { t } = useLocale();
  const [msgApi, ctx] = message.useMessage();
  const [cases, setCases] = useState<QuarantineCase[]>([]);
  const [seals, setSeals] = useState<QuarantineSeal[]>([]);
  const [visits, setVisits] = useState<QuarantineVisit[]>([]);
  const [inspections, setInspections] = useState<Inspection[]>([]);
  const [openQ, setOpenQ] = useState(false);
  const [openSeal, setOpenSeal] = useState<string | null>(null);
  const [openVisit, setOpenVisit] = useState<string | null>(null);
  const [openRelease, setOpenRelease] = useState<string | null>(null);
  const [formQ, formSeal, formVisit, formRelease] = [Form.useForm()[0], Form.useForm()[0], Form.useForm()[0], Form.useForm()[0]];

  const batchMap = Object.fromEntries(batches.map((b) => [b.id, `${b.batchNumber} (${b.quantity})`]));

  const load = async () => {
    const data = await getQuarantinesForShipment(shipmentId);
    setCases(data.cases);
    setSeals(data.seals);
    setVisits(data.visits);
    const insData = await getInspectionsForShipment(shipmentId);
    setInspections(insData.inspections);
  };
  useEffect(() => { load(); }, [shipmentId]);

  const handleCreate = async (vals: Record<string, unknown>) => {
    try {
      await createQuarantine(shipmentId, vals.batchId as string, {
        source: vals.source as QuarantineCase['source'],
        reasonAr: vals.reasonAr as string,
        quantity: vals.quantity as number,
        storageLocation: vals.storageLocation as string,
        conditionsAr: vals.conditionsAr as string,
        inspectionId: vals.inspectionId as string,
        quarantinedAt: vals.quarantinedAt ? (vals.quarantinedAt as dayjs.Dayjs).toISOString() : undefined,
      });
      msgApi.success(t('savedSuccess')); setOpenQ(false); formQ.resetFields(); await load(); onReload();
    } catch (e) { msgApi.error((e as Error).message); }
  };

  const handleSeal = async (vals: Record<string, unknown>) => {
    if (!openSeal) return;
    try {
      await addQuarantineSeal(openSeal, { sealNumber: vals.sealNumber as string, location: vals.location as string, notes: vals.notes as string, appliedAt: vals.appliedAt ? (vals.appliedAt as dayjs.Dayjs).toISOString() : undefined });
      msgApi.success(t('savedSuccess')); setOpenSeal(null); formSeal.resetFields(); await load();
    } catch (e) { msgApi.error((e as Error).message); }
  };

  const handleVisit = async (vals: Record<string, unknown>) => {
    if (!openVisit) return;
    try {
      await createQuarantineVisit(openVisit, { sealsChecked: vals.sealsChecked as boolean, quantitiesChecked: vals.quantitiesChecked as boolean, findingsAr: vals.findingsAr as string, visitedAt: vals.visitedAt ? (vals.visitedAt as dayjs.Dayjs).toISOString() : undefined, warehouseRepPresent: vals.warehouseRepPresent as boolean });
      msgApi.success(t('savedSuccess')); setOpenVisit(null); formVisit.resetFields(); await load();
    } catch (e) { msgApi.error((e as Error).message); }
  };

  const handleRelease = async (vals: Record<string, unknown>) => {
    if (!openRelease) return;
    try {
      await releaseQuarantine(openRelease, { reasonAr: vals.reasonAr as string, verifiedConditions: true }, vals.actorRole as string);
      msgApi.success('تم رفع الحجر'); setOpenRelease(null); formRelease.resetFields(); await load(); onReload();
    } catch (e) { msgApi.error((e as Error).message); }
  };

  return (
    <div>
      {ctx}
      <Alert type="warning" showIcon message={t('fullQuantityNote')} description={t('quarantineRequiresInspection')} style={{ marginBottom: 12, borderRadius: 12 }} />
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
        <span style={{ color: tokens.color.textSecondary }}>{cases.length} حالة حجر • {cases.filter((c) => c.status === 'ACTIVE').length} نشط</span>
        <Button type="primary" size="small" icon={<LockOutlined />} onClick={() => setOpenQ(true)} disabled={batches.length === 0}>{t('addQuarantine')}</Button>
      </div>

      <Table
        dataSource={cases as unknown as Record<string, unknown>[]}
        rowKey="id"
        pagination={false}
        size="small"
        expandable={{
          expandedRowRender: (r: Record<string, unknown>) => {
            const caseSeals = seals.filter((s) => s.quarantineCaseId === r.id);
            const caseVisits = visits.filter((v) => v.quarantineCaseId === r.id);
            return (
              <div>
                <div style={{ display: 'flex', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
                  <Button size="small" icon={<PlusOutlined />} onClick={() => setOpenSeal(r.id as string)}>{t('addSeal')}</Button>
                  <Button size="small" icon={<PlusOutlined />} onClick={() => setOpenVisit(r.id as string)}>{t('addVisit')}</Button>
                  {(r.status as string) === 'ACTIVE' && <Button size="small" type="primary" icon={<UnlockOutlined />} onClick={() => setOpenRelease(r.id as string)}>{t('releaseQuarantine')}</Button>}
                </div>
                <Descriptions size="small" column={1} bordered>
                  <Descriptions.Item label="الكمية">{String(r.quantity ?? '—')}</Descriptions.Item>
                  <Descriptions.Item label="المصدر">{String(r.source ?? '—')}</Descriptions.Item>
                  <Descriptions.Item label="المكان">{(r.storageLocation as string) || '—'}</Descriptions.Item>
                  <Descriptions.Item label="الشروط">{(r.conditionsAr as string) || '—'}</Descriptions.Item>
                </Descriptions>
                <div style={{ marginTop: 12 }}><strong>{t('seals')} ({caseSeals.length})</strong>
                  <Table dataSource={caseSeals as unknown as Record<string, unknown>[]} rowKey="id" pagination={false} size="small" style={{ marginTop: 4 }} columns={[
                    { title: t('sealNumber'), dataIndex: 'sealNumber', key: 'sealNumber', render: (v: string) => v || '— (اختياري)' },
                    { title: 'المكان', dataIndex: 'location', key: 'location' },
                    { title: 'التاريخ', dataIndex: 'appliedAt', key: 'appliedAt', render: (v: string) => fmtDate(v, 'ar') },
                    { title: 'حذف', key: 'a', render: (_: unknown, row: Record<string, unknown>) => <Popconfirm title={t('confirmDelete')} onConfirm={async () => { try { await deleteQuarantineSeal(row.id as string); msgApi.success(t('deletedSuccess')); await load(); } catch (e) { msgApi.error((e as Error).message); } }}><Button size="small" danger icon={<DeleteOutlined />} /></Popconfirm> },
                  ]} />
                </div>
                <div style={{ marginTop: 12 }}><strong>{t('visits')} ({caseVisits.length})</strong>
                  <Timeline style={{ marginTop: 8 }} items={caseVisits.map((v) => ({
                    color: tokens.color.primary,
                    children: <div><div>{fmtDate(v.visitedAt, 'ar')} • {v.officerRole}</div><div style={{ fontSize: 12 }}>أختام: {v.sealsChecked ? '✓' : '✗'} • كميات: {v.quantitiesChecked ? '✓' : '✗'} {v.warehouseRepPresent != null ? `• ممثل المستودع: ${v.warehouseRepPresent ? 'حاضر' : 'غير حاضر (مسموح)'}` : ''}</div>{v.findingsAr && <div style={{ fontSize: 12 }}>{v.findingsAr}</div>}</div>,
                  }))} />
                </div>
              </div>
            );
          },
        }}
        columns={[
          { title: t('batchNumber'), dataIndex: 'batchId', key: 'batchId', render: (v: string) => batchMap[v] || v },
          { title: t('quarantineSource'), dataIndex: 'source', key: 'source', render: (v: string) => v === 'IMPORT_CONDITION' ? t('importCondition') : t('controlInspection') },
          { title: t('quarantineReason'), dataIndex: 'reasonAr', key: 'reasonAr', ellipsis: true },
          { title: t('quantityQuarantined'), dataIndex: 'quantity', key: 'quantity' },
          { title: 'الحالة', dataIndex: 'status', key: 'status', render: (v: string) => <Tag color={v === 'ACTIVE' ? 'error' : v === 'RELEASED' ? 'success' : 'warning'}>{v === 'ACTIVE' ? t('quarantineActive') : v === 'RELEASED' ? t('quarantineReleased') : v}</Tag> },
          { title: 'التاريخ', dataIndex: 'quarantinedAt', key: 'quarantinedAt', render: (v: string) => fmtDate(v, 'ar') },
        ]}
      />

      <Modal open={openQ} onCancel={() => setOpenQ(false)} footer={null} title={t('addQuarantine')} destroyOnClose>
        <Form form={formQ} layout="vertical" onFinish={handleCreate}>
          <Form.Item name="batchId" label={t('batchNumber')} rules={[{ required: true }]}><Select options={batches.map((b) => ({ value: b.id, label: `${b.batchNumber} — ${b.quantity} ${b.unit || ''}` }))} /></Form.Item>
          <Form.Item name="source" label={t('quarantineSource')} rules={[{ required: true }]}><Select options={[{ value: 'IMPORT_CONDITION', label: t('importCondition') }, { value: 'CONTROL_INSPECTION', label: t('controlInspection') }]} /></Form.Item>
          <Form.Item name="inspectionId" label="محضر التفتيش (مطلوب لمسار الرقابة)" dependencies={['source']} rules={[{ required: false }]}><Select allowClear placeholder={t('quarantineRequiresInspection')} options={inspections.map((ins) => ({ value: ins.id, label: `${ins.id.slice(0, 6)} — ${fmtDate(ins.inspectedAt, 'ar')}` }))} /></Form.Item>
          <Form.Item name="reasonAr" label={t('quarantineReason')} rules={[{ required: true }]}><Input.TextArea rows={2} /></Form.Item>
          <Form.Item name="quantity" label={t('quantityQuarantined')}><InputNumber style={{ width: '100%' }} placeholder="للاستيراد: كامل كمية التشغيلة تلقائياً" /></Form.Item>
          <Form.Item name="storageLocation" label={t('storageLocation')}><Input /></Form.Item>
          <Form.Item name="conditionsAr" label="الشروط"><Input.TextArea rows={2} /></Form.Item>
          <Form.Item name="quarantinedAt" label={t('quarantineDate')}><DatePicker showTime style={{ width: '100%' }} /></Form.Item>
          <Button type="primary" htmlType="submit" block>{t('save')}</Button>
        </Form>
      </Modal>

      <Modal open={!!openSeal} onCancel={() => setOpenSeal(null)} footer={null} title={t('addSeal')} destroyOnClose>
        <Form form={formSeal} layout="vertical" onFinish={handleSeal}>
          <Form.Item name="sealNumber" label={t('sealNumber')}><Input placeholder="اختياري — لا يُفترض تسلسل رقمي" /></Form.Item>
          <Form.Item name="location" label="المكان"><Input /></Form.Item>
          <Form.Item name="appliedAt" label="تاريخ الختم"><DatePicker showTime style={{ width: '100%' }} /></Form.Item>
          <Form.Item name="notes" label="ملاحظات"><Input.TextArea rows={2} /></Form.Item>
          <Button type="primary" htmlType="submit" block>{t('save')}</Button>
        </Form>
      </Modal>

      <Modal open={!!openVisit} onCancel={() => setOpenVisit(null)} footer={null} title={t('addVisit')} destroyOnClose>
        <Alert type="info" showIcon message="الزيارات مفاجئة — توقيع ممثل المستودع غير مطلوب" style={{ marginBottom: 12, borderRadius: 12 }} />
        <Form form={formVisit} layout="vertical" onFinish={handleVisit}>
          <Form.Item name="sealsChecked" label={t('sealsChecked')} rules={[{ required: true }]}><Select options={[{ value: true, label: 'نعم' }, { value: false, label: 'لا' }]} /></Form.Item>
          <Form.Item name="quantitiesChecked" label={t('quantitiesChecked')} rules={[{ required: true }]}><Select options={[{ value: true, label: 'نعم' }, { value: false, label: 'لا' }]} /></Form.Item>
          <Form.Item name="warehouseRepPresent" label={t('warehouseRepPresent')}><Select allowClear options={[{ value: true, label: 'حاضر' }, { value: false, label: 'غير حاضر' }]} /></Form.Item>
          <Form.Item name="findingsAr" label="الملاحظات"><Input.TextArea rows={2} /></Form.Item>
          <Form.Item name="visitedAt" label={t('visitDate')}><DatePicker showTime style={{ width: '100%' }} /></Form.Item>
          <Button type="primary" htmlType="submit" block>{t('save')}</Button>
        </Form>
      </Modal>

      <Modal open={!!openRelease} onCancel={() => setOpenRelease(null)} footer={null} title={t('releaseQuarantine')} destroyOnClose>
        <Alert type="warning" showIcon message="رفع الحجر يتطلب التحقق من الشروط + اعتمادات المدير العام ومدير الرقابة + مذكرة رسمية" style={{ marginBottom: 12, borderRadius: 12 }} />
        <Form form={formRelease} layout="vertical" onFinish={handleRelease}>
          <Form.Item name="actorRole" label="الدور المصدر للقرار" rules={[{ required: true }]}><Select options={[{ value: 'CONTROL_DIRECTOR', label: 'مدير الرقابة' }, { value: 'DIRECTOR_GENERAL', label: 'المدير العام' }, { value: 'ADMIN', label: 'مسؤول نظام' }]} /></Form.Item>
          <Form.Item name="reasonAr" label={t('releaseReason')}><Input.TextArea rows={2} placeholder="بعد التحقق من الشروط..." /></Form.Item>
          <Button type="primary" htmlType="submit" block danger icon={<UnlockOutlined />}>{t('releaseQuarantine')}</Button>
        </Form>
      </Modal>
    </div>
  );
}
