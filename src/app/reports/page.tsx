'use client';
import { Card, Alert } from 'antd';
import { BarChartOutlined } from '@ant-design/icons';
import { useLocale } from '@/i18n/useLocale';

export default function ReportsPage() {
  const { t } = useLocale();
  return (
    <Card style={{ borderRadius: 16 }}>
      <h3><BarChartOutlined /> التقارير</h3>
      <Alert type="info" showIcon message={t('comingSoon')} description="سيتم تنفيذ البحث والتقارير والتصدير حسب الشحنة/الفاتورة/المنتج/التشغيلة/الحجر/المختبر/الحرارة/المذكرة في المرحلة 6." />
    </Card>
  );
}
