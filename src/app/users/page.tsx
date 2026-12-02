'use client';
import { useEffect, useState } from 'react';
import { Card, Table, Tag, Button, Modal, Form, Input, Select, Switch, Alert, Typography, Space, Popconfirm, message } from 'antd';
import { PlusOutlined, DeleteOutlined, KeyOutlined } from '@ant-design/icons';
import { listUsers, createUser, updateUser, deleteUser } from '@/lib/services/userService';
import { ROLES } from '@/lib/domain/permissions';
import { tokens } from '@/ui/theme/tokens';
import { useAuth } from '@/lib/context/AuthContext';
import type { LocalUser } from '@/lib/db/types';

const { Title, Text } = Typography;

export default function UsersPage() {
  const { user: cur } = useAuth();
  const [users, setUsers] = useState<LocalUser[]>([]);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<LocalUser | null>(null);
  const [form] = Form.useForm();
  const [msgApi, ctx] = message.useMessage();

  const load = async () => setUsers(await listUsers());
  useEffect(() => { load(); }, []);

  const handle = async (vals: Record<string, unknown>) => {
    try {
      if (editing) await updateUser(editing.id, { displayName: vals.displayName as string, roleCode: vals.roleCode as string, isActive: vals.isActive as boolean, password: vals.password as string | undefined }, cur?.roleCode);
      else await createUser({ username: vals.username as string, displayName: vals.displayName as string, roleCode: vals.roleCode as string, password: vals.password as string, isActive: vals.isActive as boolean }, cur?.roleCode);
      msgApi.success('تم الحفظ'); setOpen(false); setEditing(null); form.resetFields(); await load();
    } catch (e) { msgApi.error((e as Error).message); }
  };

  if (cur && cur.roleCode !== 'ADMIN' && !['AUTHORITY_DIRECTOR','CONTROL_DIRECTOR'].includes(cur.roleCode)) {
    return <Alert type="warning" showIcon message="صلاحية مرفوضة — إدارة المستخدمين للمسؤول فقط" description="يجب أن يكون دورك ADMIN" style={{ borderRadius: 12 }} />;
  }

  return (
    <div>
      {ctx}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <Title level={4} style={{ margin: 0, color: tokens.color.primary }}>إدارة المستخدمين المحليين</Title>
        <Button type="primary" icon={<PlusOutlined />} onClick={() => { setEditing(null); form.resetFields(); setOpen(true); }}>إضافة مستخدم</Button>
      </div>
      <Alert type="warning" showIcon message="حسابات محلية فقط — لا مزامنة" description="كلمات المرور تُحفظ كـ SHA-256 في IndexedDB لهذا الجهاز. لا إرسال لخادم." style={{ marginBottom: 12, borderRadius: 12 }} />
      <Card style={{ borderRadius: tokens.radius.lg }}>
        <Table dataSource={users as unknown as Record<string, unknown>[]} rowKey="id" size="small" pagination={false} columns={[
          { title: 'اسم المستخدم', dataIndex: 'username', key: 'username', render: (v: string) => <Text strong>{v}</Text> },
          { title: 'الاسم المعروض', dataIndex: 'displayName', key: 'displayName' },
          { title: 'الدور', dataIndex: 'roleCode', key: 'roleCode', render: (v: string) => <Tag color="processing">{ROLES.find((r) => r.code === v)?.labelAr || v}</Tag> },
          { title: 'نشط', dataIndex: 'isActive', key: 'isActive', render: (v: boolean) => v ? <Tag color="success">نشط</Tag> : <Tag color="error">معطل</Tag> },
          { title: 'آخر دخول', dataIndex: 'lastLoginAt', key: 'lastLoginAt', render: (v: string) => v ? new Date(v).toLocaleString('ar-YE') : '—' },
          { title: 'إجراءات', key: 'a', render: (_: unknown, r: Record<string, unknown>) => (
            <Space>
              <Button size="small" onClick={() => { setEditing(r as unknown as LocalUser); form.setFieldsValue({ username: r.username, displayName: r.displayName, roleCode: r.roleCode, isActive: r.isActive }); setOpen(true); }}>تعديل</Button>
              <Popconfirm title="حذف المستخدم؟" onConfirm={async () => { try { await deleteUser(r.id as string, cur?.roleCode); msgApi.success('تم الحذف'); await load(); } catch (e) { msgApi.error((e as Error).message); } }}><Button size="small" danger icon={<DeleteOutlined />} /></Popconfirm>
            </Space>
          )},
        ]} />
      </Card>

      <Card title="مصفوفة الصلاحيات (RBAC)" style={{ marginTop: 12, borderRadius: 12 }}>
        <Table dataSource={ROLES as unknown as Record<string, unknown>[]} rowKey="code" size="small" pagination={false} scroll={{ x: 600 }} columns={[
          { title: 'الدور', dataIndex: 'labelAr', key: 'labelAr', render: (v: string, r: Record<string, unknown>) => <><Text strong>{v}</Text><div style={{ fontSize: 11, color: tokens.color.textMuted }}>{r.code as string}</div></> },
          { title: 'الصلاحيات', dataIndex: 'capabilities', key: 'capabilities', render: (v: string[]) => <Space wrap>{v.map((c) => <Tag key={c}>{c}</Tag>)}</Space> },
        ]} />
      </Card>

      <Modal open={open} onCancel={() => { setOpen(false); setEditing(null); }} footer={null} title={editing ? 'تعديل مستخدم' : 'إضافة مستخدم'} destroyOnClose>
        <Form form={form} layout="vertical" onFinish={handle} initialValues={{ isActive: true }}>
          {!editing && <Form.Item name="username" label="اسم المستخدم (صغير، 3-30)" rules={[{ required: true }]}><Input placeholder="ahmed.admin" /></Form.Item>}
          <Form.Item name="displayName" label="الاسم المعروض" rules={[{ required: true }]}><Input /></Form.Item>
          <Form.Item name="roleCode" label="الدور" rules={[{ required: true }]}><Select options={ROLES.map((r) => ({ value: r.code, label: `${r.labelAr} — ${r.code}` }))} /></Form.Item>
          <Form.Item name="password" label={editing ? 'كلمة مرور جديدة (اختياري)' : 'كلمة المرور (≥8)'} rules={editing ? [] : [{ required: true }]}><Input.Password /></Form.Item>
          <Form.Item name="isActive" label="نشط" valuePropName="checked"><Switch /></Form.Item>
          <Button type="primary" htmlType="submit" block>حفظ</Button>
        </Form>
      </Modal>
    </div>
  );
}
