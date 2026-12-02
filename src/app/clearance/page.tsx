'use client';
import { Card, Alert } from 'antd';
import { SafetyCertificateOutlined } from '@ant-design/icons';
import { useLocale } from '@/i18n/useLocale';

export default function ClearancePage() {
  const { t } = useLocale();
  return (
    <Card style={{ borderRadius: 16 }}>
      <h3><SafetyCertificateOutlined /> الإفراج</h3>
      <Alert type="info" showIcon message={t('comingSoon')} description="سيتم تنفيذ الإفراج المؤقت/النهائي، الاعتمادات، صلاحية شهر، ومذكرات الإفراج متعددة التشغيلات في المرحلة 5." />
    </Card>
  );
}
