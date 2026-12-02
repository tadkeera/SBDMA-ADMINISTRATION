'use client';
import { Alert } from 'antd';
import { useLocale } from '@/i18n/useLocale';

export function StorageWarning({ usageRatio }: { usageRatio?: number }) {
  const { t } = useLocale();
  if (usageRatio == null || usageRatio < 0.75) return null;
  return (
    <Alert
      type={usageRatio > 0.9 ? 'error' : 'warning'}
      showIcon
      message={t('storageQuotaWarning')}
      description={`${Math.round(usageRatio * 100)}% مستخدم — صدّر نسخة احتياطية الآن.`}
      style={{ borderRadius: 12 }}
    />
  );
}

export function LocalOnlyBanner() {
  const { t } = useLocale();
  return (
    <Alert
      type="info"
      showIcon
      message={t('localOnlyBadge')}
      description={`${t('localOnlyTooltip')} — ${t('backupLocalOnlyWarning')}`}
      style={{ borderRadius: 12, marginBottom: 16 }}
    />
  );
}
