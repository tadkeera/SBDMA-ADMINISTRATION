'use client';
import { useEffect, useState } from 'react';
import { Card, Tabs, Descriptions, Typography, Tag, Button, Table, Space, Alert, Modal, Form, Input, InputNumber, Select, DatePicker, message, Popconfirm, Timeline, Divider, Statistic, Row, Col } from 'antd';
import { ArrowLeftOutlined, EditOutlined, PlusOutlined, DeleteOutlined, FileTextOutlined, InboxOutlined, ShopOutlined, SafetyCertificateOutlined, SwapRightOutlined, ExperimentOutlined, FireOutlined, EyeOutlined, LockOutlined, CheckCircleOutlined, UploadOutlined, FileZipOutlined } from '@ant-design/icons';
import Link from 'next/link';
import { useLocale } from '@/i18n/useLocale';
import { tokens } from '@/ui/theme/tokens';
import { fmtDate, fmtNumber } from '@/lib/utils/formatters';
import { StateTag, DocStatusTag } from '@/ui/components/StateTag';
import { SHIPMENT_STATUS_OPTIONS, BATCH_STATUS_OPTIONS } from '@/ui/components/StatusSelect';
import { getShipmentBundle, updateShipment, transitionShipment, addInvoice, updateInvoice, deleteInvoice, addProduct, updateProduct, deleteProduct, addBatch, updateBatch, transitionBatch, deleteBatch, upsertDocument, verifyDocument, createHandover, createReceipt, DOCUMENT_TYPES } from '@/lib/services/shipmentService';
import { createInspection, addFinding, deleteFinding, createSample, transitionSample, deleteSample, createSampleTransfer, getInspectionsForShipment, computeSampleCoverage } from '@/lib/services/inspectionService';
import { createLabReport, addLabResultVersion, getLabHistoryForShipment, createTemperatureRecord, reviewTemperatureRecord, getTemperatureRecordsForShipment } from '@/lib/services/labService';
import { ShipmentForm } from '@/ui/components/ShipmentForm';
import { ShipmentTransitTab } from '@/ui/components/Transit/ShipmentTransitTab';
import { QuarantineTab } from '@/ui/components/QuarantineTab';
import { ClearanceTab } from '@/ui/components/ClearanceTab';
import { ClosureTab } from '@/ui/components/ClosureTab';
import { UploadShipmentFile } from '@/ui/components/FileUpload/UploadShipmentFile';
import { FileList } from '@/ui/components/FileUpload/FileList';
import { StorageUsageCard } from '@/ui/components/FileUpload/StorageUsageCard';
import { ReviewWorkspace } from '@/ui/components/ReviewWorkspace/ReviewWorkspace';
import { OptimizationPanel } from '@/ui/components/FileProcessing/OptimizationPanel';
import { FileViewer } from '@/ui/components/FileViewer/FileViewer';
import type { Shipment, ShipmentInvoice, Product, Batch, ShipmentDocument, HandoverRecord, DocumentReceipt, Inspection, InspectionFinding, Sample, SampleTransfer, LabReport, LabResultVersion, TemperatureRecord } from '@/lib/db/types';
import { repos } from '@/lib/db/repositories';
import dayjs from 'dayjs';

const { Title, Text, Paragraph } = Typography;

// ── helpers ────────────────────────────
const severityColor: Record<string, string> = { LOW: 'default', MEDIUM: 'warning', HIGH: 'error', CRITICAL: 'error' };
const severityLabel: Record<string, string> = { LOW: 'منخفضة', MEDIUM: 'متوسطة', HIGH: 'عالية', CRITICAL: 'حرجة' };

// ── Invoices tab (unchanged) ───────────
function InvoicesTab({ shipmentId, invoices, onReload }: { shipmentId: string; invoices: ShipmentInvoice[]; onReload: () => void }) {
  const { t } = useLocale();
  const [msgApi, ctx] = message.useMessage();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<ShipmentInvoice | null>(null);
  const [form] = Form.useForm();
  const handle = async (vals: Record<string, unknown>) => {
    try {
      if (editing) await updateInvoice(editing.id, { invoiceNumber: vals.invoiceNumber as string, invoiceDate: vals.invoiceDate ? (vals.invoiceDate as dayjs.Dayjs).toISOString() : undefined, totalAmount: vals.totalAmount as number, currency: vals.currency as string });
      else await addInvoice(shipmentId, { invoiceNumber: vals.invoiceNumber as string, invoiceDate: vals.invoiceDate ? (vals.invoiceDate as dayjs.Dayjs).toISOString() : undefined, totalAmount: vals.totalAmount as number, currency: vals.currency as string });
      msgApi.success(t('savedSuccess')); setOpen(false); setEditing(null); form.resetFields(); onReload();
    } catch (e) { msgApi.error((e as Error).message); }
  };
  return (
    <div>{ctx}
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}><Text type="secondary">{invoices.length} فاتورة</Text><Button type="primary" size="small" icon={<PlusOutlined />} onClick={() => { setEditing(null); form.resetFields(); setOpen(true); }}>{t('addInvoice')}</Button></div>
      <Table dataSource={invoices as unknown as Record<string, unknown>[]} rowKey="id" pagination={false} size="small" columns={[
        { title: t('invoiceNumber'), dataIndex: 'invoiceNumber', key: 'invoiceNumber', render: (v: string) => <Text strong>{v}</Text> },
        { title: 'التاريخ', dataIndex: 'invoiceDate', key: 'invoiceDate', render: (v: string) => fmtDate(v, 'ar') },
        { title: t('totalAmount'), dataIndex: 'totalAmount', key: 'totalAmount', render: (v: number, r: Record<string, unknown>) => v != null ? `${fmtNumber(v, 'ar')} ${r.currency}` : '—' },
        { title: t('actions'), key: 'a', render: (_: unknown, r: Record<string, unknown>) => (
          <Space><Button size="small" onClick={() => { setEditing(r as unknown as ShipmentInvoice); form.setFieldsValue({ invoiceNumber: r.invoiceNumber, invoiceDate: r.invoiceDate ? dayjs(r.invoiceDate as string) : undefined, totalAmount: r.totalAmount, currency: r.currency }); setOpen(true); }}>{t('edit')}</Button>
            <Popconfirm title={t('confirmDelete')} onConfirm={async () => { try { await deleteInvoice(r.id as string); msgApi.success(t('deletedSuccess')); onReload(); } catch (e) { msgApi.error((e as Error).message); } }}><Button size="small" danger icon={<DeleteOutlined />} /></Popconfirm></Space>
        )},
      ]} />
      <Modal open={open} onCancel={() => { setOpen(false); setEditing(null); }} footer={null} title={editing ? 'تعديل فاتورة' : t('addInvoice')} destroyOnClose>
        <Form form={form} layout="vertical" onFinish={handle}>
          <Form.Item name="invoiceNumber" label={t('invoiceNumber')} rules={[{ required: true }]}><Input /></Form.Item>
          <Form.Item name="invoiceDate" label="تاريخ الفاتورة"><DatePicker style={{ width: '100%' }} /></Form.Item>
          <Form.Item name="totalAmount" label={t('totalAmount')}><InputNumber style={{ width: '100%' }} /></Form.Item>
          <Form.Item name="currency" label={t('currency')}><Select options={[{ value: 'USD', label: 'USD' }, { value: 'YER', label: 'YER' }, { value: 'SAR', label: 'SAR' }, { value: 'EUR', label: 'EUR' }]} /></Form.Item>
          <Button type="primary" htmlType="submit" block>{t('save')}</Button>
        </Form>
      </Modal>
    </div>
  );
}

