'use client';
import { useEffect, useState } from 'react';
import { Card, Tabs, Descriptions, Typography, Tag, Button, Table, Space, Alert, Modal, Form, Input, InputNumber, Select, DatePicker, message, Popconfirm, Timeline, Divider, Statistic, Row, Col } from 'antd';
import { ArrowLeftOutlined, EditOutlined, PlusOutlined, DeleteOutlined, FileTextOutlined, InboxOutlined, ShopOutlined, SafetyCertificateOutlined, SwapRightOutlined } from '@ant-design/icons';
import Link from 'next/link';
import { useLocale } from '@/i18n/useLocale';
import { tokens } from '@/ui/theme/tokens';
import { fmtDate, fmtNumber } from '@/lib/utils/formatters';
import { StateTag, DocStatusTag } from '@/ui/components/StateTag';
import { SHIPMENT_STATUS_OPTIONS, BATCH_STATUS_OPTIONS } from '@/ui/components/StatusSelect';
import { getShipmentBundle, updateShipment, transitionShipment, addInvoice, updateInvoice, deleteInvoice, addProduct, updateProduct, deleteProduct, addBatch, updateBatch, transitionBatch, deleteBatch, upsertDocument, verifyDocument, createHandover, createReceipt, DOCUMENT_TYPES } from '@/lib/services/shipmentService';
import { ShipmentForm } from '@/ui/components/ShipmentForm';
import type { Shipment, ShipmentInvoice, Product, Batch, ShipmentDocument, HandoverRecord, DocumentReceipt } from '@/lib/db/types';
import dayjs from 'dayjs';

const { Title, Text, Paragraph } = Typography;

