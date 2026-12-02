import type { Metadata, Viewport } from 'next';
import './globals.css';
import { LocaleProvider } from '@/i18n/useLocale';
import { AntdProvider } from '@/ui/theme/AntdProvider';
import { AuthProvider } from '@/lib/context/AuthContext';
import { AppShell } from '@/ui/components/AppShell';

export const metadata: Metadata = {
  title: 'SBDMA — المنافذ والإفراج',
  description: 'نظام إدارة الرقابة والتفتيش — المنافذ والإفراج الجمركي. تطبيق محلي أولاً (PWA + IndexedDB).',
  manifest: '/manifest.json',
  appleWebApp: { capable: true, title: 'SBDMA Ports', statusBarStyle: 'default' },
  icons: {
    icon: '/icons/icon-192.png',
    apple: '/icons/apple-touch-icon.png',
  },
  other: { 'mobile-web-app-capable': 'yes' },
};

export const viewport: Viewport = {
  themeColor: '#3D52A1',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl" suppressHydrationWarning>
      <head>
        <link rel="manifest" href="/manifest.json" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
      </head>
      <body suppressHydrationWarning>
        <LocaleProvider>
          <AntdProvider>
            <AuthProvider>
              <AppShell>{children}</AppShell>
            </AuthProvider>
          </AntdProvider>
        </LocaleProvider>
        {/* SW registration — no blocking */}
        <script
          dangerouslySetInnerHTML={{
            __html: `if('serviceWorker' in navigator){window.addEventListener('load',()=>{navigator.serviceWorker.register('/sw.js').catch(()=>{});});}`,
          }}
        />
      </body>
    </html>
  );
}
