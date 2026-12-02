'use client';
import { useEffect, useState } from 'react';
import { Tag, Tooltip } from 'antd';
import { WifiOutlined, DisconnectOutlined, CheckCircleOutlined } from '@ant-design/icons';
import { useLocale } from '@/i18n/useLocale';

export function OfflineIndicator() {
  const { t } = useLocale();
  const [online, setOnline] = useState(true);
  const [swReady, setSwReady] = useState(false);

  useEffect(() => {
    setOnline(navigator.onLine);
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.ready.then(() => setSwReady(true)).catch(() => {});
    }
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
      <Tag
        icon={online ? <WifiOutlined /> : <DisconnectOutlined />}
        color={online ? 'success' : 'warning'}
        style={{ borderRadius: 99, margin: 0 }}
      >
        {online ? t('online') : t('offline')}
      </Tag>
      {swReady && (
        <Tooltip title={t('offlineReady')}>
          <Tag icon={<CheckCircleOutlined />} color="processing" style={{ borderRadius: 99, margin: 0 }}>
            PWA
          </Tag>
        </Tooltip>
      )}
    </div>
  );
}