function ProductsTab({ shipmentId, products, onReload }: { shipmentId: string; products: Product[]; onReload: () => void }) {
  const { t } = useLocale();
  const [msgApi, ctx] = message.useMessage();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [form] = Form.useForm();
  const handle = async (vals: Record<string, unknown>) => {
    try {
      if (editing) await updateProduct(editing.id, { nameAr: vals.nameAr as string, nameEn: vals.nameEn as string, scientificName: vals.scientificName as string, productCode: vals.productCode as string, manufacturer: vals.manufacturer as string, tempMinC: vals.tempMinC as number, tempMaxC: vals.tempMaxC as number });
      else await addProduct(shipmentId, { nameAr: vals.nameAr as string, nameEn: vals.nameEn as string, scientificName: vals.scientificName as string, productCode: vals.productCode as string, manufacturer: vals.manufacturer as string, tempMinC: vals.tempMinC as number, tempMaxC: vals.tempMaxC as number });
      msgApi.success(t('savedSuccess')); setOpen(false); setEditing(null); form.resetFields(); onReload();
    } catch (e) { msgApi.error((e as Error).message); }
  };
  return (
    <div>{ctx}
      <Alert type="info" showIcon message={t('tempLimits')} description="حدود الحرارة خاصة بكل منتج — لا يوجد حد عام واحد. اتركها فارغة إذا لم تكن شحنة مبردة." style={{ marginBottom: 12, borderRadius: 12 }} />
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}><Text type="secondary">{products.length} منتج</Text><Button type="primary" size="small" icon={<PlusOutlined />} onClick={() => { setEditing(null); form.resetFields(); setOpen(true); }}>{t('addProduct')}</Button></div>
      <Table dataSource={products as unknown as Record<string, unknown>[]} rowKey="id" pagination={false} size="small" columns={[
        { title: t('productName'), dataIndex: 'nameAr', key: 'nameAr', render: (v: string) => <Text strong>{v}</Text> },
        { title: t('productCode'), dataIndex: 'productCode', key: 'productCode' },
        { title: t('manufacturer'), dataIndex: 'manufacturer', key: 'manufacturer', ellipsis: true },
        { title: 'الاسم العلمي', dataIndex: 'scientificName', key: 'scientificName', ellipsis: true, render: (v: string) => v ? <Text italic>{v}</Text> : <Text type="secondary">—</Text> },
        { title: t('tempLimits'), key: 'temp', render: (_: unknown, r: Record<string, unknown>) => r.tempMinC != null || r.tempMaxC != null ? `${r.tempMinC ?? '—'} → ${r.tempMaxC ?? '—'} °C` : '—' },
        { title: t('actions'), key: 'a', render: (_: unknown, r: Record<string, unknown>) => (
          <Space><Button size="small" onClick={() => { setEditing(r as unknown as Product); form.setFieldsValue({ nameAr: r.nameAr, nameEn: r.nameEn, scientificName: r.scientificName, productCode: r.productCode, manufacturer: r.manufacturer, tempMinC: r.tempMinC, tempMaxC: r.tempMaxC }); setOpen(true); }}>{t('edit')}</Button>
            <Popconfirm title={t('confirmDelete')} description="سيتم منع الحذف إذا كان هناك تشغيلات مرتبطة" onConfirm={async () => { try { await deleteProduct(r.id as string); msgApi.success(t('deletedSuccess')); onReload(); } catch (e) { msgApi.error((e as Error).message); } }}><Button size="small" danger icon={<DeleteOutlined />} /></Popconfirm></Space>
        )},
      ]} />
      <Modal open={open} onCancel={() => { setOpen(false); setEditing(null); }} footer={null} title={editing ? 'تعديل منتج' : t('addProduct')} destroyOnClose>
        <Form form={form} layout="vertical" onFinish={handle}>
          <Form.Item name="nameAr" label={t('productName')} rules={[{ required: true }]}><Input /></Form.Item>
          <Form.Item name="nameEn" label={t('productName') + ' (EN)'}><Input /></Form.Item>
          <Form.Item name="scientificName" label="الاسم العلمي / Scientific Name"><Input placeholder="Amoxicillin" /></Form.Item>
          <Form.Item name="productCode" label={t('productCode')}><Input /></Form.Item>
          <Form.Item name="manufacturer" label={t('manufacturer')}><Input /></Form.Item>
          <Form.Item name="tempMinC" label="الحد الأدنى °C"><InputNumber style={{ width: '100%' }} /></Form.Item>
          <Form.Item name="tempMaxC" label="الحد الأعلى °C"><InputNumber style={{ width: '100%' }} /></Form.Item>
          <Button type="primary" htmlType="submit" block>{t('save')}</Button>
        </Form>
      </Modal>
    </div>
  );
}

function BatchesTab({ shipmentId, batches, products, onReload }: { shipmentId: string; batches: Batch[]; products: Product[]; onReload: () => void }) {
  const { t, locale } = useLocale();
  const [msgApi, ctx] = message.useMessage();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Batch | null>(null);
  const [form] = Form.useForm();
  const productMap = Object.fromEntries(products.map((p) => [p.id, p.nameAr]));
  const handle = async (vals: Record<string, unknown>) => {
    try {
      if (editing) await updateBatch(editing.id, { batchNumber: vals.batchNumber as string, quantity: vals.quantity as number, unit: vals.unit as string, expiryDate: vals.expiryDate ? (vals.expiryDate as dayjs.Dayjs).toISOString() : undefined, manufacturingDate: vals.manufacturingDate ? (vals.manufacturingDate as dayjs.Dayjs).toISOString() : undefined });
      else await addBatch(shipmentId, vals.productId as string, { batchNumber: vals.batchNumber as string, quantity: vals.quantity as number, unit: vals.unit as string, expiryDate: vals.expiryDate ? (vals.expiryDate as dayjs.Dayjs).toISOString() : undefined, manufacturingDate: vals.manufacturingDate ? (vals.manufacturingDate as dayjs.Dayjs).toISOString() : undefined });
      msgApi.success(t('savedSuccess')); setOpen(false); setEditing(null); form.resetFields(); onReload();
    } catch (e) { msgApi.error((e as Error).message); }
  };
  return (
    <div>{ctx}
      <Alert type="warning" showIcon message={t('packingListNote')} style={{ marginBottom: 12, borderRadius: 12 }} />
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}><Text type="secondary">{batches.length} تشغيلة — {t('batchTrace')}</Text><Button type="primary" size="small" icon={<PlusOutlined />} disabled={products.length === 0} onClick={() => { setEditing(null); form.resetFields(); setOpen(true); }}>{t('addBatch')}</Button></div>
      {products.length === 0 && <Alert type="warning" showIcon message="يجب إضافة منتج أولاً قبل إضافة التشغيلات" style={{ marginBottom: 12 }} />}
      <Table dataSource={batches as unknown as Record<string, unknown>[]} rowKey="id" pagination={false} size="small" scroll={{ x: 800 }} columns={[
        { title: t('batchNumber'), dataIndex: 'batchNumber', key: 'batchNumber', render: (v: string) => <Text strong style={{ color: tokens.color.primary }}>{v}</Text> },
        { title: t('productName'), dataIndex: 'productId', key: 'productId', render: (v: string) => productMap[v] || v },
        { title: t('quantity'), dataIndex: 'quantity', key: 'quantity', render: (v: number, r: Record<string, unknown>) => `${fmtNumber(v, locale)} ${r.unit || ''}` },
        { title: t('status'), dataIndex: 'status', key: 'status', render: (v: string) => <StateTag status={v} size="small" /> },
        { title: t('expiryDate'), dataIndex: 'expiryDate', key: 'expiryDate', render: (v: string) => fmtDate(v, locale) },
        { title: t('actions'), key: 'a', width: 220, render: (_: unknown, r: Record<string, unknown>) => (
          <Space size={4}>
            <Select size="small" placeholder={t('transition')} style={{ minWidth: 140 }} onChange={async (val) => { try { await transitionBatch(r.id as string, val as Batch['status'], 'CONTROL_DUTY_OFFICER'); msgApi.success(t('transitionSuccess')); onReload(); } catch (e) { msgApi.error((e as Error).message); } }} options={BATCH_STATUS_OPTIONS.filter((o) => o.value !== r.status).map((o) => ({ value: o.value, label: o.labelAr }))} />
            <Button size="small" onClick={() => { setEditing(r as unknown as Batch); form.setFieldsValue({ productId: r.productId, batchNumber: r.batchNumber, quantity: r.quantity, unit: r.unit, expiryDate: r.expiryDate ? dayjs(r.expiryDate as string) : undefined, manufacturingDate: r.manufacturingDate ? dayjs(r.manufacturingDate as string) : undefined }); setOpen(true); }}>{t('edit')}</Button>
            <Popconfirm title={t('confirmDelete')} onConfirm={async () => { try { await deleteBatch(r.id as string); msgApi.success(t('deletedSuccess')); onReload(); } catch (e) { msgApi.error((e as Error).message); } }}><Button size="small" danger icon={<DeleteOutlined />} /></Popconfirm>
          </Space>
        )},
      ]} />
      <Modal open={open} onCancel={() => { setOpen(false); setEditing(null); }} footer={null} title={editing ? 'تعديل تشغيلة' : t('addBatch')} destroyOnClose>
        <Form form={form} layout="vertical" onFinish={handle}>
          {!editing && <Form.Item name="productId" label={t('productName')} rules={[{ required: true }]}><Select placeholder="اختر المنتج" options={products.map((p) => ({ value: p.id, label: p.nameAr }))} /></Form.Item>}
          <Form.Item name="batchNumber" label={t('batchNumber')} rules={[{ required: true }]}><Input placeholder="B-24005" /></Form.Item>
          <Form.Item name="quantity" label={t('quantity')} rules={[{ required: true }]}><InputNumber style={{ width: '100%' }} min={1} /></Form.Item>
          <Form.Item name="unit" label={t('unit')}><Input placeholder="قرص / عبوة / كرتون" /></Form.Item>
          <Form.Item name="manufacturingDate" label={t('manufacturingDate')}><DatePicker style={{ width: '100%' }} /></Form.Item>
          <Form.Item name="expiryDate" label={t('expiryDate')}><DatePicker style={{ width: '100%' }} /></Form.Item>
          <Button type="primary" htmlType="submit" block>{t('save')}</Button>
        </Form>
      </Modal>
    </div>
  );
}