// ── Invoices tab ───────────────────────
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
    <div>
      {ctx}
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
        <Text type="secondary">{invoices.length} فاتورة</Text>
        <Button type="primary" size="small" icon={<PlusOutlined />} onClick={() => { setEditing(null); form.resetFields(); setOpen(true); }}>{t('addInvoice')}</Button>
      </div>
      <Table dataSource={invoices as unknown as Record<string, unknown>[]} rowKey="id" pagination={false} size="small" columns={[
        { title: t('invoiceNumber'), dataIndex: 'invoiceNumber', key: 'invoiceNumber', render: (v: string) => <Text strong>{v}</Text> },
        { title: 'التاريخ', dataIndex: 'invoiceDate', key: 'invoiceDate', render: (v: string) => fmtDate(v, 'ar') },
        { title: t('totalAmount'), dataIndex: 'totalAmount', key: 'totalAmount', render: (v: number, r: Record<string, unknown>) => v != null ? `${fmtNumber(v, 'ar')} ${r.currency}` : '—' },
        { title: t('actions'), key: 'a', render: (_: unknown, r: Record<string, unknown>) => (
          <Space><Button size="small" onClick={() => { setEditing(r as unknown as ShipmentInvoice); form.setFieldsValue({ invoiceNumber: r.invoiceNumber, invoiceDate: r.invoiceDate ? dayjs(r.invoiceDate as string) : undefined, totalAmount: r.totalAmount, currency: r.currency }); setOpen(true); }}>{t('edit')}</Button>
            <Popconfirm title={t('confirmDelete')} onConfirm={async () => { try { await deleteInvoice(r.id as string); msgApi.success(t('deletedSuccess')); onReload(); } catch (e) { msgApi.error((e as Error).message); } }}><Button size="small" danger icon={<DeleteOutlined />} /></Popconfirm></Space>
        ) },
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

// ── Products tab ───────────────────────
function ProductsTab({ shipmentId, products, onReload }: { shipmentId: string; products: Product[]; onReload: () => void }) {
  const { t } = useLocale();
  const [msgApi, ctx] = message.useMessage();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [form] = Form.useForm();

  const handle = async (vals: Record<string, unknown>) => {
    try {
      if (editing) await updateProduct(editing.id, { nameAr: vals.nameAr as string, nameEn: vals.nameEn as string, productCode: vals.productCode as string, manufacturer: vals.manufacturer as string, tempMinC: vals.tempMinC as number, tempMaxC: vals.tempMaxC as number });
      else await addProduct(shipmentId, { nameAr: vals.nameAr as string, nameEn: vals.nameEn as string, productCode: vals.productCode as string, manufacturer: vals.manufacturer as string, tempMinC: vals.tempMinC as number, tempMaxC: vals.tempMaxC as number });
      msgApi.success(t('savedSuccess')); setOpen(false); setEditing(null); form.resetFields(); onReload();
    } catch (e) { msgApi.error((e as Error).message); }
  };

  return (
    <div>
      {ctx}
      <Alert type="info" showIcon message={t('tempLimits')} description="حدود الحرارة خاصة بكل منتج — لا يوجد حد عام واحد. اتركها فارغة إذا لم تكن شحنة مبردة." style={{ marginBottom: 12, borderRadius: 12 }} />
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
        <Text type="secondary">{products.length} منتج</Text>
        <Button type="primary" size="small" icon={<PlusOutlined />} onClick={() => { setEditing(null); form.resetFields(); setOpen(true); }}>{t('addProduct')}</Button>
      </div>
      <Table dataSource={products as unknown as Record<string, unknown>[]} rowKey="id" pagination={false} size="small" columns={[
        { title: t('productName'), dataIndex: 'nameAr', key: 'nameAr', render: (v: string) => <Text strong>{v}</Text> },
        { title: t('productCode'), dataIndex: 'productCode', key: 'productCode' },
        { title: t('manufacturer'), dataIndex: 'manufacturer', key: 'manufacturer', ellipsis: true },
        { title: t('tempLimits'), key: 'temp', render: (_: unknown, r: Record<string, unknown>) => r.tempMinC != null || r.tempMaxC != null ? `${r.tempMinC ?? '—'} → ${r.tempMaxC ?? '—'} °C` : '—' },
        { title: t('actions'), key: 'a', render: (_: unknown, r: Record<string, unknown>) => (
          <Space><Button size="small" onClick={() => { setEditing(r as unknown as Product); form.setFieldsValue({ nameAr: r.nameAr, nameEn: r.nameEn, productCode: r.productCode, manufacturer: r.manufacturer, tempMinC: r.tempMinC, tempMaxC: r.tempMaxC }); setOpen(true); }}>{t('edit')}</Button>
            <Popconfirm title={t('confirmDelete')} description="سيتم منع الحذف إذا كان هناك تشغيلات مرتبطة" onConfirm={async () => { try { await deleteProduct(r.id as string); msgApi.success(t('deletedSuccess')); onReload(); } catch (e) { msgApi.error((e as Error).message); } }}><Button size="small" danger icon={<DeleteOutlined />} /></Popconfirm></Space>
        ) },
      ]} />
      <Modal open={open} onCancel={() => { setOpen(false); setEditing(null); }} footer={null} title={editing ? 'تعديل منتج' : t('addProduct')} destroyOnClose>
        <Form form={form} layout="vertical" onFinish={handle}>
          <Form.Item name="nameAr" label={t('productName')} rules={[{ required: true }]}><Input /></Form.Item>
          <Form.Item name="nameEn" label={t('productName') + ' (EN)'}><Input /></Form.Item>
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

// ── Batches tab ────────────────────────
function BatchesTab({ shipmentId, batches, products, onReload }: { shipmentId: string; batches: Batch[]; products: Product[]; onReload: () => void }) {
  const { t, locale } = useLocale();
  const [msgApi, ctx] = message.useMessage();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Batch | null>(null);
  const [form] = Form.useForm();

  const productMap = Object.fromEntries(products.map((p) => [p.id, p.nameAr]));

  const handle = async (vals: Record<string, unknown>) => {
    try {
      if (editing) {
        await updateBatch(editing.id, { batchNumber: vals.batchNumber as string, quantity: vals.quantity as number, unit: vals.unit as string, expiryDate: vals.expiryDate ? (vals.expiryDate as dayjs.Dayjs).toISOString() : undefined, manufacturingDate: vals.manufacturingDate ? (vals.manufacturingDate as dayjs.Dayjs).toISOString() : undefined });
      } else {
        await addBatch(shipmentId, vals.productId as string, { batchNumber: vals.batchNumber as string, quantity: vals.quantity as number, unit: vals.unit as string, expiryDate: vals.expiryDate ? (vals.expiryDate as dayjs.Dayjs).toISOString() : undefined, manufacturingDate: vals.manufacturingDate ? (vals.manufacturingDate as dayjs.Dayjs).toISOString() : undefined });
      }
      msgApi.success(t('savedSuccess')); setOpen(false); setEditing(null); form.resetFields(); onReload();
    } catch (e) { msgApi.error((e as Error).message); }
  };

  return (
    <div>
      {ctx}
      <Alert type="warning" showIcon message={t('packingListNote')} style={{ marginBottom: 12, borderRadius: 12 }} />
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
        <Text type="secondary">{batches.length} تشغيلة — {t('batchTrace')}</Text>
        <Button type="primary" size="small" icon={<PlusOutlined />} disabled={products.length === 0} onClick={() => { setEditing(null); form.resetFields(); setOpen(true); }}>{t('addBatch')}</Button>
      </div>
      {products.length === 0 && <Alert type="warning" showIcon message="يجب إضافة منتج أولاً قبل إضافة التشغيلات" style={{ marginBottom: 12 }} />}
      <Table dataSource={batches as unknown as Record<string, unknown>[]} rowKey="id" pagination={false} size="small" scroll={{ x: 800 }} columns={[
        { title: t('batchNumber'), dataIndex: 'batchNumber', key: 'batchNumber', render: (v: string) => <Text strong style={{ color: tokens.color.primary }}>{v}</Text> },
        { title: t('productName'), dataIndex: 'productId', key: 'productId', render: (v: string) => productMap[v] || v },
        { title: t('quantity'), dataIndex: 'quantity', key: 'quantity', render: (v: number, r: Record<string, unknown>) => `${fmtNumber(v, locale)} ${r.unit || ''}` },
        { title: t('status'), dataIndex: 'status', key: 'status', render: (v: string) => <StateTag status={v} size="small" /> },
        { title: t('expiryDate'), dataIndex: 'expiryDate', key: 'expiryDate', render: (v: string) => fmtDate(v, locale) },
        { title: t('actions'), key: 'a', width: 200, render: (_: unknown, r: Record<string, unknown>) => (
          <Space size={4}>
            <Select size="small" placeholder={t('transition')} style={{ minWidth: 140 }} onChange={async (val) => { try { await transitionBatch(r.id as string, val as Batch['status'], 'CONTROL_DUTY_OFFICER'); msgApi.success(t('transitionSuccess')); onReload(); } catch (e) { msgApi.error((e as Error).message); } }} options={BATCH_STATUS_OPTIONS.filter((o) => o.value !== r.status).map((o) => ({ value: o.value, label: o.labelAr }))} />
            <Button size="small" onClick={() => { setEditing(r as unknown as Batch); form.setFieldsValue({ productId: r.productId, batchNumber: r.batchNumber, quantity: r.quantity, unit: r.unit, expiryDate: r.expiryDate ? dayjs(r.expiryDate as string) : undefined, manufacturingDate: r.manufacturingDate ? dayjs(r.manufacturingDate as string) : undefined }); setOpen(true); }}>{t('edit')}</Button>
            <Popconfirm title={t('confirmDelete')} onConfirm={async () => { try { await deleteBatch(r.id as string); msgApi.success(t('deletedSuccess')); onReload(); } catch (e) { msgApi.error((e as Error).message); } }}><Button size="small" danger icon={<DeleteOutlined />} /></Popconfirm>
          </Space>
        ) },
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

// ── Documents tab ──────────────────────
function DocumentsTab({ shipmentId, documents, onReload }: { shipmentId: string; documents: ShipmentDocument[]; onReload: () => void }) {
  const { t } = useLocale();
  const [msgApi, ctx] = message.useMessage();
  const [editingDoc, setEditingDoc] = useState<ShipmentDocument | null>(null);
  const [form] = Form.useForm();

  const handleUpsert = async (vals: Record<string, unknown>) => {
    try {
      await upsertDocument(shipmentId, vals.type as ShipmentDocument['type'], vals.status as ShipmentDocument['status'], { sourceReference: vals.sourceReference as string });
      msgApi.success(t('savedSuccess')); setEditingDoc(null); onReload();
    } catch (e) { msgApi.error((e as Error).message); }
  };

  const requiredMissing = documents.filter((d) => d.status === 'MISSING');
  const completeness = documents.length ? Math.round((documents.filter((d) => d.status === 'RECEIVED' || d.status === 'VERIFIED').length / DOCUMENT_TYPES.filter((d) => d.required).length) * 100) : 0;

  return (
    <div>
      {ctx}
      <Row gutter={12} style={{ marginBottom: 12 }}>
        <Col><Statistic title="اكتمال المستندات" value={completeness} suffix="%" valueStyle={{ color: completeness === 100 ? tokens.color.success : completeness > 50 ? tokens.color.warning : tokens.color.error }} /></Col>
        <Col><Statistic title="مفقود" value={requiredMissing.length} valueStyle={{ color: tokens.color.error }} /></Col>
      </Row>
      {requiredMissing.length > 0 && <Alert type="warning" showIcon message="مستندات مفقودة" description={`المستندات المفقودة تُحال داخلياً لإدارة الاستيراد — لا تُعاد للشركة. الأنواع المفقودة: ${requiredMissing.map((d) => d.type).join(', ')}`} style={{ marginBottom: 12, borderRadius: 12 }} />}
      <Table dataSource={documents as unknown as Record<string, unknown>[]} rowKey="id" pagination={false} size="small" columns={[
        { title: t('documentType'), dataIndex: 'type', key: 'type', render: (v: string) => DOCUMENT_TYPES.find((d) => d.value === v)?.labelAr || v },
        { title: t('documentStatus'), dataIndex: 'status', key: 'status', render: (v: string, r: Record<string, unknown>) => <Space><DocStatusTag status={v} />{DOCUMENT_TYPES.find((d) => d.value === r.type)?.required && v === 'MISSING' ? <Tag color="error">مطلوب</Tag> : null}</Space> },
        { title: 'المصدر', dataIndex: 'sourceReference', key: 'sourceReference', ellipsis: true },
        { title: t('actions'), key: 'a', render: (_: unknown, r: Record<string, unknown>) => (
          <Space size={4}>
            <Button size="small" type={r.status === 'VERIFIED' ? 'default' : 'primary'} onClick={async () => { try { await verifyDocument(r.id as string, true, 'CONTROL_DUTY_OFFICER'); msgApi.success('تم التحقق'); onReload(); } catch (e) { msgApi.error((e as Error).message); } }}>{t('verified')}</Button>
            <Button size="small" onClick={() => { setEditingDoc(r as unknown as ShipmentDocument); form.setFieldsValue({ type: r.type, status: r.status, sourceReference: r.sourceReference }); }}>{t('edit')}</Button>
          </Space>
        ) },
      ]} />
      <Divider />
      <Text strong>تحديث مستند / إضافة نوع جديد</Text>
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

// ── Handovers tab ──────────────────────
function HandoversTab({ shipmentId, handovers, onReload }: { shipmentId: string; handovers: HandoverRecord[]; onReload: () => void }) {
  const { t } = useLocale();
  const [msgApi, ctx] = message.useMessage();
  const [open, setOpen] = useState(false);
  const [form] = Form.useForm();

  const handle = async (vals: Record<string, unknown>) => {
    try {
      await createHandover(shipmentId, { fromDept: vals.fromDept as string, toDept: vals.toDept as string, physicalFileRef: vals.physicalFileRef as string, notes: vals.notes as string, handoverAt: vals.handoverAt ? (vals.handoverAt as dayjs.Dayjs).toISOString() : undefined });
      msgApi.success(t('savedSuccess')); setOpen(false); form.resetFields(); onReload();
    } catch (e) { msgApi.error((e as Error).message); }
  };

  return (
    <div>
      {ctx}
      <Alert type="info" showIcon message={t('importDeptNote')} style={{ marginBottom: 12, borderRadius: 12 }} />
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
        <Text type="secondary">{handovers.length} عملية تسليم</Text>
        <Button type="primary" size="small" icon={<SwapRightOutlined />} onClick={() => setOpen(true)}>{t('addHandover')}</Button>
      </div>
      <Timeline items={handovers.map((h) => ({
        color: tokens.color.primary,
        children: (
          <div>
            <Text strong>{h.fromDept} → {h.toDept}</Text>
            <div style={{ fontSize: 12, color: tokens.color.textMuted }}>{fmtDate(h.handoverAt, 'ar')} • {h.physicalFileRef || '—'}</div>
            {h.notes && <Paragraph style={{ margin: '4px 0 0', fontSize: 12 }}>{h.notes}</Paragraph>}
          </div>
        ),
      }))} />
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

// ── Receipts tab ───────────────────────
function ReceiptsTab({ shipmentId, receipts, documents, onReload }: { shipmentId: string; receipts: DocumentReceipt[]; documents: ShipmentDocument[]; onReload: () => void }) {
  const { t } = useLocale();
  const [msgApi, ctx] = message.useMessage();
  const [open, setOpen] = useState(false);
  const [form] = Form.useForm();

  const handle = async (vals: Record<string, unknown>) => {
    try {
      await createReceipt(shipmentId, { physicalRefNumber: vals.physicalRefNumber as string, fromDept: vals.fromDept as string, toDept: vals.toDept as string, documentIds: vals.documentIds as string[], completenessChecked: vals.completenessChecked as boolean, missingNotes: vals.missingNotes as string, receivedAt: vals.receivedAt ? (vals.receivedAt as dayjs.Dayjs).toISOString() : undefined });
      msgApi.success(t('savedSuccess')); setOpen(false); form.resetFields(); onReload();
    } catch (e) { msgApi.error((e as Error).message); }
  };

  return (
    <div>
      {ctx}
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
        <Text type="secondary">{receipts.length} إيصال استلام</Text>
        <Button type="primary" size="small" icon={<PlusOutlined />} onClick={() => setOpen(true)}>{t('addReceipt')}</Button>
      </div>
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

// ── Main Detail ────────────────────────
export function ShipmentDetailClient({ id }: { id: string }) {
  const { t, locale } = useLocale();
  const [msgApi, ctx] = message.useMessage();
  const [loading, setLoading] = useState(true);
  const [bundle, setBundle] = useState<Awaited<ReturnType<typeof getShipmentBundle>> | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [transitioning, setTransitioning] = useState(false);

  const load = async () => {
    try {
      const b = await getShipmentBundle(id);
      setBundle(b);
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
            { key: 'invoices', label: <><FileTextOutlined /> {t('invoices')} ({bundle.invoices.length})</>, children: <InvoicesTab shipmentId={id} invoices={bundle.invoices as ShipmentInvoice[]} onReload={load} /> },
            { key: 'products', label: <><ShopOutlined /> {t('products')} ({bundle.products.length})</>, children: <ProductsTab shipmentId={id} products={bundle.products as Product[]} onReload={load} /> },
            { key: 'batches', label: <><InboxOutlined /> {t('batches')} ({bundle.batches.length})</>, children: <BatchesTab shipmentId={id} batches={bundle.batches as Batch[]} products={bundle.products as Product[]} onReload={load} /> },
            { key: 'documents', label: <><FileTextOutlined /> {t('documents')} ({bundle.documents.length})</>, children: <DocumentsTab shipmentId={id} documents={bundle.documents as ShipmentDocument[]} onReload={load} /> },
            { key: 'handovers', label: <><SwapRightOutlined /> {t('handovers')} ({bundle.handovers.length})</>, children: <HandoversTab shipmentId={id} handovers={bundle.handovers as HandoverRecord[]} onReload={load} /> },
            { key: 'receipts', label: <><SafetyCertificateOutlined /> {t('receipts')} ({bundle.receipts.length})</>, children: <ReceiptsTab shipmentId={id} receipts={bundle.receipts as DocumentReceipt[]} documents={bundle.documents as ShipmentDocument[]} onReload={load} /> },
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
