'use client';
import { useState, useEffect } from 'react';
import { Layout, Menu, Badge, Avatar, Input, Drawer, Button, Tooltip, Tag, theme } from 'antd';
import {
  DashboardOutlined, FileTextOutlined, ExperimentOutlined, LockOutlined,
  SafetyCertificateOutlined, BarChartOutlined, SettingOutlined, MenuOutlined,
  BellOutlined, SearchOutlined, InboxOutlined, WifiOutlined, TeamOutlined, LoginOutlined, LogoutOutlined,
  SwapOutlined,
} from '@ant-design/icons';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useLocale } from '@/i18n/useLocale';
import { OfflineIndicator } from './OfflineIndicator';
import { LocaleSwitcher } from './LocaleSwitcher';
import { NotificationsBell } from './NotificationsBell';
import { useAuth } from '@/lib/context/AuthContext';
import { tokens } from '../theme/tokens';

const { Header, Sider, Content } = Layout;

function navItems(t: (k: string) => string) {
  return [
    { key: '/', icon: <DashboardOutlined />, label: t('navDashboard') },
    { key: '/shipments', icon: <InboxOutlined />, label: t('navShipments') },
    { key: '/transit', icon: <SwapOutlined />, label: 'Transit Ledger / النقل' },
    { key: '/lab', icon: <ExperimentOutlined />, label: t('navLab') },
    { key: '/quarantine', icon: <LockOutlined />, label: t('navQuarantine') },
    { key: '/clearance', icon: <SafetyCertificateOutlined />, label: t('navClearance') },
    { key: '/reports', icon: <BarChartOutlined />, label: t('navReports') },
    { key: '/users', icon: <TeamOutlined />, label: t('navUsers') },
    { key: '/offline', icon: <WifiOutlined />, label: t('navOffline') },
    { key: '/settings', icon: <SettingOutlined />, label: t('navSettings') },
  ];
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { t, locale } = useLocale();
  const { user, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const { token } = theme.useToken();

  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < 992);
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  const selectedKey = (() => {
    if (pathname === '/') return '/';
    const seg = '/' + pathname.split('/').filter(Boolean)[0];
    return seg;
  })();

  const siderContent = (
    <>
      <div style={{ height: 64, display: 'flex', alignItems: 'center', gap: 12, padding: collapsed && !isMobile ? '0 16px' : '0 20px', borderBottom: '1px solid rgba(255,255,255,0.12)' }}>
        <div style={{ width: 36, height: 36, borderRadius: 10, background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <SafetyCertificateOutlined style={{ color: tokens.color.primary, fontSize: 20 }} />
        </div>
        {!collapsed && (
          <div style={{ minWidth: 0 }}>
            <div style={{ color: '#fff', fontWeight: 800, fontSize: 14, lineHeight: 1.2 }}>{t('appName')}</div>
            <div style={{ color: 'rgba(255,255,255,0.75)', fontSize: 11 }}>{t('appSubtitle')}</div>
          </div>
        )}
      </div>
      <Menu
        theme="dark"
        mode="inline"
        selectedKeys={[selectedKey]}
        items={navItems(t as unknown as (k: string) => string)}
        onClick={({ key }) => {
          router.push(key);
          if (isMobile) setMobileOpen(false);
        }}
        style={{ background: tokens.color.sidebar, border: 'none', marginTop: 12 }}
      />
      {!collapsed && (
        <div style={{ position: 'absolute', bottom: 16, left: 16, right: 16 }}>
          <div style={{ background: 'rgba(255,255,255,0.12)', borderRadius: 12, padding: 12, color: '#fff', backdropFilter: 'blur(6px)' }}>
            <div style={{ fontSize: 12, opacity: 0.9, marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
              <LockOutlined /> {t('localOnlyBadge')}
            </div>
            <div style={{ fontSize: 11, opacity: 0.75, lineHeight: 1.5 }}>{t('localOnlyTooltip')}</div>
          </div>
        </div>
      )}
    </>
  );

  return (
    <Layout style={{ minHeight: '100vh', background: tokens.color.bg }}>
      {!isMobile && (
        <Sider
          width={tokens.layout.sidebarWidth}
          collapsedWidth={tokens.layout.sidebarCollapsed}
          collapsible
          collapsed={collapsed}
          onCollapse={setCollapsed}
          breakpoint="lg"
          style={{
            overflow: 'auto',
            height: '100vh',
            position: 'fixed',
            insetInlineStart: 0,
            top: 0,
            bottom: 0,
            zIndex: 10,
            background: tokens.color.sidebar,
            boxShadow: tokens.shadow.sidebar,
          }}
        >
          {siderContent}
        </Sider>
      )}
      {isMobile && (
        <Drawer
          placement={locale === 'ar' ? 'right' : 'left'}
          open={mobileOpen}
          onClose={() => setMobileOpen(false)}
          width={280}
          styles={{ body: { padding: 0, background: tokens.color.sidebar }, header: { display: 'none' } }}
        >
          <div style={{ background: tokens.color.sidebar, minHeight: '100%', position: 'relative' }}>{siderContent}</div>
        </Drawer>
      )}
      <Layout style={{ marginInlineStart: isMobile ? 0 : collapsed ? tokens.layout.sidebarCollapsed : tokens.layout.sidebarWidth, transition: 'margin 0.2s' }}>
        <Header
          style={{
            background: tokens.color.surface,
            padding: '0 20px',
            height: tokens.layout.headerHeight,
            lineHeight: `${tokens.layout.headerHeight}px`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            borderBottom: `1px solid ${tokens.color.border}`,
            position: 'sticky',
            top: 0,
            zIndex: 5,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1, minWidth: 0 }}>
            {isMobile && (
              <Button type="text" icon={<MenuOutlined />} onClick={() => setMobileOpen(true)} />
            )}
            <Input
              prefix={<SearchOutlined style={{ color: tokens.color.textMuted }} />}
              placeholder={t('searchPlaceholder')}
              allowClear
              style={{ maxWidth: 380, borderRadius: 999, background: tokens.color.bg }}
              onPressEnter={(e) => {
                const val = (e.target as HTMLInputElement).value.trim();
                if (val) router.push(`/shipments?search=${encodeURIComponent(val)}`);
                else router.push('/shipments');
              }}
            />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
            <OfflineIndicator />
            <NotificationsBell />
            <LocaleSwitcher />
            {user ? (
              <>
                <Tooltip title={`${user.displayName} — ${user.roleCode}`}>
                  <Tag color="processing" style={{ margin: 0 }}>{user.username} • {user.roleCode}</Tag>
                </Tooltip>
                <Tooltip title="تسجيل خروج"><Button type="text" icon={<LogoutOutlined />} shape="circle" onClick={logout} /></Tooltip>
                <Avatar style={{ background: tokens.color.success }} size={32}>{user.displayName.slice(0,1)}</Avatar>
              </>
            ) : (
              <>
                <Tag>زائر</Tag>
                <Link href="/login"><Button type="primary" size="small" icon={<LoginOutlined />}>دخول</Button></Link>
                <Avatar style={{ background: tokens.color.textMuted }} size={32}>؟</Avatar>
              </>
            )}
          </div>
        </Header>
        <Content
          style={{
            margin: 0,
            padding: isMobile ? 16 : 24,
            background: tokens.color.bg,
            minHeight: `calc(100vh - ${tokens.layout.headerHeight}px)`,
          }}
        >
          <div style={{ maxWidth: tokens.layout.contentMax, margin: '0 auto' }}>{children}</div>
          <div style={{ textAlign: 'center', padding: '24px 0 8px', color: tokens.color.textMuted, fontSize: 12 }}>
            {t('footerRights')} — IndexedDB Local-First • {t('localOnlyBadge')}
          </div>
        </Content>
      </Layout>
    </Layout>
  );
}
