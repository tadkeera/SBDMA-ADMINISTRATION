'use client';
import { Segmented } from 'antd';
import { useLocale } from '@/i18n/useLocale';

export function LocaleSwitcher() {
  const { locale, setLocale, t } = useLocale();
  return (
    <Segmented
      size="small"
      value={locale}
      onChange={(v) => setLocale(v as 'ar' | 'en')}
      options={[
        { label: t('langAr'), value: 'ar' },
        { label: t('langEn'), value: 'en' },
      ]}
      style={{ background: '#eef0f9' }}
    />
  );
}
