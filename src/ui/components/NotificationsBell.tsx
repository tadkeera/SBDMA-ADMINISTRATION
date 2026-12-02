'use client';
import { useEffect, useState } from 'react';
import { Badge, Button, Popover, List, Tag, Typography, Space } from 'antd';
import { BellOutlined, WarningOutlined, LockOutlined, ExperimentOutlined } from '@ant-design/icons';
import Link from 'next/link';
import { repos } from '@/lib/db/repositories';
import { tokens } from '@/ui/theme/tokens';

const { Text } = Typography;

type Notif = { id: string; icon: React.ReactNode; title: string; desc: string; href: string; color: string };

export function NotificationsBell() {
  const [items, setItems] = useState<Notif[]>([]);
  const [open, setOpen] = useState(false);

  const load = async () => {
    try {
      const [memos, quarantines, labs, batches] = await Promise.all([
        repos.clearanceMemos.getAll() as Promise<{ status: string; expiryDate: string; memoNumber: string; id: string }[]>,
        repos.quarantineCases.getAll() as Promise<{ status: string; id: string; batchId: string }[]>,
        repos.labReports.getAll() as Promise<{ overallResult: string; id: string }[]>,
        repos.batches.getAll() as Promise<{ status: string; id: string }[]>,
      ]);
      const notifs: Notif[] = [];
      const expiring = memos.filter((m) => m.status === 'ISSUED' && m.expiryDate && (new Date(m.expiryDate).getTime() - Date.now()) < 7 * 24 * 3600 * 1000 && new Date(m.expiryDate).getTime() > Date.now());
      if (expiring.length) notifs.push({ id: 'exp', icon: <WarningOutlined />, title: `${expiring.length} مذكرة تقترب من الانتهاء`, desc: expiring.slice(0, 2).map((m) => m.memoNumber).join(', '), href: '/clearance', color: tokens.color.warning });
      const activeQ = quarantines.filter((q) => q.status === 'ACTIVE');
      if (activeQ.length) notifs.push({ id: 'q', icon: <LockOutlined />, title: `${activeQ.length} حجر نشط`, desc: 'تفقد صفحة الحجر', href: '/quarantine', color: tokens.color.error });
      const pendingLabs = labs.filter((l) => l.overallResult === 'PENDING');
      if (pendingLabs.length) notifs.push({ id: 'lab', icon: <ExperimentOutlined />, title: `${pendingLabs.length} تقرير مختبر معلق`, desc: 'بانتظار النتائج', href: '/lab', color: '#722ed1' });
      const pendingBatches = batches.filter((b) => b.status === 'PENDING_INSPECTION' || b.status === 'PENDING_SAMPLING');
      if (pendingBatches.length) notifs.push({ id: 'batch', icon: <WarningOutlined />, title: `${pendingBatches.length} تشغيلة بانتظار التفتيش/العينات`, desc: 'الشحنات', href: '/shipments', color: tokens.color.primary });
      setItems(notifs);
    } catch {}
  };

  useEffect(() => {
    load();
    const id = setInterval(load, 30_000);
    return () => clearInterval(id);
  }, [open]);

  const content = (
    <div style={{ width: 320 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <Text strong>الإشعارات المحلية</Text>
        <Tag color="default" style={{ margin: 0 }}>محلي فقط</Tag>
      </div>
      {items.length === 0 ? <Text type="secondary">لا توجد تنبيهات — كل شيء هادئ</Text> : (
        <List
          size="small"
          dataSource={items}
          renderItem={(it) => (
            <List.Item style={{ padding: '8px 0' }}>
              <List.Item.Meta
                avatar={<div style={{ width: 32, height: 32, borderRadius: 8, background: `${it.color}18`, display: 'flex', alignItems: 'center', justifyContent: 'center', color: it.color }}>{it.icon}</div>}
                title={<Link href={it.href} onClick={() => setOpen(false)}>{it.title}</Link>}
                description={<Text type="secondary" style={{ fontSize: 11 }}>{it.desc}</Text>}
              />
            </List.Item>
          )}
        />
      )}
      <div style={{ marginTop: 8, textAlign: 'center' }}>
        <Text type="secondary" style={{ fontSize: 11 }}>الإشعارات من IndexedDB — لا تُرسل لخادم</Text>
      </div>
    </div>
  );

  return (
    <Popover content={content} trigger="click" open={open} onOpenChange={setOpen} placement="bottomRight" arrow={false}>
      <Badge count={items.length} size="small" offset={[-2, 2]}>
        <Button type="text" icon={<BellOutlined />} shape="circle" />
      </Badge>
    </Popover>
  );
}
