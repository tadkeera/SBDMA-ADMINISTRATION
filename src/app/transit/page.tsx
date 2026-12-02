'use client';
import { useState, useEffect } from 'react';
import { Card, Tabs, Typography, Alert, Button, Space, Tag, Input } from 'antd';
import { TransportRequestWorkspace } from '@/ui/components/Transit/TransportRequestForm';
import { LedgerView } from '@/ui/components/Transit/LedgerView';
import { PermitQrView } from '@/ui/components/Transit/PermitQrView';
import { DispatchAndReceiptPanel } from '@/ui/components/Transit/DispatchAndReceiptPanel';
import { useLocale } from '@/i18n/useLocale';
import { repos } from '@/lib/db/repositories';
import { tokens } from '@/ui/theme/tokens';
import { verifyPermit } from '@/lib/services/permitService';

const { Title, Text } = Typography;

export default function TransitPage() {
  const { t } = useLocale();
  const [active, setActive] = useState('requests');
  const [batchId, setBatchId] = useState<string>('');
  const [batches, setBatches] = useState<Record<string,unknown>[]>([]);

  const loadBatches = async ()=>{
    const all = await repos.batches.getAll() as unknown as Record<string,unknown>[];
    setBatches(all);
    if (all[0] && !batchId) setBatchId(all[0].id as string);
  };
  // load on tab
  const onTab = (k:string)=>{ setActive(k); if(k==='ledger') loadBatches(); };

  return (
    <div style={{ padding:16 }}>
      <Title level={4} style={{ color: tokens.color.primary, margin:0 }}>Transit & Batch Ledger — النقل بين المحافظات ودفتر التشغيلات</Title>
      <Text type="secondary">Stage 5 — Governorates/Warehouses → Requests → Eligibility (B3) → Immutable Ledger (B4/B5) → Atomic Reservations (B6) — Offline-first, browser-local</Text>
      <Alert
        type="warning" showIcon
        message="الحدود المحلية — لا تزامن عبر الأجهزة بدون خدمة موثوقة"
        description="IndexedDB لكل متصفح — حجز الكمية ذري داخل الجهاز فقط. لا يُعتبر قاعدة بيانات المتصفحات المختلفة دفتراً واحداً. الإرسال الفعلي والتحقق عبر الأجهزة في المرحلة 6."
        style={{ marginTop:12, marginBottom:16, borderRadius:10 }}
      />
      <Tabs
        activeKey={active}
        onChange={onTab}
        items={[
          {
            key:'requests', label:'طلبات النقل (B2/B3/B6)', children: <TransportRequestWorkspace />
          },
          {
            key:'ledger', label:'دفتر الأستاذ (B4/B5)', children: (
              <div>
                <Card size="small" style={{ marginBottom:12 }}>
                  <Space>
                    <Text>اختر تشغيلة لعرض الدفتر:</Text>
                    <select value={batchId} onChange={e=> setBatchId(e.target.value)} style={{ padding:'6px 12px', borderRadius:8, minWidth:200 }}>
                      {batches.map(b=> <option key={b.id as string} value={b.id as string}>{b.batchNumber as string} — كمية {String(b.quantity)} {b.unit as string||''}</option>)}
                      {batches.length===0 && <option value="">— لا تشغيلات — أنشئ شحنة/منتج/تشغيلة أولاً</option>}
                    </select>
                    <Button size="small" onClick={loadBatches}>تحديث</Button>
                  </Space>
                </Card>
                {batchId ? <LedgerView batchId={batchId} /> : <Alert type="info" showIcon message="اختر تشغيلة" />}
              </div>
            )
          },
          {
            key:'permit', label:'التصريح QR (B7)', children: <PermitTab />
          },
          {
            key:'execute', label:'تنفيذ مادي (B8-B14)', children: <DispatchAndReceiptPanel />
          },
          {
            key:'masters', label:'المحافظات والمستودعات', children: <MastersTab />
          },
        ]}
      />
    </div>
  );
}