function DocumentsTab({ shipmentId, documents, onReload }: { shipmentId: string; documents: ShipmentDocument[]; onReload: () => void }) {
  const { t } = useLocale();
  const [msgApi, ctx] = message.useMessage();
  const [editingDoc, setEditingDoc] = useState<ShipmentDocument | null>(null);
  const [form] = Form.useForm();
  const handleUpsert = async (vals: Record<string, unknown>) => {
    try { await upsertDocument(shipmentId, vals.type as ShipmentDocument['type'], vals.status as ShipmentDocument['status'], { sourceReference: vals.sourceReference as string }); msgApi.success(t('savedSuccess')); setEditingDoc(null); onReload(); } catch (e) { msgApi.error((e as Error).message); }
  };
  const requiredMissing = documents.filter((d) => d.status === 'MISSING');
  const completeness = documents.length ? Math.round((documents.filter((d) => d.status === 'RECEIVED' || d.status === 'VERIFIED').length / DOCUMENT_TYPES.filter((d) => d.required).length) * 100) : 0;
  return (
    <div>{ctx}
      <Row gutter={12} style={{ marginBottom: 12 }}><Col><Statistic title="اكتمال المستندات" value={completeness} suffix="%" valueStyle={{ color: completeness === 100 ? tokens.color.success : completeness > 50 ? tokens.color.warning : tokens.color.error }} /></Col><Col><Statistic title="مفقود" value={requiredMissing.length} valueStyle={{ color: tokens.color.error }} /></Col></Row>
      {requiredMissing.length > 0 && <Alert type="warning" showIcon message="مستندات مفقودة" description={`المستندات المفقودة تُحال داخلياً لإدارة الاستيراد — لا تُعاد للشركة. الأنواع المفقودة: ${requiredMissing.map((d) => d.type).join(', ')}`} style={{ marginBottom: 12, borderRadius: 12 }} />}
      <Table dataSource={documents as unknown as Record<string, unknown>[]} rowKey="id" pagination={false} size="small" columns={[
        { title: t('documentType'), dataIndex: 'type', key: 'type', render: (v: string) => DOCUMENT_TYPES.find((d) => d.value === v)?.labelAr || v },
        { title: t('documentStatus'), dataIndex: 'status', key: 'status', render: (v: string, r: Record<string, unknown>) => <Space><DocStatusTag status={v} />{DOCUMENT_TYPES.find((d) => d.value === r.type)?.required && v === 'MISSING' ? <Tag color="error">مطلوب</Tag> : null}</Space> },
        { title: 'المصدر', dataIndex: 'sourceReference', key: 'sourceReference', ellipsis: true },
        { title: t('actions'), key: 'a', render: (_: unknown, r: Record<string, unknown>) => (
          <Space size={4}><Button size="small" type={r.status === 'VERIFIED' ? 'default' : 'primary'} onClick={async () => { try { await verifyDocument(r.id as string, true, 'CONTROL_DUTY_OFFICER'); msgApi.success('تم التحقق'); onReload(); } catch (e) { msgApi.error((e as Error).message); } }}>{t('verified')}</Button><Button size="small" onClick={() => { setEditingDoc(r as unknown as ShipmentDocument); form.setFieldsValue({ type: r.type, status: r.status, sourceReference: r.sourceReference }); }}>{t('edit')}</Button></Space>
        )},
      ]} />
      <Divider /><Text strong>تحديث مستند / إضافة نوع جديد</Text>
      <Form form={form} layout="inline" style={{ marginTop: 12, flexWrap: 'wrap', gap: 8 }} onFinish={handleUpsert}>
        <Form.Item name="type" rules={[{ required: true }]}><Select placeholder={t('documentType')} style={{ minWidth: 200 }} options={DOCUMENT_TYPES.map((d) => ({ value: d.value, label: d.labelAr }))} /></Form.Item>
        <Form.Item name="status" rules={[{ required: true }]}><Select placeholder={t('documentStatus')} style={{ minWidth: 140 }} options={[{ value: 'RECEIVED', label: 'مستلم' }, { value: 'VERIFIED', label: 'تم التحقق' }, { value: 'PENDING', label: 'معلق' }, { value: 'MISSING', label: 'مفقود' }, { value: 'REJECTED', label: 'مرفوض' }]} /></Form.Item>
        <Form.Item name="sourceReference"><Input placeholder="المصدر / المدخل" /></Form.Item>
        <Form.Item><Button type="primary" htmlType="submit">{t('save')}</Button></Form.Item>
      </Form>
      <Modal open={!!editingDoc} onCancel={() => setEditingDoc(null)} footer={null} title="تعديل مستند" destroyOnClose>
        <Form initialValues={{ type: editingDoc?.type, status: editingDoc?.status, sourceReference: editingDoc?.sourceReference }} onFinish={handleUpsert} layout="vertical">
          <Form.Item name="type" label={t('documentType')} rules={[{ required: true }]}><Select options={DOCUMENT_TYPES.map((d) => ({ value: d.value, label: d.labelAr }))} /></Form.Item>
          <Form.Item name="status" label={t('documentStatus')} rules={[{ required: true }]}><Select options={[{ value: 'RECEIVED', label: 'مستلم' }, { value: 'VERIFIED', label: 'تم التحقق' }, { value: 'PENDING', label: 'معلق' }, { value: 'MISSING', label: 'مفقود' }, { value: 'REJECTED', label: 'مرفوض' }]} /></Form.Item>
          <Form.Item name="sourceReference" label="المصدر"><Input /></Form.Item>
          <Button type="primary" htmlType="submit" block>{t('save')}</Button>
        </Form>
      </Modal>
    </div>
  );
}

function HandoversTab({ shipmentId, handovers, onReload }: { shipmentId: string; handovers: HandoverRecord[]; onReload: () => void }) {
  const { t } = useLocale();
  const [msgApi, ctx] = message.useMessage();
  const [open, setOpen] = useState(false);
  const [form] = Form.useForm();
  const handle = async (vals: Record<string, unknown>) => {
    try { await createHandover(shipmentId, { fromDept: vals.fromDept as string, toDept: vals.toDept as string, physicalFileRef: vals.physicalFileRef as string, notes: vals.notes as string, handoverAt: vals.handoverAt ? (vals.handoverAt as dayjs.Dayjs).toISOString() : undefined }); msgApi.success(t('savedSuccess')); setOpen(false); form.resetFields(); onReload(); } catch (e) { msgApi.error((e as Error).message); }
  };
  return (
    <div>{ctx}
      <Alert type="info" showIcon message={t('importDeptNote')} style={{ marginBottom: 12, borderRadius: 12 }} />
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}><Text type="secondary">{handovers.length} عملية تسليم</Text><Button type="primary" size="small" icon={<SwapRightOutlined />} onClick={() => setOpen(true)}>{t('addHandover')}</Button></div>
      <Timeline items={handovers.map((h) => ({ color: tokens.color.primary, children: <div><Text strong>{h.fromDept} → {h.toDept}</Text><div style={{ fontSize: 12, color: tokens.color.textMuted }}>{fmtDate(h.handoverAt, 'ar')} • {h.physicalFileRef || '—'}</div>{h.notes && <Paragraph style={{ margin: '4px 0 0', fontSize: 12 }}>{h.notes}</Paragraph>}</div> }))} />
      {handovers.length === 0 && <Text type="secondary">{t('noHandovers')}</Text>}
      <Modal open={open} onCancel={() => setOpen(false)} footer={null} title={t('addHandover')} destroyOnClose>
        <Form form={form} layout="vertical" onFinish={handle}>
          <Form.Item name="fromDept" label={t('fromDept')} rules={[{ required: true }]}><Select options={[{ value: 'IMPORT_DEPT', label: 'إدارة الاستيراد' }, { value: 'CONTROL_DEPT', label: 'إدارة الرقابة' }, { value: 'DIRECTOR_OFFICE', label: 'مكتب المدير' }, { value: 'LAB_DEPT', label: 'المختبر' }]} /></Form.Item>
          <Form.Item name="toDept" label={t('toDept')} rules={[{ required: true }]}><Select options={[{ value: 'CONTROL_DEPT', label: 'إدارة الرقابة' }, { value: 'IMPORT_DEPT', label: 'إدارة الاستيراد' }, { value: 'DIRECTOR_OFFICE', label: 'مكتب المدير' }, { value: 'ARCHIVE', label: 'الأرشيف' }]} /></Form.Item>
          <Form.Item name="physicalFileRef" label={t('physicalRef')}><Input placeholder="رقم الملف الورقي" /></Form.Item>
          <Form.Item name="handoverAt" label={t('handoverAt')}><DatePicker showTime style={{ width: '100%' }} /></Form.Item>
          <Form.Item name="notes" label="ملاحظات"><Input.TextArea rows={2} /></Form.Item>
          <Button type="primary" htmlType="submit" block>{t('save')}</Button>
        </Form>
      </Modal>
    </div>
  );
}

