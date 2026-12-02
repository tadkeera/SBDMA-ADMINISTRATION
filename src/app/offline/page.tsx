'use client';
import { Result, Button, Card, Typography, Alert } from 'antd';
import { WifiOutlined, ReloadOutlined, SafetyCertificateOutlined } from '@ant-design/icons';
import Link from 'next/link';
import { useLocale } from '@/i18n/useLocale';

const { Text, Title } = Typography;

export default function OfflinePage() {
  const { t } = useLocale();
  return (
    <div style={{ maxWidth: 720, margin: '0 auto', paddingTop: 24 }}>
      <Card style={{ borderRadius: 18, textAlign: 'center' }}>
        <Result
          icon={<WifiOutlined style={{ color: '#3D52A1' }} />}
          title="أنت دون اتصال — وضع عدم الاتصال نشط"
          subTitle="التطبيق يعمل محلياً عبر IndexedDB. يمكنك عرض الشحنات المحفوظة وتنفيذ الإجراءات المحلية. المزامنة المركزية غير متاحة حالياً."
          extra={[
            <Link key="home" href="/"><Button type="primary" icon={<SafetyCertificateOutlined />}>العودة للوحة التحكم</Button></Link>,
            <Button key="reload" icon={<ReloadOutlined />} onClick={() => location.reload()}>إعادة المحاولة</Button>,
          ]}
        />
      </Card>
      <Alert
        type="info"
        showIcon
        message={t('localOnlyBadge')}
        description={t('localOnlyTooltip')}
        style={{ marginTop: 16, borderRadius: 12 }}
      />
      <Card style={{ marginTop: 16, borderRadius: 16 }}>
        <Title level={5} style={{ marginTop: 0 }}>ماذا يعمل دون اتصال؟</Title>
        <ul style={{ color: '#5a5a72', lineHeight: 1.9, margin: 0 }}>
          <li>عرض الشحنات والتشغيلات المحفوظة محلياً</li>
          <li>إجراء التفتيش وتسجيل العينات محلياً</li>
          <li>تصدير نسخة احتياطية محلية</li>
          <li>البيانات لا تُشارك بين الأجهزة — اعتمد النسخ الاحتياطي الخارجي</li>
        </ul>
        <Text type="secondary" style={{ fontSize: 12, display: 'block', marginTop: 12 }}>PWA Shell محفوظ عبر Service Worker — لا يتم تخزين البيانات التشغيلية في الكاش كمرجع موثوق.</Text>
      </Card>
    </div>
  );
}
