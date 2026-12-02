'use client';
import { Card, Alert } from 'antd';
import { ExperimentOutlined } from '@ant-design/icons';
import { useLocale } from '@/i18n/useLocale';

export default function LabPage() {
  const { t } = useLocale();
  return (
    <Card style={{ borderRadius: 16 }}>
      <h3><ExperimentOutlined /> المختبر</h3>
      <Alert type="info" showIcon message={t('comingSoon')} description="سيتم تنفيذ تقارير المختبر، إصدارات النتائج غير القابلة للكتابة فوقها، وقرار إعادة الاختبار للمختبر فقط في المرحلة 4." />
    </Card>
  );
}