function ReceiptsTab({ shipmentId, receipts, documents, onReload }: { shipmentId: string; receipts: DocumentReceipt[]; documents: ShipmentDocument[]; onReload: () => void }) {
  const { t } = useLocale();
  const [msgApi, ctx] = message.useMessage();
  const [open, setOpen] = useState(false);
  const [form] = Form.useForm();
  const handle = async (vals: Record<string, unknown>) => {
    try { await createReceipt(shipmentId, { physicalRefNumber: vals.physicalRefNumber as string, fromDept: vals.fromDept as string, toDept: vals.toDept as string, documentIds: vals.documentIds as string[], completenessChecked: vals.completenessChecked as boolean, missingNotes: vals.missingNotes as string, receivedAt: vals.receivedAt ? (vals.receivedAt as dayjs.Dayjs).toISOString() : undefined }); msgApi.success(t('savedSuccess')); setOpen(false); form.resetFields(); onReload(); } catch (e) { msgApi.error((e as Error).message); }
  };
  return (
    <div>{ctx}
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}><Text type="secondary">{receipts.length} إيصال استلام</Text><Button type="primary" size="small" icon={<PlusOutlined />} onClick={() => setOpen(true)}>{t('addReceipt')}</Button></div>
      <Table dataSource={receipts as unknown as Record<string, unknown>[]} rowKey="id" pagination={false} size="small" columns={[
        { title: t('physicalRef'), dataIndex: 'physicalRefNumber', key: 'physicalRefNumber' },
        { title: 'تاريخ الاستلام', dataIndex: 'receivedAt', key: 'receivedAt', render: (v: string) => fmtDate(v, 'ar') },
        { title: t('completenessCheck'), dataIndex: 'completenessChecked', key: 'completenessChecked', render: (v: boolean) => v ? <Tag color="success">مكتمل</Tag> : <Tag color="warning">ناقص</Tag> },
        { title: 'ملاحظات النقص', dataIndex: 'missingNotes', key: 'missingNotes', ellipsis: true },
      ]} />
      <Modal open={open} onCancel={() => setOpen(false)} footer={null} title={t('addReceipt')} destroyOnClose>
        <Form form={form} layout="vertical" onFinish={handle} initialValues={{ completenessChecked: true }}>
          <Form.Item name="physicalRefNumber" label={t('physicalRef')}><Input /></Form.Item>
          <Form.Item name="fromDept" label={t('fromDept')}><Input placeholder="إدارة الاستيراد" /></Form.Item>
          <Form.Item name="toDept" label={t('toDept')}><Input placeholder="إدارة الرقابة" /></Form.Item>
          <Form.Item name="documentIds" label={t('documents')}><Select mode="multiple" placeholder="اختر المستندات" options={documents.map((d) => ({ value: d.id, label: `${d.type} — ${d.status}` }))} /></Form.Item>
          <Form.Item name="completenessChecked" label={t('completenessCheck')}><Select options={[{ value: true, label: 'مكتمل' }, { value: false, label: 'ناقص — يُحال للاستيراد' }]} /></Form.Item>
          <Form.Item name="missingNotes" label="ملاحظات النقص (تُحال للاستيراد داخلياً)"><Input.TextArea rows={2} placeholder="لا يُعاد للشركة — يوضح القانون" /></Form.Item>
          <Form.Item name="receivedAt" label="تاريخ الاستلام"><DatePicker showTime style={{ width: '100%' }} /></Form.Item>
          <Button type="primary" htmlType="submit" block>{t('save')}</Button>
        </Form>
      </Modal>
    </div>
  );
}

// ── Stage 4 Tabs ───────────────────────
function InspectionsTab({ shipmentId, batches, onReload }: { shipmentId: string; batches: Batch[]; onReload: () => void }) {
  const { t } = useLocale();
  const [msgApi, ctx] = message.useMessage();
  const [inspections, setInspections] = useState<Inspection[]>([]);
  const [findings, setFindings] = useState<InspectionFinding[]>([]);
  const [openIns, setOpenIns] = useState(false);
  const [openFin, setOpenFin] = useState(false);
  const [selectedIns, setSelectedIns] = useState<string | null>(null);
  const [formIns, formFin] = [Form.useForm()[0], Form.useForm()[0]];

  const load = async () => {
    const data = await getInspectionsForShipment(shipmentId);
    setInspections(data.inspections);
    setFindings(data.findings);
  };
  useEffect(() => { load(); }, [shipmentId]);

  const handleIns = async (vals: Record<string, unknown>) => {
    try { await createInspection(shipmentId, { batchId: vals.batchId as string, portLocation: vals.portLocation as string, summary: vals.summary as string, hasViolation: vals.hasViolation as boolean, inspectedAt: vals.inspectedAt ? (vals.inspectedAt as dayjs.Dayjs).toISOString() : undefined }); msgApi.success(t('savedSuccess')); setOpenIns(false); formIns.resetFields(); await load(); onReload(); } catch (e) { msgApi.error((e as Error).message); }
  };
  const handleFin = async (vals: Record<string, unknown>) => {
    if (!selectedIns) return;
    try { await addFinding(selectedIns, { batchId: vals.batchId as string, severity: vals.severity as InspectionFinding['severity'], descriptionAr: vals.descriptionAr as string, evidenceRef: vals.evidenceRef as string }); msgApi.success(t('savedSuccess')); setOpenFin(false); formFin.resetFields(); await load(); } catch (e) { msgApi.error((e as Error).message); }
  };

  return (
    <div>{ctx}
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}><Text type="secondary">{inspections.length} محضر تفتيش • {findings.length} ملاحظة</Text><Button type="primary" size="small" icon={<PlusOutlined />} onClick={() => setOpenIns(true)}>{t('addInspection')}</Button></div>
      <Table dataSource={inspections as unknown as Record<string, unknown>[]} rowKey="id" pagination={false} size="small" expandable={{
        expandedRowRender: (r: Record<string, unknown>) => {
          const fins = findings.filter((f) => f.inspectionId === r.id);
          return fins.length ? <Table dataSource={fins as unknown as Record<string, unknown>[]} rowKey="id" pagination={false} size="small" columns={[
            { title: t('severity'), dataIndex: 'severity', key: 'severity', render: (v: string) => <Tag color={severityColor[v]}>{severityLabel[v] || v}</Tag> },
            { title: t('description'), dataIndex: 'descriptionAr', key: 'descriptionAr', ellipsis: true },
            { title: 'الدليل', dataIndex: 'evidenceRef', key: 'evidenceRef' },
            { title: t('actions'), key: 'a', render: (_: unknown, row: Record<string, unknown>) => <Popconfirm title={t('confirmDelete')} onConfirm={async () => { try { await deleteFinding(row.id as string); msgApi.success(t('deletedSuccess')); await load(); } catch (e) { msgApi.error((e as Error).message); } }}><Button size="small" danger icon={<DeleteOutlined />} /></Popconfirm> },
          ]} /> : <Text type="secondary">لا ملاحظات</Text>;
        },
      }} columns={[
        { title: 'الموقع', dataIndex: 'portLocation', key: 'portLocation' },
        { title: t('inspectionDate'), dataIndex: 'inspectedAt', key: 'inspectedAt', render: (v: string) => fmtDate(v, 'ar') },
        { title: t('inspector'), dataIndex: 'inspectorRole', key: 'inspectorRole' },
        { title: t('violation'), dataIndex: 'hasViolation', key: 'hasViolation', render: (v: boolean) => v ? <Tag color="error">{t('hasViolation')}</Tag> : <Tag>{t('noViolation')}</Tag> },
        { title: 'ملاحظات', key: 'fins', render: (_: unknown, r: Record<string, unknown>) => `${findings.filter((f) => f.inspectionId === r.id).length}` },
        { title: t('actions'), key: 'a', render: (_: unknown, r: Record<string, unknown>) => <Space><Button size="small" onClick={() => { setSelectedIns(r.id as string); setOpenFin(true); }}>{t('addFinding')}</Button><Popconfirm title={t('confirmDelete')} onConfirm={async () => { try { const { deleteInspection } = await import('@/lib/services/inspectionService'); await deleteInspection(r.id as string); msgApi.success(t('deletedSuccess')); await load(); onReload(); } catch (e) { msgApi.error((e as Error).message); } }}><Button size="small" danger icon={<DeleteOutlined />} /></Popconfirm></Space> },
      ]} />
      <Modal open={openIns} onCancel={() => setOpenIns(false)} footer={null} title={t('addInspection')} destroyOnClose>
        <Form form={formIns} layout="vertical" onFinish={handleIns}>
          <Form.Item name="batchId" label={t('batchNumber') + ' (اختياري)'}><Select allowClear placeholder="على مستوى الشحنة أو لتشغيلة محددة" options={batches.map((b) => ({ value: b.id, label: `${b.batchNumber} — ${b.quantity}` }))} /></Form.Item>
          <Form.Item name="portLocation" label="موقع التفتيش"><Input placeholder="ساحة الميناء / رصيف" /></Form.Item>
          <Form.Item name="inspectedAt" label={t('inspectionDate')}><DatePicker showTime style={{ width: '100%' }} /></Form.Item>
          <Form.Item name="hasViolation" label={t('violation')} rules={[{ required: true }]}><Select options={[{ value: true, label: t('hasViolation') }, { value: false, label: t('noViolation') }]} /></Form.Item>
          <Form.Item name="summary" label="ملخص التفتيش"><Input.TextArea rows={3} /></Form.Item>
          <Button type="primary" htmlType="submit" block>{t('save')}</Button>
        </Form>
      </Modal>
      <Modal open={openFin} onCancel={() => setOpenFin(false)} footer={null} title={t('addFinding')} destroyOnClose>
        <Form form={formFin} layout="vertical" onFinish={handleFin}>
          <Form.Item name="batchId" label={t('batchNumber') + ' (اختياري)'}><Select allowClear options={batches.map((b) => ({ value: b.id, label: b.batchNumber }))} /></Form.Item>
          <Form.Item name="severity" label={t('severity')} rules={[{ required: true }]}><Select options={[{ value: 'LOW', label: 'منخفضة' }, { value: 'MEDIUM', label: 'متوسطة' }, { value: 'HIGH', label: 'عالية' }, { value: 'CRITICAL', label: 'حرجة' }]} /></Form.Item>
          <Form.Item name="descriptionAr" label={t('description')} rules={[{ required: true }]}><Input.TextArea rows={3} /></Form.Item>
          <Form.Item name="evidenceRef" label="مرجع الدليل"><Input placeholder="صورة/مستند" /></Form.Item>
          <Button type="primary" htmlType="submit" block>{t('save')}</Button>
        </Form>
      </Modal>
    </div>
  );
}

