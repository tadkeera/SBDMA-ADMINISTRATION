'use client';
import { Empty, Button } from 'antd';
import { InboxOutlined } from '@ant-design/icons';

export function EmptyState({ description, actionLabel, onAction }: { description: string; actionLabel?: string; onAction?: () => void }) {
  return (
    <div style={{ padding: 40, textAlign: 'center', background: '#fff', borderRadius: 16, border: '1px dashed #e8e8f0' }}>
      <Empty image={<InboxOutlined style={{ fontSize: 48, color: '#3D52A1', opacity: 0.6 }} />} description={<span style={{ color: '#5a5a72' }}>{description}</span>} />
      {actionLabel && onAction && (
        <Button type="primary" onClick={onAction} style={{ marginTop: 12 }}>
          {actionLabel}
        </Button>
      )}
    </div>
  );
}
