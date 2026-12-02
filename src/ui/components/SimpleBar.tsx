'use client';
import { tokens } from '@/ui/theme/tokens';

export function SimpleBar({ data, color = tokens.color.primary }: { data: { name: string; value: number }[]; color?: string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  if (data.length === 0) return <div style={{ color: tokens.color.textMuted, fontSize: 12, padding: 12 }}>لا بيانات</div>;
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      {data.map((d) => (
        <div key={d.name} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div style={{ width: 120, fontSize: 12, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{d.name}</div>
          <div style={{ flex: 1, height: 14, background: '#f0f0f0', borderRadius: 999, overflow: 'hidden' }}>
            <div style={{ width: `${(d.value / max) * 100}%`, height: '100%', background: color, transition: 'width 0.3s' }} />
          </div>
          <div style={{ width: 32, textAlign: 'end', fontWeight: 700, fontSize: 12 }}>{d.value}</div>
        </div>
      ))}
    </div>
  );
}