function PermitTab() {
  const [permits, setPermits] = useState<Record<string,unknown>[]>([]);
  const [selected, setSelected] = useState<string>('');
  const load = async ()=>{ const all = await repos.transportPermits.getAll() as unknown as Record<string,unknown>[]; setPermits(all); if (all[0] && !selected) setSelected(all[0].id as string); };
  useState(()=>{ load(); });
  useEffect(()=>{ load(); }, []);
  return (
    <div>
      <Space style={{ marginBottom:12 }}>
        <Button size="small" onClick={load}>تحديث</Button>
        <select value={selected} onChange={e=> setSelected(e.target.value)} style={{ padding:'6px 12px', borderRadius:8, minWidth:220 }}>
          {permits.map(p=> <option key={p.id as string} value={p.id as string}>{p.permitNumber as string} — {p.status as string}</option>)}
          {permits.length===0 && <option value="">— لا تصاريح — أصدر من التبويب السابق</option>}
        </select>
      </Space>
      {selected ? <PermitQrView permitId={selected} /> : <Alert type="info" showIcon message="اختر تصريحاً" />}
      {/* Verify standalone */}
      <Card size="small" title="تحقق يدوي /verify" style={{ marginTop:12, borderRadius:12 }}>
        <VerifyForm />
      </Card>
    </div>
  );
}

function VerifyForm(){
  const [permitId, setPermitId] = useState(''); const [token,setToken]=useState(''); const [res,setRes]=useState('');
  const doVerify = async ()=>{
    const r = await verifyPermit(permitId, token);
    setRes(r.valid ? `صالح — ${r.permit?.permitNumber}` : `مرفوض: ${r.reason}`);
  };
  return (
    <Space direction="vertical" size={8} style={{ width:'100%' }}>
      <Alert type="info" showIcon message="الأمان" description="QR يحمل رابط + رمز فقط — لا بيانات حساسة. التلاعب يُكشف عبر HMAC، المنتهي/الملغى/المستهلك يُرفض، والتكرار محمي بـ idempotency." style={{ borderRadius:10 }} />
      <Space wrap>
        <Input placeholder="permit id" value={permitId} onChange={e=> setPermitId(e.target.value)} style={{ width:200 }} />
        <Input placeholder="token" value={token} onChange={e=> setToken(e.target.value)} style={{ width:220 }} />
        <Button type="primary" onClick={doVerify}>تحقق</Button>
        {res && <Tag color={res.includes('صالح')?'success':'error'}>{res}</Tag>}
      </Space>
    </Space>
  );
}

function MastersTab() {
  const [govs, setGovs] = useState<Record<string,unknown>[]>([]);
  const [whs, setWhs] = useState<Record<string,unknown>[]>([]);
  const load = async ()=>{
    setGovs(await repos.governorates.getAll() as unknown as Record<string,unknown>[]);
    setWhs(await repos.warehouses.getAll() as unknown as Record<string,unknown>[]);
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useState(()=>{ load(); });
  return (
    <div>
      <Alert type="info" showIcon message="بيانات رئيسية قابلة للإعداد — PROPOSED" description="المحافظات/المستودعات/المسارات/نقاط التفتيش غير مثبتة رسمياً — اجعلها قابلة للتكوين، وسمِّ عناصر سير العمل غير المؤكدة PROPOSED." style={{ marginBottom:12, borderRadius:10 }} />
      <Space>
        <Button size="small" onClick={load}>تحديث</Button>
        <Tag>{govs.length} محافظة</Tag>
        <Tag>{whs.length} مستودع</Tag>
      </Space>
      <Card size="small" title="المحافظات" style={{ marginTop:12 }}><pre style={{ fontSize:11 }}>{JSON.stringify(govs, null, 2)}</pre></Card>
      <Card size="small" title="المستودعات" style={{ marginTop:12 }}><pre style={{ fontSize:11 }}>{JSON.stringify(whs, null, 2)}</pre></Card>
    </div>
  );
}