function SamplesTab({ shipmentId, batches, onReload }: { shipmentId: string; batches: Batch[]; onReload: () => void }) {
  const { t } = useLocale();
  const [msgApi, ctx] = message.useMessage();
  const [samples, setSamples] = useState<Sample[]>([]);
  const [transfers, setTransfers] = useState<SampleTransfer[]>([]);
  const [open, setOpen] = useState(false);
  const [openTr, setOpenTr] = useState(false);
  const [selectedSample, setSelectedSample] = useState<string | null>(null);
  const [form, formTr] = [Form.useForm()[0], Form.useForm()[0]];

  const load = async () => {
    const data = await getInspectionsForShipment(shipmentId);
    setSamples(data.samples);
    setTransfers(data.transfers);
  };
  useEffect(() => { load(); }, [shipmentId]);

  const coverage = computeSampleCoverage(batches, samples);
  const handleCreate = async (vals: Record<string, unknown>) => {
    try { await createSample(shipmentId, vals.batchId as string, { sampleCode: vals.sampleCode as string, collectedAt: vals.collectedAt ? (vals.collectedAt as dayjs.Dayjs).toISOString() : undefined }); msgApi.success(t('savedSuccess')); setOpen(false); form.resetFields(); await load(); onReload(); } catch (e) { msgApi.error((e as Error).message); }
  };
  const handleTransfer = async (vals: Record<string, unknown>) => {
    if (!selectedSample) return;
    try { await createSampleTransfer(selectedSample, { toDept: vals.toDept as string, notes: vals.notes as string }); msgApi.success(t('savedSuccess')); setOpenTr(false); formTr.resetFields(); await load(); } catch (e) { msgApi.error((e as Error).message); }
  };

  const batchMap = Object.fromEntries(batches.map((b) => [b.id, b.batchNumber]));

  return (
    <div>{ctx}
      <Row gutter={12} style={{ marginBottom: 12 }}><Col><Statistic title={t('sampleCoverage')} value={coverage.pct} suffix="%" valueStyle={{ color: coverage.pct === 100 ? tokens.color.success : tokens.color.warning }} /></Col><Col><Statistic title={t('samples')} value={samples.length} /></Col><Col><Statistic title={t('transfers')} value={transfers.length} /></Col></Row>
      {coverage.pct < 100 && <Alert type="warning" showIcon message="تغطية العينات غير مكتملة — يجب سحب عينة من كل منتج وكل تشغيلة" description={`التشغيلات غير المغطاة: ${coverage.missing.length}`} style={{ marginBottom: 12, borderRadius: 12 }} />}
      {coverage.pct === 100 && <Alert type="success" showIcon message="جميع التشغيلات مغطاة بعينات" style={{ marginBottom: 12, borderRadius: 12 }} />}
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}><Text type="secondary">{samples.length} عينة</Text><Button type="primary" size="small" icon={<PlusOutlined />} onClick={() => setOpen(true)} disabled={batches.length === 0}>{t('addSample')}</Button></div>
      <Table dataSource={samples as unknown as Record<string, unknown>[]} rowKey="id" pagination={false} size="small" columns={[
        { title: t('sampleCode'), dataIndex: 'sampleCode', key: 'sampleCode', render: (v: string) => <Text strong style={{ color: tokens.color.primary }}>{v}</Text> },
        { title: t('batchNumber'), dataIndex: 'batchId', key: 'batchId', render: (v: string) => batchMap[v] || v },
        { title: t('sampleStatus'), dataIndex: 'status', key: 'status', render: (v: string) => <Tag color={v === 'REPORTED' ? 'success' : v === 'COLLECTED' ? 'processing' : 'warning'}>{v}</Tag> },
        { title: t('collectedAt'), dataIndex: 'collectedAt', key: 'collectedAt', render: (v: string) => fmtDate(v, 'ar') },
        { title: t('actions'), key: 'a', render: (_: unknown, r: Record<string, unknown>) => (
          <Space>
            {r.status === 'COLLECTED' && <Button size="small" type="primary" onClick={() => { setSelectedSample(r.id as string); setOpenTr(true); }}>{t('addTransfer')}</Button>}
            {r.status !== 'REPORTED' && <Select size="small" placeholder={t('transition')} style={{ minWidth: 120 }} onChange={async (val) => { try { await transitionSample(r.id as string, val as Sample['status'], 'CONTROL_INSPECTOR'); msgApi.success(t('transitionSuccess')); await load(); } catch (e) { msgApi.error((e as Error).message); } }} options={[{ value: 'TRANSFERRED', label: 'منقولة' }, { value: 'IN_LAB', label: 'في المختبر' }, { value: 'REPORTED', label: 'تم التقرير' }].filter((o) => o.value !== r.status)} />}
            <Popconfirm title={t('confirmDelete')} onConfirm={async () => { try { await deleteSample(r.id as string); msgApi.success(t('deletedSuccess')); await load(); } catch (e) { msgApi.error((e as Error).message); } }}><Button size="small" danger icon={<DeleteOutlined />} /></Popconfirm>
          </Space>
        )},
      ]} />
      <Divider />
      <Text strong>{t('transfers')}</Text>
      <Table style={{ marginTop: 8 }} dataSource={transfers as unknown as Record<string, unknown>[]} rowKey="id" pagination={false} size="small" columns={[
        { title: t('sampleCode'), dataIndex: 'sampleId', key: 'sampleId', render: (v: string) => samples.find((s) => s.id === v)?.sampleCode || v },
        { title: t('toDept'), dataIndex: 'toDept', key: 'toDept' },
        { title: 'التاريخ', dataIndex: 'transferredAt', key: 'transferredAt', render: (v: string) => fmtDate(v, 'ar') },
        { title: 'ملاحظات', dataIndex: 'notes', key: 'notes', ellipsis: true },
      ]} />
      <Modal open={open} onCancel={() => setOpen(false)} footer={null} title={t('addSample')} destroyOnClose>
        <Alert type="info" showIcon message="عينة واحدة لكل تشغيلة — عينة لكل منتج وكل تشغيلة" style={{ marginBottom: 12, borderRadius: 12 }} />
        <Form form={form} layout="vertical" onFinish={handleCreate}>
          <Form.Item name="batchId" label={t('batchNumber')} rules={[{ required: true }]}><Select placeholder="اختر التشغيلة" options={batches.map((b) => ({ value: b.id, label: `${b.batchNumber} — ${b.quantity} ${b.unit || ''}` }))} /></Form.Item>
          <Form.Item name="sampleCode" label={t('sampleCode')} rules={[{ required: true }]}><Input placeholder="SMP-2026-001" /></Form.Item>
          <Form.Item name="collectedAt" label={t('collectedAt')}><DatePicker showTime style={{ width: '100%' }} /></Form.Item>
          <Button type="primary" htmlType="submit" block>{t('save')}</Button>
        </Form>
      </Modal>
      <Modal open={openTr} onCancel={() => setOpenTr(false)} footer={null} title={t('addTransfer')} destroyOnClose>
        <Form form={formTr} layout="vertical" onFinish={handleTransfer}>
          <Form.Item name="toDept" label={t('toDept')} rules={[{ required: true }]}><Select options={[{ value: 'LAB_DEPT', label: 'إدارة المختبر' }, { value: 'LABORATORY', label: 'المختبر' }]} /></Form.Item>
          <Form.Item name="notes" label="ملاحظات"><Input.TextArea rows={2} /></Form.Item>
          <Button type="primary" htmlType="submit" block>{t('save')}</Button>
        </Form>
      </Modal>
    </div>
  );
}

