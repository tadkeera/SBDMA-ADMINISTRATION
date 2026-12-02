'use client';
import { useEffect, useState } from 'react';
import { Row, Col, Card, Table, Alert, Button, Typography, Space, Spin, Tag } from 'antd';
import {
  InboxOutlined, SafetyCertificateOutlined, ExperimentOutlined, LockOutlined, WarningOutlined, CheckCircleOutlined,
} from '@ant-design/icons';
import Link from 'next/link';
import { useLocale } from '@/i18n/useLocale';
import { LocalOnlyBanner, StorageWarning } from '@/ui/components/StorageWarning';
import { tokens } from '@/ui/theme/tokens';
import { openDB, getStorageEstimate } from '@/lib/db/indexedDb';
import { seedIfEmpty } from '@/lib/db/seed';
import { repos } from '@/lib/db/repositories';
import { checkAndExpireMemos } from '@/lib/services/clearanceService';
import { StateTag } from '@/ui/components/StateTag';

const { Title, Text } = Typography;

export default function DashboardPage() {
  const { t } = useLocale();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [stats, setStats] = useState({ shipments: 0, batches: 0, quarantined: 0, tempCleared: 0, missingDocs: 0, expiring: 0 });
  const [shipments, setShipments] = useState<unknown[]>([]);
  const [storageRatio, setStorageRatio] = useState<number | undefined>(undefined);
  const [dbReady, setDbReady] = useState(false);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        await openDB();
        await seedIfEmpty();
        await checkAndExpireMemos().catch(()=>{});
        const [allShipments, allBatches, allDocs, allMemos, quota] = await Promise.all([
          repos.shipments.getAll(),
          repos.batches.getAll(),
          repos.documents.getAll(),
          repos.clearanceMemos.getAll(),
          getStorageEstimate(),
        ]);
        if (!mounted) return;
        setDbReady(true);
        setShipments(allShipments.slice(0, 5));
        setStats({
          shipments: allShipments.length,
          batches: allBatches.length,
          quarantined: allBatches.filter((b: unknown) => (b as { status: string }).status === 'QUARANTINED').length,
          tempCleared: allShipments.filter((s: unknown) => (s as { status: string }).status === 'TEMP_CLEARED').length,
          missingDocs: (allDocs as unknown as { status: string }[]).filter((d) => d.status === 'MISSING').length,
          expiring: (allMemos as unknown as { status: string; expiryDate: string }[]).filter((m) => m.status === 'ISSUED' && m.expiryDate && (new Date(m.expiryDate).getTime() - Date.now()) < 7*24*3600*1000).length,
        });
        if (quota.usageRatio) setStorageRatio(quota.usageRatio);
      } catch (e) {
        if (!mounted) return;
        setError((e as Error).message || t('errorDbUnavailable'));
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => { mounted = false; };
  }, [t]);

  if (loading) {
    return <div style={{ padding: 60, textAlign: 'center' }}><Spin size="large" /><div style={{ marginTop: 12, color: tokens.color.textMuted }}>تحميل البيانات المحلية...</div></div>;
  }
  if (error) {
    return <Alert type="error" showIcon message={t('errorDbUnavailable')} description={error} action={<Button onClick={() => location.reload()}>{t('retry')}</Button>} />;
  }

  const statCards = [
    { title: t('statActiveShipments'), value: stats.shipments, icon: <InboxOutlined />, color: tokens.color.primary },
    { title: t('statPendingInspections'), value: Math.max(0, stats.shipments - 1), icon: <SafetyCertificateOutlined />, color: '#1677ff' },
    { title: t('statPendingLab'), value: Math.max(0, stats.batches - 1), icon: <ExperimentOutlined />, color: '#722ed1' },
    { title: t('statQuarantined'), value: stats.quarantined, icon: <LockOutlined />, color: tokens.color.quarantine },
  ];

  return (
    <div>
      <LocalOnlyBanner />
      <StorageWarning usageRatio={storageRatio} />

      <div style={{ marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <Title level={4} style={{ margin: 0, color: tokens.color.primary }}>{t('dashboardTitle')}</Title>
          <Text type="secondary">{t('dashboardSubtitle')}</Text>
        </div>
        <Space>
          <Tag color="processing" icon={<CheckCircleOutlined />}>{dbReady ? 'IndexedDB جاهز' : '—'}</Tag>
          <Tag color="default">v0.5.0 • Stage 5</Tag>
        </Space>
      </div>

      <Row gutter={[16, 16]} style={{ marginBottom: 20 }}>
        {statCards.map((s) => (
          <Col key={s.title} xs={12} lg={6}>
            <div className="stat-card">
              <div>
                <div style={{ fontSize: 12, opacity: 0.85, marginBottom: 4 }}>{s.title}</div>
                <div style={{ fontSize: 28, fontWeight: 800, lineHeight: 1 }}>{s.value}</div>
              </div>
              <div style={{ width: 42, height: 42, borderRadius: 12, background: 'rgba(255,255,255,0.18)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20 }}>
                {s.icon}
              </div>
            </div>
          </Col>
        ))}
      </Row>

      <Card
        title={<span style={{ color: tokens.color.primary, fontWeight: 700 }}><InboxOutlined style={{ marginInlineEnd: 8 }} />الشحنات — نظرة سريعة</span>}
        extra={<Link href="/shipments"><Button type="link">عرض الكل</Button></Link>}
        style={{ borderRadius: tokens.radius.lg, boxShadow: tokens.shadow.card }}
      >
        <Table
          dataSource={shipments as Record<string, unknown>[]}
          rowKey="id"
          pagination={false}
          columns={[
            { title: 'رقم الشحنة', dataIndex: 'shipmentNumber', key: 'shipmentNumber', render: (v: string, r: Record<string, unknown>) => <Link href={`/shipments/${r.id}`}><Text strong style={{ color: tokens.color.primary }}>{v}</Text></Link> },
            { title: 'المنفذ', dataIndex: 'portNameAr', key: 'portNameAr' },
            { title: 'المستورد', dataIndex: 'importerName', key: 'importerName', ellipsis: true },
            { title: 'الحالة', dataIndex: 'status', key: 'status', render: (v: string) => <StateTag status={v} size="small" /> },
          ]}
          locale={{ emptyText: t('shipmentsEmpty') }}
          scroll={{ x: 500 }}
        />
        {stats.missingDocs > 0 && <Alert type="warning" showIcon message={`${stats.missingDocs} مستند مفقود — يُحال داخلياً لإدارة الاستيراد`} style={{ marginTop: 12, borderRadius: 12 }} />}
      </Card>

      <Row gutter={[16, 16]} style={{ marginTop: 16 }}>
        <Col xs={24} md={12}>
          <Card style={{ borderRadius: tokens.radius.lg }} title={<><WarningOutlined style={{ color: tokens.color.warning }} /> تنبيهات الصلاحية</>}>
            {stats.expiring > 0 ? <><Tag color="error">{stats.expiring} مذكرة تقترب من الانتهاء (≤7 أيام)</Tag><div style={{marginTop:8}}><Link href="/clearance"><Button size="small">عرض الإفراج</Button></Link></div></> : <Text type="secondary">لا مذكرات منتهية قريباً — الصلاحية شهر من الإصدار.</Text>}
          </Card>
        </Col>
        <Col xs={24} md={12}>
          <Card style={{ borderRadius: tokens.radius.lg }} title={<><SafetyCertificateOutlined style={{ color: tokens.color.success }} /> حالة النظام</>}>
            <Space direction="vertical" size={6}>
              <Text>المرحلة الحالية: <Tag color="processing">Stage 5 — الحجر والإفراج والإغلاق</Tag></Text>
              <Text type="secondary" style={{ fontSize: 12 }}>البيانات محلية فقط — لا تُرسل لخادم خارجي</Text>
              <Link href="/settings"><Button size="small" type="primary" ghost>الذهاب للنسخ الاحتياطي</Button></Link>
            </Space>
          </Card>
        </Col>
      </Row>
    </div>
  );
}
