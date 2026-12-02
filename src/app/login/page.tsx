'use client';
import { useState } from 'react';
import { Card, Form, Input, Button, Alert, Typography } from 'antd';
import { LockOutlined, UserOutlined } from '@ant-design/icons';
import { useAuth } from '@/lib/context/AuthContext';
import { useRouter } from 'next/navigation';
import { tokens } from '@/ui/theme/tokens';

const { Title, Text } = Typography;

export default function LoginPage() {
  const { login } = useAuth();
  const router = useRouter();
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const onFinish = async (vals: { username: string; password: string }) => {
    setErr(null); setLoading(true);
    try { await login(vals.username, vals.password); router.push('/'); } catch (e) { setErr((e as Error).message); } finally { setLoading(false); }
  };
  return (
    <div style={{ maxWidth: 420, margin: '40px auto' }}>
      <Card style={{ borderRadius: 16 }}>
        <div style={{ textAlign: 'center', marginBottom: 16 }}>
          <div style={{ width: 48, height: 48, borderRadius: 12, background: tokens.color.primary, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', color: '#fff' }}><LockOutlined /></div>
          <Title level={4} style={{ margin: '12px 0 4px', color: tokens.color.primary }}>تسجيل الدخول المحلي</Title>
          <Text type="secondary">هذا الجهاز فقط — IndexedDB. الحسابات محلية ولا تُزامن.</Text>
        </div>
        <Alert type="info" showIcon message="حسابات تجريبية" description="admin / inspector / lab — كلمة المرور: Admin1234" style={{ marginBottom: 12, borderRadius: 12 }} />
        {err && <Alert type="error" showIcon message={err} style={{ marginBottom: 12, borderRadius: 12 }} />}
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
