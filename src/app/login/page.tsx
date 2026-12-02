'use client';
import { useEffect, useState } from 'react';
import { Card, Form, Input, Button, Alert, Typography, Space, message } from 'antd';
import { LockOutlined, UserOutlined, ToolOutlined } from '@ant-design/icons';
import { useAuth } from '@/lib/context/AuthContext';
import { useRouter } from 'next/navigation';
import { tokens } from '@/ui/theme/tokens';
import { ensureDefaultUsers } from '@/lib/db/seed';

const { Title, Text } = Typography;

export default function LoginPage() {
  const { login } = useAuth();
  const router = useRouter();
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [fixing, setFixing] = useState(false);
  const [msgApi, ctx2] = message.useMessage();

  useEffect(() => { ensureDefaultUsers().catch(() => {}); }, []);

  const onFinish = async (vals: { username: string; password: string }) => {
    setErr(null); setLoading(true);
    try { await login(vals.username, vals.password); router.push('/'); } catch (e) { setErr((e as Error).message); } finally { setLoading(false); }
  };
  const handleFix = async () => {
    setFixing(true);
    try {
      const r = await ensureDefaultUsers();
      msgApi.success(`تم — أُنشئ ${r.created} وحُدث ${r.repaired ?? 0}. الآن جرب admin / Admin1234 (A كبيرة)`);
    } catch (e) { msgApi.error((e as Error).message); } finally { setFixing(false); }
  };
  const handleHardReset = async () => {
    setFixing(true);
    try {
      const { repos } = await import('@/lib/db/repositories');
      const all = await repos.localUsers.getAll() as { id: string }[];
      for (const u of all) await repos.localUsers.delete(u.id);
      const r2 = await ensureDefaultUsers();
      msgApi.success(`تمت إعادة التهيئة — ${r2.created} حسابات تجريبية جاهزة`);
    } catch (e) { msgApi.error((e as Error).message); } finally { setFixing(false); }
  };
  return (
    <div style={{ maxWidth: 420, margin: '40px auto' }}>
      <Card style={{ borderRadius: 16 }}>
        <div style={{ textAlign: 'center', marginBottom: 16 }}>
          <div style={{ width: 48, height: 48, borderRadius: 12, background: tokens.color.primary, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', color: '#fff' }}><LockOutlined /></div>
          <Title level={4} style={{ margin: '12px 0 4px', color: tokens.color.primary }}>تسجيل الدخول المحلي</Title>
          <Text type="secondary">هذا الجهاز فقط — IndexedDB. الحسابات محلية ولا تُزامن.</Text>
        </div>
        {ctx2}
        <Alert type="info" showIcon message="حسابات تجريبية" description="admin / inspector / lab — كلمة المرور: Admin1234 (A كبيرة، لا مسافات)" style={{ marginBottom: 12, borderRadius: 12 }} />
        {err && <Alert type="error" showIcon message={err} description={<Space direction="vertical" size={4}><div>تأكد من كتابة admin صغيراً و Admin1234 بالضبط.</div><Space><Button size="small" icon={<ToolOutlined />} loading={fixing} onClick={handleFix}>إصلاح الحسابات</Button><Button size="small" danger loading={fixing} onClick={handleHardReset}>إعادة تهيئة كاملة</Button></Space></Space>} style={{ marginBottom: 12, borderRadius: 12 }} />}
        <Form layout="vertical" onFinish={onFinish}>
          <Form.Item name="username" label="اسم المستخدم" rules={[{ required: true }]}><Input prefix={<UserOutlined />} placeholder="admin" /></Form.Item>
          <Form.Item name="password" label="كلمة المرور" rules={[{ required: true }]}><Input.Password prefix={<LockOutlined />} /></Form.Item>
          <Button type="primary" htmlType="submit" block loading={loading}>دخول</Button>
        </Form>
        <Text type="secondary" style={{ display: 'block', marginTop: 12, fontSize: 11 }}>كلمة المرور تُخزن كـ SHA-256 محلياً. لا توجد مصادقة مركزية.</Text>
      </Card>
    </div>
  );
}
