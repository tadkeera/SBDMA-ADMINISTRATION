'use client';
import { ConfigProvider, App as AntdApp } from 'antd';
import { antdTheme } from './antdTheme';
import { useLocale } from '@/i18n/useLocale';
import { tokens } from './tokens';

export function AntdProvider({ children }: { children: React.ReactNode }) {
  const { locale } = useLocale();
  return (
    <ConfigProvider
      theme={{
        ...antdTheme,
        token: {
          ...antdTheme.token,
          fontFamily: locale === 'ar' ? tokens.font.ar : tokens.font.en,
        },
      }}
      direction={locale === 'ar' ? 'rtl' : 'ltr'}
    >
      <AntdApp>{children}</AntdApp>
    </ConfigProvider>
  );
}
