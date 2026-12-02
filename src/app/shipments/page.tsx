'use client';
import { useEffect, useState, Suspense } from 'react';
import { Card, Table, Input, Typography, Button, Space, Alert, Spin, Tag, Modal, message } from 'antd';
import { SearchOutlined, PlusOutlined, InboxOutlined, ReloadOutlined, EyeOutlined, UploadOutlined, FileTextOutlined } from '@ant-design/icons';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useLocale } from '@/i18n/useLocale';
import { getAllShipmentsWithCounts, createShipment } from '@/lib/services/shipmentService';
import { StateTag } from '@/ui/components/StateTag';
import { ShipmentStatusSelect } from '@/ui/components/StatusSelect';
import { ShipmentForm } from '@/ui/components/ShipmentForm';
import { UploadShipmentFile } from '@/ui/components/FileUpload/UploadShipmentFile';
import { FileList } from '@/ui/components/FileUpload/FileList';
import { StorageUsageCard } from '@/ui/components/FileUpload/StorageUsageCard';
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
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadShipmentId, setUploadShipmentId] = useState<string | undefined>(undefined);
  const [showFiles, setShowFiles] = useState(false);
  const [filesRefresh, setFilesRefresh] = useState(0);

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
          <Button icon={<FileTextOutlined />} onClick={()=> setShowFiles(v=>!v)}>{showFiles ? 'إخفاء الملفات' : 'الملفات المرفوعة'}</Button>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreateOpen(true)}>{t('createShipment')}</Button>
          <Button type="primary" icon={<UploadOutlined />} style={{ background:'#0f2a6f', borderColor:'#0f2a6f' }} onClick={()=>{ setUploadShipmentId(undefined); setUploadOpen(true); }}>رفع ملف الشحنة / Upload Shipment File</Button>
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

      {showFiles && (
        <Card title={<><FileTextOutlined style={{ marginInlineEnd:8 }} />الملفات المرفوعة — جميع الشحنات</>} style={{ borderRadius: tokens.radius.lg, marginBottom: 16 }}>
          <FileList refreshKey={filesRefresh} onRefresh={()=> setFilesRefresh(x=>x+1)} />
          <div style={{ marginTop:16 }}><StorageUsageCard /></div>
        </Card>
      )}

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

      <Modal open={uploadOpen} onCancel={()=> setUploadOpen(false)} footer={null} title={<><UploadOutlined style={{ marginInlineEnd:8 }}/>رفع ملف الشحنة</>} width={640} destroyOnClose>
        <Alert type="info" showIcon message="ارتباط الملف بالشحنة" description={uploadShipmentId ? `سيُرتبط الملف بالشحنة المختارة — يمكنك أيضاً رفعه بدون شحنة كسجل استلام مبدئي.` : `يمكنك ربط الملف بشحنة موجودة أو تركه كسجل مبدئي — سيتم توليد اسم العرض بعد المراجعة.`} style={{ marginBottom:12, borderRadius:10 }} />
        {/* Shipment selector */}
        <div style={{ marginBottom:12 }}>
          <Text strong style={{ fontSize:12 }}>اختر شحنة للربط (اختياري):</Text>
          <select
            value={uploadShipmentId || ''}
            onChange={e=> setUploadShipmentId(e.target.value || undefined)}
            style={{ width:'100%', marginTop:6, padding:'8px', borderRadius:8, border:'1px solid #d9d9d9' }}
          >
            <option value="">— بدون ربط / سجل مبدئي —</option>
            {rows.map(r=> <option key={r.id as string} value={r.id as string}>{r.shipmentNumber as string} — {r.portNameAr as string || ''} — {r.importerName as string || ''}</option>)}
          </select>
        </div>
        <UploadShipmentFile shipmentId={uploadShipmentId} onUploaded={()=> { setFilesRefresh(x=>x+1); setShowFiles(true); }} />
        <div style={{ marginTop:12, textAlign:'center' }}>
          <Button onClick={()=> setUploadOpen(false)}>إغلاق</Button>
        </div>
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
