'use client';
import { useEffect, useState, Suspense } from 'react';
import { Card, Table, Input, Typography, Button, Space, Alert, Spin, Tag, Modal, message } from 'antd';
import { SearchOutlined, PlusOutlined, InboxOutlined, ReloadOutlined, EyeOutlined } from '@ant-design/icons';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useLocale } from '@/i18n/useLocale';
import { getAllShipmentsWithCounts, createShipment } from '@/lib/services/shipmentService';
import { StateTag } from '@/ui/components/StateTag';
import { ShipmentStatusSelect } from '@/ui/components/StatusSelect';
import { ShipmentForm } from '@/ui/components/ShipmentForm';
import { tokens } from '@/ui/theme/tokens';
import { fmtDate } from '@/lib/utils/formatters';
import { openDB } from '@/lib/db/indexedDb';
import { seedIfEmpty } from '@/lib/db/seed';

const { Title, Text } = Typography;

function ShipmentsContent() {
  const { t, locale } = useLocale();
  const searchParams = useSearchParams();
  const [msgApi, ctx] = message.useMessage();
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [q, setQ] = useState(searchParams.get('search') || '');
  const [statusFilter, setStatusFilter] = useState<string | undefined>(undefined);
  const [createOpen, setCreateOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      await openDB();
      await seedIfEmpty();
      const all = await getAllShipmentsWithCounts();
      setRows(all as unknown as Record<string, unknown>[]);
    } catch (e) {
      msgApi.error((e as Error).message);
    } finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);
  useEffect(() => { const s = searchParams.get('search'); if (s) setQ(s); }, [searchParams]);

  const filtered = rows.filter((r) => {
    if (statusFilter && r.status !== statusFilter) return false;
    if (!q) return true;
    const hay = `${r.shipmentNumber} ${r.portNameAr} ${r.importerName} ${r.status} ${r.originCountry}`.toLowerCase();
    return hay.includes(q.toLowerCase());
  });

  const handleCreate = async (vals: Record<string, string>) => {
    setSubmitting(true);
    try {
      await createShipment(vals as never);
      msgApi.success(t('savedSuccess'));
      setCreateOpen(false);
      await load();
    } catch (e) {
      msgApi.error((e as Error).message);
    } finally { setSubmitting(false); }
  };

  if (loading) return <div style={{ padding: 40, textAlign: 'center' }}><Spin /><div style={{ marginTop: 8, color: tokens.color.textMuted }}>تحميل الشحنات...</div></div>;

  return (
    <div>
      {ctx}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
        <div>
          <Title level={4} style={{ margin: 0, color: tokens.color.primary }}><InboxOutlined style={{ marginInlineEnd: 8 }} />{t('shipmentsTitle')}</Title>
          <Text type="secondary">{filtered.length} من {rows.length} شحنة • {t('batchTrace')} • بيانات محلية فقط</Text>
        </div>
        <Space>
          <Button icon={<ReloadOutlined />} onClick={load}>تحديث</Button>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreateOpen(true)}>{t('createShipment')}</Button>
        </Space>
      </div>

      <Card style={{ borderRadius: tokens.radius.lg, marginBottom: 16 }}>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <Input
            prefix={<SearchOutlined />}
            placeholder={t('searchPlaceholder')}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            allowClear
            style={{ flex: 1, minWidth: 220, borderRadius: 999 }}
          />
          <ShipmentStatusSelect
            value={statusFilter}
            onChange={(v) => setStatusFilter(v)}
            allowClear
            placeholder={t('filterByStatus')}
            style={{ minWidth: 180 }}
          />
        </div>
      </Card>

      <Card style={{ borderRadius: tokens.radius.lg, overflow: 'hidden' }} styles={{ body: { padding: 0 } }}>
        <Table
          dataSource={filtered}
          rowKey="id"
          scroll={{ x: 900 }}
          pagination={{ pageSize: 10, showSizeChanger: true }}
          columns={[
            { title: t('shipmentNumber'), dataIndex: 'shipmentNumber', key: 'shipmentNumber', sorter: (a: Record<string, unknown>, b: Record<string, unknown>) => String(a.shipmentNumber).localeCompare(String(b.shipmentNumber)), render: (v: string) => <Text strong style={{ color: tokens.color.primary }}>{v}</Text>, fixed: 'left', width: 160 },
            { title: t('port'), dataIndex: 'portNameAr', key: 'portNameAr', width: 130 },
            { title: t('importer'), dataIndex: 'importerName', key: 'importerName', ellipsis: true },
            { title: t('status'), dataIndex: 'status', key: 'status', width: 150, render: (v: string) => <StateTag status={v} /> },
            { title: t('products'), key: '_products', width: 90, render: (_: unknown, r: Record<string, unknown>) => <Tag>{(r._counts as Record<string, number>)?.products ?? 0}</Tag> },
            { title: t('batches'), key: '_batches', width: 90, render: (_: unknown, r: Record<string, unknown>) => <Tag color={(r._counts as Record<string, number>)?.batches ? 'processing' : 'default'}>{(r._counts as Record<string, number>)?.batches ?? 0}</Tag> },
            { title: t('documents'), key: '_docs', width: 100, render: (_: unknown, r: Record<string, unknown>) => {
              const c = r._counts as Record<string, number>;
              return <Space size={4}><Tag>{c?.documents ?? 0}</Tag>{c?.missingDocs ? <Tag color="warning">{c.missingDocs} مفقود</Tag> : null}</Space>;
            }},
            { title: t('createdAt'), dataIndex: 'createdAt', key: 'createdAt', width: 140, render: (v: string) => <Text style={{ fontSize: 12 }}>{fmtDate(v, locale)}</Text> },
            { title: t('actions'), key: 'action', width: 110, render: (_: unknown, r: Record<string, unknown>) => <Link href={`/shipments/${r.id}`}><Button type="link" size="small" icon={<EyeOutlined />}>{t('view')}</Button></Link> },
          ]}
        />
      </Card>

      <Alert type="info" showIcon message={t('packingListNote')} description={t('importDeptNote')} style={{ marginTop: 16, borderRadius: 12 }} />

      <Modal open={createOpen} onCancel={() => setCreateOpen(false)} footer={null} title={t('createShipment')} width={560} destroyOnClose>
        <ShipmentForm onSubmit={handleCreate} onCancel={() => setCreateOpen(false)} submitting={submitting} />
      </Modal>
    </div>
  );
}

export default function ShipmentsPage() {
  return (
    <Suspense fallback={<div style={{ padding: 40, textAlign: 'center' }}><Spin /></div>}>
      <ShipmentsContent />
    </Suspense>
  );
}