function LabTab({ shipmentId, batches, samples }: { shipmentId: string; batches: Batch[]; samples: Sample[] }) {
  const { t } = useLocale();
  const [msgApi, ctx] = message.useMessage();
  const [reports, setReports] = useState<LabReport[]>([]);
  const [versions, setVersions] = useState<LabResultVersion[]>([]);
  const [open, setOpen] = useState(false);
  const [openRetest, setOpenRetest] = useState(false);
  const [selectedReport, setSelectedReport] = useState<string | null>(null);
  const [form, formRetest] = [Form.useForm()[0], Form.useForm()[0]];

  const load = async () => {
    const data = await getLabHistoryForShipment(shipmentId);
    setReports(data.reports);
    setVersions(data.versions);
  };
  useEffect(() => { load(); }, [shipmentId]);

  const batchMap = Object.fromEntries(batches.map((b) => [b.id, b.batchNumber]));
  const sampleMap = Object.fromEntries(samples.map((s) => [s.id, s.sampleCode]));

  const handleReport = async (vals: Record<string, unknown>) => {
    try {
      await createLabReport(shipmentId, vals.batchId as string, vals.sampleId as string, { reportNumber: vals.reportNumber as string, overallResult: vals.overallResult as LabReport['overallResult'], detailsAr: vals.detailsAr as string }, vals.issuedByRole as string);
      msgApi.success(t('savedSuccess')); setOpen(false); form.resetFields(); await load();
    } catch (e) { msgApi.error((e as Error).message); }
  };
  const handleRetest = async (vals: Record<string, unknown>) => {
    if (!selectedReport) return;
    try {
      await addLabResultVersion(selectedReport, { result: vals.result as LabResultVersion['result'], detailsAr: vals.detailsAr as string, retestReason: vals.retestReason as string }, vals.decidedByRole as string);
      msgApi.success(t('savedSuccess')); setOpenRetest(false); formRetest.resetFields(); await load();
    } catch (e) { msgApi.error((e as Error).message); }
  };

  return (
    <div>{ctx}
      <Alert type="info" showIcon message={t('labOnlyNote')} description={t('immutableNote')} style={{ marginBottom: 12, borderRadius: 12 }} />
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}><Text type="secondary">{reports.length} تقرير • {versions.length} إصدار محفوظ</Text><Button type="primary" size="small" icon={<ExperimentOutlined />} onClick={() => setOpen(true)} disabled={samples.length === 0}>{t('addLabReport')}</Button></div>
      {samples.length === 0 && <Alert type="warning" showIcon message="يجب سحب عينة ونقلها للمختبر أولاً" style={{ marginBottom: 12 }} />}
      <Table dataSource={reports as unknown as Record<string, unknown>[]} rowKey="id" pagination={false} size="small" expandable={{
        expandedRowRender: (r: Record<string, unknown>) => {
          const vers = versions.filter((v) => v.labReportId === r.id).sort((a, b) => a.version - b.version);
          return vers.length ? <Table dataSource={vers as unknown as Record<string, unknown>[]} rowKey="id" pagination={false} size="small" columns={[
            { title: 'الإصدار', dataIndex: 'version', key: 'version', render: (v: number) => <Tag color="processing">V{v}</Tag> },
            { title: 'النتيجة', dataIndex: 'result', key: 'result', render: (v: string) => <Tag color={v === 'ACCEPTED' ? 'success' : v === 'REJECTED' ? 'error' : 'warning'}>{v}</Tag> },
            { title: 'التفاصيل', dataIndex: 'detailsAr', key: 'detailsAr', ellipsis: true },
            { title: 'سبب إعادة الاختبار', dataIndex: 'retestReason', key: 'retestReason', ellipsis: true },
            { title: 'المقرر', dataIndex: 'decidedByRole', key: 'decidedByRole' },
            { title: 'التاريخ', dataIndex: 'issuedAt', key: 'issuedAt', render: (v: string) => fmtDate(v, 'ar') },
          ]} /> : <Text type="secondary">لا إصدارات</Text>;
        },
      }} columns={[
        { title: t('reportNumber'), dataIndex: 'reportNumber', key: 'reportNumber', render: (v: string) => <Text strong style={{ color: tokens.color.primary }}>{v}</Text> },
        { title: t('batchNumber'), dataIndex: 'batchId', key: 'batchId', render: (v: string) => batchMap[v] || v },
        { title: 'العينة', dataIndex: 'sampleId', key: 'sampleId', render: (v: string) => sampleMap[v] || v },
        { title: t('overallResult'), dataIndex: 'overallResult', key: 'overallResult', render: (v: string) => <Tag color={v === 'ACCEPTED' ? 'success' : v === 'REJECTED' ? 'error' : v === 'PENDING' ? 'default' : 'warning'}>{v}</Tag> },
        { title: 'الإصدار', dataIndex: 'currentVersion', key: 'currentVersion', render: (v: number) => <Tag>V{v}</Tag> },
        { title: t('actions'), key: 'a', render: (_: unknown, r: Record<string, unknown>) => <Button size="small" onClick={() => { setSelectedReport(r.id as string); setOpenRetest(true); }}>{t('addRetest')}</Button> },
      ]} />
      <Modal open={open} onCancel={() => setOpen(false)} footer={null} title={t('addLabReport')} destroyOnClose>
        <Form form={form} layout="vertical" onFinish={handleReport}>
          <Form.Item name="batchId" label={t('batchNumber')} rules={[{ required: true }]}><Select options={batches.map((b) => ({ value: b.id, label: b.batchNumber }))} /></Form.Item>
          <Form.Item name="sampleId" label={t('sampleCode')} rules={[{ required: true }]}><Select options={samples.map((s) => ({ value: s.id, label: s.sampleCode }))} /></Form.Item>
          <Form.Item name="reportNumber" label={t('reportNumber')} rules={[{ required: true }]}><Input placeholder="LAB-2026-001" /></Form.Item>
          <Form.Item name="overallResult" label={t('overallResult')} rules={[{ required: true }]}><Select options={[{ value: 'ACCEPTED', label: t('accepted') }, { value: 'REJECTED', label: t('rejected') }, { value: 'CONDITIONAL', label: t('conditional') }, { value: 'PENDING', label: t('pending') }]} /></Form.Item>
          <Form.Item name="issuedByRole" label="الدور المصدر" rules={[{ required: true }]}><Select options={[{ value: 'LAB_STAFF', label: 'موظف مختبر' }, { value: 'LAB_SUPERVISOR', label: 'مشرف مختبر' }]} /></Form.Item>
          <Form.Item name="detailsAr" label="التفاصيل"><Input.TextArea rows={3} /></Form.Item>
          <Button type="primary" htmlType="submit" block>{t('save')}</Button>
        </Form>
      </Modal>
      <Modal open={openRetest} onCancel={() => setOpenRetest(false)} footer={null} title={t('addRetest')} destroyOnClose>
        <Alert type="warning" showIcon message={t('labOnlyNote')} style={{ marginBottom: 12, borderRadius: 12 }} />
        <Form form={formRetest} layout="vertical" onFinish={handleRetest}>
          <Form.Item name="result" label="النتيجة الجديدة" rules={[{ required: true }]}><Select options={[{ value: 'ACCEPTED', label: t('accepted') }, { value: 'REJECTED', label: t('rejected') }, { value: 'CONDITIONAL', label: t('conditional') }]} /></Form.Item>
          <Form.Item name="decidedByRole" label="المقرر (مختبر فقط)" rules={[{ required: true }]}><Select options={[{ value: 'LAB_STAFF', label: 'موظف مختبر' }, { value: 'LAB_SUPERVISOR', label: 'مشرف مختبر' }]} /></Form.Item>
          <Form.Item name="retestReason" label={t('retestReason')} rules={[{ required: true }]}><Input.TextArea rows={2} /></Form.Item>
          <Form.Item name="detailsAr" label="التفاصيل"><Input.TextArea rows={2} /></Form.Item>
          <Button type="primary" htmlType="submit" block>{t('save')}</Button>
        </Form>
      </Modal>
    </div>
  );
}

