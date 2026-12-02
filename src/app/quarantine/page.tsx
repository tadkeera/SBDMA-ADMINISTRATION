'use client';
import { useEffect, useState } from 'react';
import { Card, Table, Tag, Typography, Alert, Space, Statistic, Row, Col, Button } from 'antd';
import { LockOutlined } from '@ant-design/icons';
import Link from 'next/link';
import { repos } from '@/lib/db/repositories';
import { tokens } from '@/ui/theme/tokens';
import { fmtDate } from '@/lib/utils/formatters';
const { Title, Text } = Typography;

export default function QuarantinePage() {
  const [qcases, setQcases] = useState<Record<string, unknown>[]>([]);
  const [visits, setVisits] = useState<Record<string, unknown>[]>([]);
  useEffect(() => { (async () => { setQcases(await repos.quarantineCases.getAll() as unknown as Record<string, unknown>[]); setVisits(await repos.quarantineVisits.getAll() as unknown as Record<string, unknown>[]); })(); }, []);
  const active = qcases.filter((c) => c.status === 'ACTIVE').length;
  return (
    <div>
      <Title level={4} style={{ color: tokens.color.primary }}><LockOutlined /> الحجر — كل الحالات</Title>
      <Alert type="warning" showIcon message="مساران: اشتراط الاستيراد (كمية=كامل التشغيلة) + تفتيش الرقابة — لا ختم تسلسلي، لا توقيع إلزامي للمستودع، رفع الحجر باعتمادين + مذكرة" style={{ marginBottom: 12, borderRadius: 12 }} />
      <Row gutter={12} style={{ marginBottom: 12 }}><Col><Statistic title="كل الحالات" value={qcases.length} /></Col><Col><Statistic title="نشط" value={active} valueStyle={{ color: tokens.color.error }} /></Col><Col><Statistic title="زيارات" value={visits.length} /></Col></Row>
      <Card style={{ borderRadius: tokens.radius.lg }}>
        <Table dataSource={qcases} rowKey="id" pagination={false} size="small" columns={[
          { title: 'الشحنة', dataIndex: 'shipmentId', key: 'shipmentId', render: (v: string) => <Link href={`/shipments/${v}`}><Text strong style={{ color: tokens.color.primary }}>{v.slice(0, 6)}</Text></Link> },
          { title: 'التشغيلة', dataIndex: 'batchId', key: 'batchId' },
          { title: 'المصدر', dataIndex: 'source', key: 'source', render: (v: string) => <Tag color={v === 'IMPORT_CONDITION' ? 'warning' : 'processing'}>{v === 'IMPORT_CONDITION' ? 'اشتراط استيراد' : 'تفتيش رقابة'}</Tag> },
          { title: 'الحالة', dataIndex: 'status', key: 'status', render: (v: string) => <Tag color={v === 'ACTIVE' ? 'error' : 'success'}>{v}</Tag> },
          { title: 'التاريخ', dataIndex: 'quarantinedAt', key: 'quarantinedAt', render: (v: string) => fmtDate(v, 'ar') },
        ]} />
      </Card>
    </div>
  );
}
