'use client';
import { useEffect, useState } from 'react';
import { Card, Table, Tag, Typography, Alert, Row, Col, Statistic, Button } from 'antd';
import { SafetyCertificateOutlined } from '@ant-design/icons';
import Link from 'next/link';
import { repos } from '@/lib/db/repositories';
import { tokens } from '@/ui/theme/tokens';
import { fmtDate } from '@/lib/utils/formatters';
import { checkAndExpireMemos } from '@/lib/services/clearanceService';
const { Title, Text } = Typography;

export default function ClearancePage() {
  const [memos, setMemos] = useState<Record<string, unknown>[]>([]);
  const load = async () => { await checkAndExpireMemos(); setMemos(await repos.clearanceMemos.getAll() as unknown as Record<string, unknown>[]); };
  useEffect(() => { load(); }, []);
  const expired = memos.filter((m) => m.status === 'EXPIRED').length;
  return (
    <div>
      <Title level={4} style={{ color: tokens.color.primary }}><SafetyCertificateOutlined /> الإفراج — كل المذكرات</Title>
      <Alert type="info" showIcon message="مؤقت=مستودع فقط (شهر) بلا تداول — نهائي=جمارك/تداول بكمية دقيقة لكل تشغيلة + لا رفض مختبري/حجر نشط — مذكرات متعددة للشحنة متاحة — غرامة ضمنية لا تُحسب" style={{ marginBottom: 12, borderRadius: 12 }} />
      <Row gutter={12} style={{ marginBottom: 12 }}><Col><Statistic title="كل المذكرات" value={memos.length} /></Col><Col><Statistic title="منتهية" value={expired} valueStyle={{ color: tokens.color.error }} /></Col><Col><Statistic title="صادرة" value={memos.filter((m) => m.status === 'ISSUED').length} valueStyle={{ color: tokens.color.success }} /></Col><Col><Button onClick={load}>تحديث المنتهي</Button></Col></Row>
      <Card style={{ borderRadius: tokens.radius.lg }}>
        <Table dataSource={memos} rowKey="id" pagination={false} size="small" columns={[
          { title: 'رقم المذكرة', dataIndex: 'memoNumber', key: 'memoNumber', render: (v: string) => <Text strong style={{ color: tokens.color.primary }}>{v}</Text> },
          { title: 'الشحنة', dataIndex: 'shipmentId', key: 'shipmentId', render: (v: string) => <Link href={`/shipments/${v}`}>{v.slice(0, 6)}</Link> },
          { title: 'النوع', dataIndex: 'memoType', key: 'memoType', render: (v: string) => <Tag color={v === 'TEMPORARY' ? 'warning' : 'success'}>{v === 'TEMPORARY' ? 'مؤقت' : 'نهائي'}</Tag> },
          { title: 'الحالة', dataIndex: 'status', key: 'status', render: (v: string) => <Tag color={v === 'EXPIRED' ? 'error' : v === 'ISSUED' ? 'success' : 'processing'}>{v}</Tag> },
          { title: 'الإصدار', dataIndex: 'issueDate', key: 'issueDate', render: (v: string) => fmtDate(v, 'ar') },
          { title: 'الانتهاء', dataIndex: 'expiryDate', key: 'expiryDate', render: (v: string) => fmtDate(v, 'ar') },
        ]} />
      </Card>
    </div>
  );
}