function ColdChainTab({ shipmentId, products, batches, onReload }: { shipmentId: string; products: Product[]; batches: Batch[]; onReload: () => void }) {
  const { t } = useLocale();
  const [msgApi, ctx] = message.useMessage();
  const [records, setRecords] = useState<TemperatureRecord[]>([]);
  const [open, setOpen] = useState(false);
  const [form] = Form.useForm();

  const load = async () => { setRecords(await getTemperatureRecordsForShipment(shipmentId)); };
  useEffect(() => { load(); }, [shipmentId]);

  const productMap = Object.fromEntries(products.map((p) => [p.id, p.nameAr]));
  const batchMap = Object.fromEntries(batches.map((b) => [b.id, b.batchNumber]));

  const handle = async (vals: Record<string, unknown>) => {
    // Parse readings: comma-separated temps
    const raw = vals.readingsText as string;
    const temps = raw.split(',').map((s) => parseFloat(s.trim())).filter((n) => !isNaN(n));
    if (temps.length === 0) { msgApi.error('أدخل قراءات صحيحة مفصولة بفواصل'); return; }
    const readings = temps.map((tempC, i) => ({ at: new Date(Date.now() + i * 60000).toISOString(), tempC }));
    try {
      await createTemperatureRecord(shipmentId, { batchId: vals.batchId as string, productId: vals.productId as string, loggerId: vals.loggerId as string, readings, reportRef: vals.reportRef as string });
      msgApi.success(t('savedSuccess')); setOpen(false); form.resetFields(); await load(); onReload();
    } catch (e) { msgApi.error((e as Error).message); }
  };

  return (
    <div>{ctx}
      <Alert type="info" showIcon message={t('productSpecificNote')} description="كل منتج له حدوده الخاصة — سيتم كشف التجاوز تلقائياً بناءً على حدود المنتج." style={{ marginBottom: 12, borderRadius: 12 }} />
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}><Text type="secondary">{records.length} سجل حرارة</Text><Button type="primary" size="small" icon={<FireOutlined />} onClick={() => setOpen(true)} disabled={products.length === 0 && batches.length === 0}>{t('addTempRecord')}</Button></div>
      <Table dataSource={records as unknown as Record<string, unknown>[]} rowKey="id" pagination={false} size="small" columns={[
        { title: 'المنتج/التشغيلة', key: 'target', render: (_: unknown, r: Record<string, unknown>) => (r.productId ? productMap[r.productId as string] || r.productId : batchMap[r.batchId as string] || r.batchId) as string || '—' },
        { title: t('loggerId'), dataIndex: 'loggerId', key: 'loggerId' },
        { title: 'القراءات', dataIndex: 'readings', key: 'readings', render: (v: { tempC: number }[]) => v ? `${v.length} قراءة — min ${Math.min(...v.map((x) => x.tempC)).toFixed(1)} / max ${Math.max(...v.map((x) => x.tempC)).toFixed(1)} °C` : '—' },
        { title: 'التجاوز', dataIndex: 'excursionDetected', key: 'excursionDetected', render: (v: boolean) => v ? <Tag color="error">{t('excursionDetected')}</Tag> : <Tag color="success">{t('noExcursion')}</Tag> },
        { title: 'التاريخ', dataIndex: 'recordedAt', key: 'recordedAt', render: (v: string) => fmtDate(v, 'ar') },
        { title: t('actions'), key: 'a', render: (_: unknown, r: Record<string, unknown>) => !r.reviewedByRole ? <Button size="small" onClick={async () => { try { await reviewTemperatureRecord(r.id as string, 'CONTROL_INSPECTOR'); msgApi.success('تمت المراجعة'); await load(); } catch (e) { msgApi.error((e as Error).message); } }}>مراجعة</Button> : <Tag color="success">تمت المراجعة</Tag> },
      ]} />
      <Modal open={open} onCancel={() => setOpen(false)} footer={null} title={t('addTempRecord')} destroyOnClose>
        <Form form={form} layout="vertical" onFinish={handle}>
          <Form.Item name="productId" label={t('productName') + ' (اختياري)'}><Select allowClear placeholder="اختر المنتج لتطبيق حدوده" options={products.map((p) => ({ value: p.id, label: `${p.nameAr} ${p.tempMinC != null ? `(${p.tempMinC}→${p.tempMaxC}°C)` : '(لا حدود)'}` }))} /></Form.Item>
          <Form.Item name="batchId" label={t('batchNumber') + ' (اختياري)'}><Select allowClear options={batches.map((b) => ({ value: b.id, label: b.batchNumber }))} /></Form.Item>
          <Form.Item name="loggerId" label={t('loggerId')}><Input placeholder="LOGGER-001" /></Form.Item>
          <Form.Item name="readingsText" label={t('readings') + ' — درجات °C مفصولة بفواصل'} rules={[{ required: true }]}><Input.TextArea rows={2} placeholder="مثال: 3.2, 4.1, 8.5, 9.1" /></Form.Item>
          <Form.Item name="reportRef" label="مرجع التقرير"><Input /></Form.Item>
          <Button type="primary" htmlType="submit" block>{t('save')}</Button>
        </Form>
      </Modal>
    </div>
  );
}


