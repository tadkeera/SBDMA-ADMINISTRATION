'use client';
import { useEffect, useState } from 'react';
import { Card, Table, Alert, Tag, Typography, Statistic, Row, Col, Button, Space, Select } from 'antd';
import { ExperimentOutlined, ReloadOutlined } from '@ant-design/icons';
import Link from 'next/link';
import { useLocale } from '@/i18n/useLocale';
import { tokens } from '@/ui/theme/tokens';
import { fmtDate } from '@/lib/utils/formatters';
import { repos } from '@/lib/db/repositories';
import { openDB } from '@/lib/db/indexedDb';
import type { LabReport, Shipment } from '@/lib/db/types';

const { Title, Text } = Typography;

export default function LabPage() {
  const { t } = useLocale();
  const [reports, setReports] = useState<LabReport[]>([]);
  const [shipmentsMap, setShipmentsMap] = useState<Record<string, string>>({});
  const [filter, setFilter] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    await openDB();
    const [allReports, allShipments] = await Promise.all([repos.labReports.getAll() as Promise<LabReport[]>, repos.shipments.getAll() as Promise<Shipment[]>]);
    setReports(allReports);
    setShipmentsMap(Object.fromEntries(allShipments.map((s) => [s.id, s.shipmentNumber])));
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const filtered = reports.filter((r) => !filter || r.overallResult === filter);
  const stats = { total: reports.length, accepted: reports.filter((r) => r.overallResult === 'ACCEPTED').length, rejected: reports.filter((r) => r.overallResult === 'REJECTED').length, pending: reports.filter((r) => r.overallResult === 'PENDING').length };

  if (loading) return <Card loading style={{ borderRadius: 16 }} />;

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
        <div><Title level={4} style={{ margin: 0, color: tokens.color.primary }}><ExperimentOutlined /> {t('labReports')}</Title><Text type="secondary">جميع تقارير المختبر — الإصدارات محفوظة وغير قابلة للكتابة</Text></div>
        <Space><Select placeholder="فلترة بالنتيجة" allowClear style={{ minWidth: 160 }} value={filter} onChange={setFilter} options={[{ value: 'ACCEPTED', label: t('accepted') }, { value: 'REJECTED', label: t('rejected') }, { value: 'CONDITIONAL', label: t('conditional') }, { value: 'PENDING', label: t('pending') }]} /><Button icon={<ReloadOutlined />} onClick={load}>تحديث</Button></Space>
      </div>
      <Alert type="info" showIcon message={t('labOnlyNote')} description={t('immutableNote')} style={{ marginBottom: 16, borderRadius: 12 }} />
      <Row gutter={12} style={{ marginBottom: 16 }}>
        <Col><Card size="small" style={{ borderRadius: 12 }}><Statistic title="إجمالي" value={stats.total} /></Card></Col>
        <Col><Card size="small" style={{ borderRadius: 12 }}><Statistic title={t('accepted')} value={stats.accepted} valueStyle={{ color: tokens.color.success }} /></Card></Col>
        <Col><Card size="small" style={{ borderRadius: 12 }}><Statistic title={t('rejected')} value={stats.rejected} valueStyle={{ color: tokens.color.error }} /></Card></Col>
        <Col><Card size="small" style={{ borderRadius: 12 }}><Statistic title={t('pending')} value={stats.pending} /></Card></Col>
      </Row>
      <Card style={{ borderRadius: tokens.radius.lg }} styles={{ body: { padding: 0 } }}>
        <Table dataSource={filtered as unknown as Record<string, unknown>[]} rowKey="id" pagination={{ pageSize: 10 }} columns={[
          { title: t('reportNumber'), dataIndex: 'reportNumber', key: 'reportNumber', render: (v: string) => <Text strong style={{ color: tokens.color.primary }}>{v}</Text> },
          { title: t('shipmentNumber'), dataIndex: 'shipmentId', key: 'shipmentId', render: (v: string) => <Link href={`/shipments/${v}`}><Tag>{shipmentsMap[v] || v}</Tag></Link> },
          { title: t('overallResult'), dataIndex: 'overallResult', key: 'overallResult', render: (v: string) => <Tag color={v === 'ACCEPTED' ? 'success' : v === 'REJECTED' ? 'error' : 'warning'}>{v}</Tag> },
          { title: 'الإصدار', dataIndex: 'currentVersion', key: 'currentVersion', render: (v: number) => <Tag>V{v}</Tag> },
          { title: 'التاريخ', dataIndex: 'issuedAt', key: 'issuedAt', render: (v: string) => fmtDate(v, 'ar') },
        ]} locale={{ emptyText: 'لا توجد تقارير — أنشئ تقريراً من تفاصيل الشحنة' }} />
      </Card>
    </div>
  );
}
