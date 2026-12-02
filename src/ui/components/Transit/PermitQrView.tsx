'use client';
import { useEffect, useState } from 'react';
import { Card, Tag, Descriptions, Typography, Alert, Button, Space, Table, Descriptions as ADDescriptions } from 'antd';
import { QrcodeOutlined, SafetyCertificateOutlined, WarningOutlined } from '@ant-design/icons';
import { repos } from '@/lib/db/repositories';
import { buildQrPayload } from '@/lib/services/permitService';
import type { TransportPermit, PermitAllocation } from '@/lib/db/types';
import { QRCodeSVG } from 'qrcode.react';

const { Text } = Typography;

export function PermitQrView({ permitId }: { permitId:string }) {
  const [permit, setPermit] = useState<TransportPermit | null>(null);
  const [allocs, setAllocs] = useState<PermitAllocation[]>([]);
  const [qr, setQr] = useState<string>('');

  useEffect(()=>{
    (async()=>{
      const { getPermitWithAllocations } = await import('@/lib/services/permitService');
      const r = await getPermitWithAllocations(permitId);
      setPermit(r.permit); setAllocs(r.allocations);
      setQr(buildQrPayload(r.permit));
    })();
  }, [permitId]);

  if (!permit) return <Text>تحميل...</Text>;

  return (
    <Card size="small" title={<><QrcodeOutlined style={{ marginInlineEnd:8 }}/>تصريح النقل QR — {permit.permitNumber}</>} style={{ borderRadius:12 }}>
      <Alert type="warning" showIcon message="التصريح إثبات تفويض فقط — لا يثبت الإرسال/الاستلام" description="QR لا يحتوي بيانات تجارية/شخصية حساسة — فقط رابط + رمز تحقق + توقيع HMAC. التحقق عبر الأجهزة يتطلب خدمة موثوقة مشتركة." style={{ marginBottom:12, borderRadius:10 }} />
      <Space direction="vertical" size={12} style={{ width:'100%' }}>
        <Space wrap>
          <Tag color={permit.status==='ISSUED'?'success': permit.status==='REVOKED'?'error':'default'}>{permit.status}</Tag>
          <Tag>صادر: {new Date(permit.issuedAt).toLocaleString('ar-EG')}</Tag>
          <Tag>صالح من: {new Date(permit.validFrom).toLocaleDateString('ar-EG')}</Tag>
          {permit.expiryAt && <Tag color={new Date(permit.expiryAt).getTime()<Date.now() ? 'error':'default'}>ينتهي: {new Date(permit.expiryAt).toLocaleDateString('ar-EG')}</Tag>}
        </Space>

        <div style={{ display:'flex', gap:24, flexWrap:'wrap', alignItems:'center' }}>
          <div style={{ background:'#fff', padding:12, borderRadius:12, border:'1px solid #d9d9d9' }}>
            {qr ? <QRCodeSVG value={qr} size={160} /> : <Text>جاري توليد QR...</Text>}
            <Text type="secondary" style={{ display:'block', fontSize:10, maxWidth:160, wordBreak:'break-all', marginTop:8 }}>{qr}</Text>
          </div>
          <Descriptions size="small" bordered column={1} style={{ flex:1 }}>
            <Descriptions.Item label="رقم التصريح">{permit.permitNumber}</Descriptions.Item>
            <Descriptions.Item label="رمز التحقق">{permit.verificationToken.slice(0,16)}...</Descriptions.Item>
            <Descriptions.Item label="توقيع HMAC">{permit.hmacSignature.slice(0,16)}...</Descriptions.Item>
            <Descriptions.Item label="المصدر/الوجهة">{permit.requestId.slice(0,8)}</Descriptions.Item>
            <Descriptions.Item label="الناقل/المركبة">{permit.carrier || '—'} / {permit.vehiclePlate || '—'}</Descriptions.Item>
          </Descriptions>
        </div>

        <Table
          dataSource={allocs as unknown as Record<string,unknown>[]}
          rowKey="id"
          size="small"
          pagination={false}
          columns={[
            { title:'التشغيلة', dataIndex:'batchId', key:'batchId', render:(v:string)=> v.slice(0,8) },
            { title:'المصرح', dataIndex:'authorizedQuantity', key:'authorizedQuantity', render:(v:number)=> <Tag color="blue">{v}</Tag> },
            { title:'المرسل', dataIndex:'dispatchedQuantity', key:'dispatchedQuantity' },
            { title:'المتبقي', dataIndex:'remainingQuantity', key:'remainingQuantity', render:(v:number)=> <Tag color={v===0?'success':'warning'}>{v}</Tag> },
            { title:'الوحدة', dataIndex:'unit', key:'unit' },
          ]}
        />
        <Text type="secondary" style={{ fontSize:11 }}><SafetyCertificateOutlined/> الكميات المتبقية: permit يبقى مفتوحاً ما دام remainingAuthorized &gt; 0 وصالح — لا يُغلق تلقائياً قبل الاستحقاق.</Text>
      </Space>
    </Card>
  );
}
