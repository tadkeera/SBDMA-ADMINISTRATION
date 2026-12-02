'use client';
import { Card, Alert } from 'antd';
import { LockOutlined } from '@ant-design/icons';
import { useLocale } from '@/i18n/useLocale';

export default function QuarantinePage() {
  const { t } = useLocale();
  return (
    <Card style={{ borderRadius: 16 }}>
      <h3><LockOutlined /> الحجر</h3>
      <Alert type="info" showIcon message={t('comingSoon')} description="سيتم تنفيذ مساري الحجر، الأختام الفيزيائية، الزيارات المفاجئة، ورفع الحجر الرسمي في المرحلة 5." />
    </Card>
  );
}