function ShipmentFilesTab({ shipmentId, onReload }: { shipmentId: string; onReload: () => void }) {
  const { t } = useLocale();
  const [msgApi, ctx] = message.useMessage();
  const [uploadOpen, setUploadOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [selectedFileId, setSelectedFileId] = useState<string | null>(null);
  const [viewerFile, setViewerFile] = useState<{ id:string; format:string; displayName:string } | null>(null);
  const [activeSubTab, setActiveSubTab] = useState('files');

  // Load first file for review/optimize defaults
  const handleFilesRefresh = async ()=>{
    setRefreshKey(x=>x+1);
    // Auto pick first file if none selected
    try {
      const { listFilesForShipment } = await import('@/lib/services/fileService');
      const files = await listFilesForShipment(shipmentId);
      if (files.length && !selectedFileId) setSelectedFileId(files[0].id);
    } catch {}
    onReload();
  };

  useEffect(()=>{ handleFilesRefresh(); }, [shipmentId]);

  return (
    <div>
      {ctx}
      <Alert type="info" showIcon message="الملفات الذكية — رفع آمن" description="رفع PDF/JPG/PNG/CSV مع تحقق بالتواقيع، بصمة SHA-256، تخزين مجزأ، كشف تكرار، واسم عرض آمن. لن يتم الكتابة فوق الأصل." style={{ marginBottom:12, borderRadius:12 }} />
      <div style={{ display:'flex', justifyContent:'space-between', marginBottom:12, flexWrap:'wrap', gap:8 }}>
        <Text type="secondary">إدارة ملفات هذه الشحنة — 4 مراحل: ملفات / مراجعة / تحسين / عارض</Text>
        <Space>
          <Button type="primary" icon={<UploadOutlined />} onClick={()=> setUploadOpen(true)}>رفع ملف الشحنة / Upload Shipment File</Button>
          {selectedFileId && <Button icon={<EyeOutlined />} onClick={async()=>{
            const { getFileById } = await import('@/lib/services/fileService');
            const f = await getFileById(selectedFileId) as unknown as { id:string; fileFormat:string; displayFilename:string } | undefined;
            if(f) setViewerFile({ id:f.id, format:f.fileFormat, displayName:f.displayFilename });
          }}>فتح ملف الشحنة / Open Shipment File</Button>}
        </Space>
      </div>

      <Tabs
        activeKey={activeSubTab}
        onChange={setActiveSubTab}
        items={[
          {
            key:'files', label: 'الملفات (A1-A2-A7)', children: (
              <div>
                <FileList shipmentId={shipmentId} refreshKey={refreshKey} onRefresh={handleFilesRefresh} />
                <div style={{ marginTop:16 }}><StorageUsageCard /></div>
                <div style={{ marginTop:8 }}>
                  <Text type="secondary" style={{ fontSize:11 }}>اختر ملفاً لمراجعته أو تحسينه أو عرضه — النقر على “استخراج” يفتح لوحة الاستخراج، و”فتح ملف الشحنة” يفتح العارض الكامل.</Text>
                  <Space style={{ marginTop:8 }}>
                    {selectedFileId && <Tag color="processing">الملف المختار: {selectedFileId.slice(0,12)}...</Tag>}
                    <Button size="small" onClick={async()=>{
                      const { listFilesForShipment } = await import('@/lib/services/fileService');
                      const files = await listFilesForShipment(shipmentId);
                      if(files[0]) setSelectedFileId(files[0].id);
                    }}>تحديد أول ملف</Button>
                  </Space>
                </div>
              </div>
            )
          },
          {
            key:'review', label: 'مساحة المراجعة (A5)', children: (
              selectedFileId ? <ReviewWorkspace fileId={selectedFileId} shipmentId={shipmentId} onFinalized={()=> msgApi.success('اكتملت المراجعة — بانتظار الترحيل اليدوي للسجلات الرسمية (لا ترحيل تلقائي)')} />
              : <Alert type="warning" showIcon message="اختر ملفاً أولاً" description="ارفع ملفاً ثم اختره من تبويب الملفات لبدء المراجعة." />
            )
          },
          {
            key:'optimize', label: 'تحسين غير متلف (A6)', children: (
              selectedFileId ? <OptimizationPanel fileId={selectedFileId} fileFormat={(reviewsFileFormat(selectedFileId) || 'PDF')} />
              : <Alert type="warning" showIcon message="اختر ملفاً للتحسين" />
            )
          },
          {
            key:'viewer', label: 'العارض الرقمي (A9)', children: (
              viewerFile ? <FileViewer fileId={viewerFile.id} fileFormat={viewerFile.format} displayFilename={viewerFile.displayName} shipmentId={shipmentId} />
              : selectedFileId ? <Button type="primary" icon={<EyeOutlined />} onClick={async()=>{
                const { getFileById } = await import('@/lib/services/fileService');
                const f = await getFileById(selectedFileId) as unknown as { id:string; fileFormat:string; displayFilename:string } | undefined;
                if(f) setViewerFile({ id:f.id, format:f.fileFormat, displayName:f.displayFilename });
              }}>فتح العارض للملف المختار</Button>
              : <Alert type="info" showIcon message="العارض الرقمي — PDF/صور/CSV" description="يعرض الحزمة مرتبة مع مصغرات، تكبير، تدوير، بحث OCR، وتحميل كسول." />
            )
          },
        ]}
      />

      <Modal open={uploadOpen} onCancel={()=> setUploadOpen(false)} footer={null} title={<><UploadOutlined style={{ marginInlineEnd:8 }}/>رفع ملف الشحنة</>} width={640} destroyOnClose>
        <UploadShipmentFile shipmentId={shipmentId} onUploaded={()=> { setRefreshKey(x=>x+1); setUploadOpen(false); onReload(); msgApi.success(t('savedSuccess')); }} />
      </Modal>

      <Modal open={!!viewerFile} onCancel={()=> setViewerFile(null)} footer={null} width={1220} style={{ top:20 }} destroyOnClose title={<><EyeOutlined style={{ marginInlineEnd:8 }}/>فتح ملف الشحنة — {viewerFile?.displayName}</>}>
        {viewerFile && <FileViewer fileId={viewerFile.id} fileFormat={viewerFile.format} displayFilename={viewerFile.displayName} shipmentId={shipmentId} />}
      </Modal>
    </div>
  );
}

function reviewsFileFormat(fileId:string): string {
  // sync helper — will be replaced by async load; default PDF
  return 'PDF';
}

// ── Main Detail ────────────────────────

export function ShipmentDetailClient({ id }: { id: string }) {
  const { t, locale } = useLocale();
  const [msgApi, ctx] = message.useMessage();
  const [loading, setLoading] = useState(true);
  const [bundle, setBundle] = useState<Awaited<ReturnType<typeof getShipmentBundle>> | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [transitioning, setTransitioning] = useState(false);
  const [samples, setSamples] = useState<Sample[]>([]);

  const load = async () => {
    try {
      const b = await getShipmentBundle(id);
      setBundle(b);
      // also load samples for lab tab prefill
      const s = await repos.samples.getByIndex('shipmentId', id) as Sample[];
      setSamples(s);
    } catch (e) { msgApi.error((e as Error).message); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, [id]);

  if (loading) return <div style={{ padding: 40, textAlign: 'center' }}><Alert type="info" message="تحميل..." /></div>;
  if (!bundle) return <Alert type="error" message="الشحنة غير موجودة" />;

  const s = bundle.shipment as Shipment;
  const nextStatuses = SHIPMENT_STATUS_OPTIONS.filter((o) => o.value !== s.status);

  return (
    <div>
      {ctx}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
        <Space>
          <Link href="/shipments"><Button icon={<ArrowLeftOutlined />}>رجوع</Button></Link>
          <Title level={4} style={{ margin: 0, color: tokens.color.primary }}>{s.shipmentNumber}</Title>
          <StateTag status={s.status} />
        </Space>
        <Space>
          <Button icon={<EditOutlined />} onClick={() => setEditOpen(true)}>{t('edit')}</Button>
          <Select placeholder={t('transition')} style={{ minWidth: 200 }} options={nextStatuses.map((o) => ({ value: o.value, label: o.labelAr }))} onChange={async (val) => {
            try { setTransitioning(true); await transitionShipment(s.id, val as Shipment['status'], 'CONTROL_DUTY_OFFICER'); msgApi.success(t('transitionSuccess')); await load(); } catch (e) { msgApi.error((e as Error).message); } finally { setTransitioning(false); }
          }} loading={transitioning} />
        </Space>
      </div>

      <Card style={{ borderRadius: tokens.radius.lg, marginBottom: 16 }}>
        <Descriptions bordered size="small" column={{ xs: 1, sm: 2 }}>
          <Descriptions.Item label={t('shipmentNumber')}>{s.shipmentNumber}</Descriptions.Item>
          <Descriptions.Item label={t('status')}><StateTag status={s.status} /></Descriptions.Item>
          <Descriptions.Item label={t('port')}>{s.portNameAr || s.portId || '—'}</Descriptions.Item>
          <Descriptions.Item label={t('originCountry')}>{s.originCountry || '—'}</Descriptions.Item>
          <Descriptions.Item label={t('importer')} span={2}>{s.importerName || '—'}</Descriptions.Item>
          <Descriptions.Item label="موافقة الاستيراد">{s.importApprovalNumber || '—'}</Descriptions.Item>
          <Descriptions.Item label="تاريخ الموافقة">{fmtDate(s.importApprovalDate, locale)}</Descriptions.Item>
          <Descriptions.Item label="صلاحية التخليص">{fmtDate(s.clearanceExpiryDate, locale)}</Descriptions.Item>
          <Descriptions.Item label={t('createdAt')}>{fmtDate(s.createdAt, locale)}</Descriptions.Item>
          <Descriptions.Item label="ملاحظات" span={2}>{s.notes || '—'}</Descriptions.Item>
        </Descriptions>
      </Card>

      <Card style={{ borderRadius: tokens.radius.lg }}>
        <Tabs
          defaultActiveKey="invoices"
          items={[
            { key: 'files', label: <><FileZipOutlined /> الملفات الذكية</>, children: <ShipmentFilesTab shipmentId={id} onReload={load} /> },
            { key: 'invoices', label: <><FileTextOutlined /> {t('invoices')} ({bundle.invoices.length})</>, children: <InvoicesTab shipmentId={id} invoices={bundle.invoices as ShipmentInvoice[]} onReload={load} /> },
            { key: 'products', label: <><ShopOutlined /> {t('products')} ({bundle.products.length})</>, children: <ProductsTab shipmentId={id} products={bundle.products as Product[]} onReload={load} /> },
            { key: 'batches', label: <><InboxOutlined /> {t('batches')} ({bundle.batches.length})</>, children: <BatchesTab shipmentId={id} batches={bundle.batches as Batch[]} products={bundle.products as Product[]} onReload={load} /> },
            { key: 'documents', label: <><FileTextOutlined /> {t('documents')} ({bundle.documents.length})</>, children: <DocumentsTab shipmentId={id} documents={bundle.documents as ShipmentDocument[]} onReload={load} /> },
            { key: 'inspections', label: <><EyeOutlined /> {t('inspections')}</>, children: <InspectionsTab shipmentId={id} batches={bundle.batches as Batch[]} onReload={load} /> },
            { key: 'samples', label: <><ExperimentOutlined /> {t('samples')}</>, children: <SamplesTab shipmentId={id} batches={bundle.batches as Batch[]} onReload={load} /> },
            { key: 'lab', label: <><ExperimentOutlined /> {t('labReports')}</>, children: <LabTab shipmentId={id} batches={bundle.batches as Batch[]} samples={samples} /> },
            { key: 'coldchain', label: <><FireOutlined /> {t('coldChain')}</>, children: <ColdChainTab shipmentId={id} products={bundle.products as Product[]} batches={bundle.batches as Batch[]} onReload={load} /> },
            { key: 'handovers', label: <><SwapRightOutlined /> {t('handovers')} ({bundle.handovers.length})</>, children: <HandoversTab shipmentId={id} handovers={bundle.handovers as HandoverRecord[]} onReload={load} /> },
            { key: 'receipts', label: <><SafetyCertificateOutlined /> {t('receipts')} ({bundle.receipts.length})</>, children: <ReceiptsTab shipmentId={id} receipts={bundle.receipts as DocumentReceipt[]} documents={bundle.documents as ShipmentDocument[]} onReload={load} /> },
            { key: 'transit', label: <><SwapRightOutlined /> النقل ودفتر التشغيلات</>, children: <ShipmentTransitTab shipmentId={id} products={bundle.products as Product[]} batches={bundle.batches as Batch[]} onReload={load} /> },
            { key: 'quarantine', label: <><LockOutlined /> {t('quarantine')}</>, children: <QuarantineTab shipmentId={id} batches={bundle.batches as Batch[]} onReload={load} /> },
            { key: 'clearance', label: <><SafetyCertificateOutlined /> {t('clearance')}</>, children: <ClearanceTab shipmentId={id} batches={bundle.batches as Batch[]} onReload={load} /> },
            { key: 'closure', label: <><CheckCircleOutlined /> {t('closure')}</>, children: <ClosureTab shipmentId={id} shipment={s as unknown as Shipment} onReload={load} /> },
            { key: 'trace', label: <><SafetyCertificateOutlined /> {t('traceability')}</>, children: (
              <div>
                <Alert type="info" showIcon message={t('batchTrace')} description={t('packingListNote')} style={{ marginBottom: 12, borderRadius: 12 }} />
                <Table dataSource={bundle.batches as unknown as Record<string, unknown>[]} rowKey="id" pagination={false} size="small" columns={[
                  { title: t('batchNumber'), dataIndex: 'batchNumber', key: 'batchNumber' },
                  { title: t('productName'), dataIndex: 'productId', key: 'productId', render: (v: string) => (bundle.products as Product[]).find((p) => p.id === v)?.nameAr || v },
                  { title: t('quantity'), dataIndex: 'quantity', key: 'quantity' },
                  { title: t('status'), dataIndex: 'status', key: 'status', render: (v: string) => <StateTag status={v} size="small" /> },
                ]} />
              </div>
            ) },
            { key: 'audit', label: <>{t('audit')} ({bundle.audits.length})</>, children: (
              <div>
                <Alert type="warning" showIcon message={t('localAuditNote')} style={{ marginBottom: 12, borderRadius: 12 }} />
                <Timeline items={bundle.audits.slice().sort((a: { occurredAt: string }, b: { occurredAt: string }) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime()).slice(0, 50).map((a: { action: string; actorRole: string; occurredAt: string }) => ({
                  children: <div><Text strong>{a.action}</Text> <Tag>{a.actorRole}</Tag><div style={{ fontSize: 11, color: tokens.color.textMuted }}>{fmtDate(a.occurredAt, locale)}</div></div>,
                }))} />
                {bundle.audits.length === 0 && <Text type="secondary">لا يوجد سجل بعد</Text>}
              </div>
            ) },
          ]}
        />
      </Card>

      <Modal open={editOpen} onCancel={() => setEditOpen(false)} footer={null} title={t('editShipment')} destroyOnClose width={560}>
        <ShipmentForm initial={s as unknown as Shipment} onSubmit={async (vals) => {
          try { await updateShipment(s.id, vals as Partial<Shipment>); msgApi.success(t('savedSuccess')); setEditOpen(false); await load(); } catch (e) { msgApi.error((e as Error).message); }
        }} onCancel={() => setEditOpen(false)} />
      </Modal>
    </div>
  );
}
