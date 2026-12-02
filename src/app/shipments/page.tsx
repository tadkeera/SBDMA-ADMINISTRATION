'use client';
import { useEffect, useState } from 'react';
import { Card, Table, Input, Tag, Typography, Button, Space, Alert, Spin } from 'antd';
import { SearchOutlined, PlusOutlined, InboxOutlined, ReloadOutlined } from '@ant-design/icons';
import { useLocale } from '@/i18n/useLocale';
import { repos } from '@/lib/db/repositories';
import { EmptyState } from '@/ui/components/EmptyState';
import { StateTag } from '@/ui/components/StateTag';
import { tokens } from '@/ui/theme/tokens';
import { fmtDate } from '@/lib/utils/formatters';

const { Title, Text } = Typography;

export default function ShipmentsPage() {
  const { t, locale } = useLocale();
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [q, setQ] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const all = await repos.shipments.getAll();
      setRows(all as unknown as Record<string, unknown>[]);
    } finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  const filtered = rows.filter((r) => {
    if (!q) return true;
    const hay = `${r.shipmentNumber} ${r.portNameAr} ${r.importerName} ${r.status}`.toLowerCase();
    return hay.includes(q.toLowerCase());
  });

  if (loading) return <div style={{ padding: 40, textAlign: 'center' }}><Spin /><div style={{ marginTop: 8, color: tokens.color.textMuted }}>تحميل الشحنات...</div></div>;

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
        <div>
          <Title level={4} style={{ margin: 0, color: tokens.color.primary }}><InboxOutlined style={{ marginInlineEnd: 8 }} />{t('shipmentsTitle')}</Title>
          <Text type="secondary">{filtered.length} شحنة • بيانات تجريبية محلية فقط</Text>
        </div>
        <Space>
          <Button icon={<ReloadOutlined />} onClick={load}>تحديث</Button>
          <Button type="primary" icon={<PlusOutlined />} disabled title={t('comingSoon')}>شحنة جديدة</Button>
        </Space>
      </div>

      <Card style={{ borderRadius: tokens.radius.lg, marginBottom: 16 }}>
        <Input
          prefix={<SearchOutlined />}
          placeholder={t('searchPlaceholder')}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          allowClear
          size="large"
          style={{ borderRadius: 999 }}
        />
      </Card>

      {filtered.length === 0 ? (
        <EmptyState description={t('shipmentsEmpty')} />
      ) : (
        <Card style={{ borderRadius: tokens.radius.lg, overflow: 'hidden' }} bodyStyle={{ padding: 0 }}>
          <Table
            dataSource={filtered}
            rowKey="id"
            scroll={{ x: 700 }}
            pagination={{ pageSize: 10, showSizeChanger: true }}
            columns={[
              { title: 'رقم الشحنة', dataIndex: 'shipmentNumber', key: 'shipmentNumber', sorter: (a: Record<string, unknown>, b: Record<string, unknown>) => String(a.shipmentNumber).localeCompare(String(b.shipmentNumber)), render: (v: string) => <Text strong style={{ color: tokens.color.primary }}>{v}</Text> },
              { title: 'المنفذ', dataIndex: 'portNameAr', key: 'portNameAr' },
              { title: 'المستورد', dataIndex: 'importerName', key: 'importerName', ellipsis: true },
              { title: 'الحالة', dataIndex: 'status', key: 'status', render: (v: string) => <StateTag status={v} /> },
              { title: 'تاريخ الإنشاء', dataIndex: 'createdAt', key: 'createdAt', render: (v: string) => <Text style={{ fontSize: 12 }}>{fmtDate(v, locale)}</Text> },
              { title: 'إجراء', key: 'action', render: () => <Button type="link" size="small" disabled>عرض</Button> },
            ]}
          />
        </Card>
      )}
      <Alert type="info" showIcon message={t('comingSoon')} description="إدارة الشحنات الكاملة (فواتير/منتجات/تشغيلات/مستندات) ستُبنى في المرحلة 3." style={{ marginTop: 16, borderRadius: 12 }} />
    </div>
  );
}
