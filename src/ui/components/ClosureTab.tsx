'use client';
import { useEffect, useState } from 'react';
import { Alert, Button, Card, Descriptions, Tag, Space, Typography, message, Popconfirm } from 'antd';
import { CheckCircleOutlined, CloseCircleOutlined } from '@ant-design/icons';
import { canCloseShipment, closeShipment } from '@/lib/services/clearanceService';
import { useLocale } from '@/i18n/useLocale';
import type { Shipment } from '@/lib/db/types';
const { Text } = Typography;

export function ClosureTab({ shipmentId, shipment, onReload }: { shipmentId: string; shipment: Shipment; onReload: () => void }) {
  const { t, locale } = useLocale();
  const [msgApi, ctx] = message.useMessage();
  const [check, setCheck] = useState<{ canClose: boolean; reasons: string[] } | null>(null);
  const [loading, setLoading] = useState(false);

  const refresh = async () => {
    setCheck(await canCloseShipment(shipmentId));
  };
  useEffect(() => { refresh(); }, [shipmentId]);

  const handleClose = async () => {
    setLoading(true);
    try { await closeShipment(shipmentId, 'DIRECTOR_GENERAL'); msgApi.success(t('closureSuccess')); await refresh(); onReload(); } catch (e) { msgApi.error((e as Error).message); } finally { setLoading(false); }
  };

  return (
    <div>
      {ctx}
      <Alert type="info" showIcon message={t('closureRules')} style={{ marginBottom: 16, borderRadius: 12 }} />
      <Card size="small" style={{ borderRadius: 12, marginBottom: 12 }}>
        <Descriptions size="small" column={1} bordered>
          <Descriptions.Item label="حالة الشحنة"><Tag color={shipment.status === 'CLOSED' ? 'success' : 'processing'}>{shipment.status}</Tag></Descriptions.Item>
          <Descriptions.Item label="إمكانية الإغلاق">{check ? (check.canClose ? <Tag icon={<CheckCircleOutlined />} color="success">مسموح — جميع الشروط مستوفاة</Tag> : <Tag icon={<CloseCircleOutlined />} color="error">غير مسموح</Tag>) : '—'}</Descriptions.Item>
        </Descriptions>
      </Card>
      {check && !check.canClose && <Alert type="error" showIcon message={t('closureBlocked')} description={<ul style={{ margin: 0, paddingInlineStart: 16 }}>{check.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>} style={{ marginBottom: 12, borderRadius: 12 }} />}
      {check?.canClose && <Alert type="success" showIcon message="الشحنة جاهزة للإغلاق — لا حجر نشط ولا التزامات معلقة" style={{ marginBottom: 12, borderRadius: 12 }} />}
      <Space>
        <Button onClick={refresh}>إعادة فحص</Button>
        <Popconfirm title="تأكيد إغلاق الشحنة؟ لا يمكن التراجع بسهولة" onConfirm={handleClose}><Button type="primary" danger loading={loading} disabled={!check?.canClose || shipment.status === 'CLOSED'} icon={<CheckCircleOutlined />}>{t('closeShipment')}</Button></Popconfirm>
      </Space>
      {shipment.status === 'CLOSED' && <Alert type="success" showIcon message="الشحنة مغلقة — لا يجوز إصدار مذكرات جديدة إلا بقرار جديد" style={{ marginTop: 12, borderRadius: 12 }} />}
    </div>
  );
}
