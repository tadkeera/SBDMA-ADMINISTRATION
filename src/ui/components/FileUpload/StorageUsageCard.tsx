'use client';
import { useEffect, useState } from 'react';
import { Card, Progress, Statistic, Row, Col, Alert, Button, Space, Typography, Tag } from 'antd';
import { DatabaseOutlined, WarningOutlined, SafetyCertificateOutlined, ReloadOutlined } from '@ant-design/icons';
import { getStorageUsage, getMaxFileSizeMB, setMaxFileSizeMB } from '@/lib/services/fileService';
import { formatFileSize } from '@/lib/utils/fileValidation';
import { getStorageEstimate, isPersistentStorage } from '@/lib/db/indexedDb';

const { Text } = Typography;

export function StorageUsageCard() {
  const [usage, setUsage] = useState<{ usage?:number; quota?:number; usageRatio?:number; fileCount:number; totalFileBytes:number } | null>(null);
  const [persisted, setPersisted] = useState<boolean>(false);
  const [maxMB, setMaxMBState] = useState<number>(100);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const [u, p, m] = await Promise.all([getStorageUsage(), isPersistentStorage(), getMaxFileSizeMB()]);
      setUsage(u);
      setPersisted(p);
      setMaxMBState(m);
    } finally { setLoading(false); }
  };
  useEffect(()=>{ load(); }, []);

  const ratio = usage?.usageRatio ?? (usage?.usage && usage?.quota ? usage.usage/usage.quota : undefined);
  const percent = ratio !== undefined ? Math.round(ratio*100) : undefined;
  const color = percent !== undefined ? (percent > 85 ? '#cf1322' : percent > 65 ? '#faad14' : '#3D52A1') : '#3D52A1';

  return (
    <Card
      size="small"
      title={<><DatabaseOutlined style={{ marginInlineEnd:8, color:'#3D52A1' }} />استخدام التخزين المحلي</>}
      extra={<Button size="small" icon={<ReloadOutlined />} onClick={load}>تحديث</Button>}
      style={{ borderRadius:12 }}
      loading={loading}
    >
      <Row gutter={16}>
        <Col span={8}>
          <Statistic title="الملفات" value={usage?.fileCount ?? 0} suffix="ملف" />
          <Text type="secondary" style={{ fontSize:11 }}>{usage ? formatFileSize(usage.totalFileBytes) : '—'} إجمالي</Text>
        </Col>
        <Col span={8}>
          <Statistic title="المستخدم" value={usage?.usage ? formatFileSize(usage.usage) : '—'} />
          <Text type="secondary" style={{ fontSize:11 }}>{usage?.quota ? `الحصة ${formatFileSize(usage.quota)}` : 'حصة غير معروفة'}</Text>
        </Col>
        <Col span={8}>
          {percent !== undefined ? <Progress type="circle" percent={percent} size={64} strokeColor={color} /> : <Tag>غير متاح</Tag>}
        </Col>
      </Row>
      {percent !== undefined && percent > 80 && <Alert type="warning" showIcon message="التخزين قارب الامتلاء — احذف ملفات غير ضرورية أو صدّر نسخة احتياطية" style={{ marginTop:12 }} />}
      <Space direction="vertical" size={4} style={{ marginTop:12, width:'100%' }}>
        <Text style={{ fontSize:12 }}>التخزين المستمر: {persisted ? <Tag color="success" icon={<SafetyCertificateOutlined />}>ممنوح</Tag> : <Tag color="warning" icon={<WarningOutlined />}>غير ممنوح — قد يحذف المتصفح البيانات</Tag>}</Text>
        <Text style={{ fontSize:12 }}>الحد الحالي للرفع: <Tag color="blue">{maxMB} MB</Tag> (افتراضي 100، أقصى 500 بعد فحص الحصة)</Text>
        <Text type="secondary" style={{ fontSize:11 }}>البيانات محلية لهذا المتصفح فقط — ليست مشاركة بين الأجهزة. اعتمد النسخ الاحتياطي الخارجي.</Text>
      </Space>
    </Card>
  );
}
