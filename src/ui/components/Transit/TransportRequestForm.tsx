'use client';
import { useEffect, useState } from 'react';
import { Card, Form, Select, Input, Button, Table, Tag, Alert, Space, Typography, Descriptions, message, Popconfirm } from 'antd';
import { PlusOutlined, CheckCircleOutlined, CloseOutlined } from '@ant-design/icons';
import { createTransportRequest, addRequestLine, validateRequest, transitionRequest, getRequestWithLines } from '@/lib/services/transportRequestService';
import { repos } from '@/lib/db/repositories';
import type { Governorate, Warehouse, TransportRequest } from '@/lib/db/types';

const { Text } = Typography;

export function TransportRequestWorkspace({ onCreated }: { onCreated?: (id:string)=>void }) {
  const [msgApi, ctx] = message.useMessage();
  const [govs, setGovs] = useState<Governorate[]>([]);
  const [whs, setWhs] = useState<Warehouse[]>([]);
  const [products, setProducts] = useState<Record<string,unknown>[]>([]);
  const [batches, setBatches] = useState<Record<string,unknown>[]>([]);
  const [request, setRequest] = useState<TransportRequest | null>(null);
  const [lines, setLines] = useState<Record<string,unknown>[]>([]);
  const [form] = Form.useForm();
  const [lineForm] = Form.useForm();

  const loadMasters = async ()=>{
    setGovs(await repos.governorates.getAll() as unknown as Governorate[]);
    setWhs(await repos.warehouses.getAll() as unknown as Warehouse[]);
    setProducts(await repos.products.getAll() as unknown as Record<string,unknown>[]);
    setBatches(await repos.batches.getAll() as unknown as Record<string,unknown>[]);
    // seed defaults if empty
    if ((await repos.governorates.count())===0) {
      const { createGovernorate, createWarehouse } = await import('@/lib/services/transportRequestService');
      const g1 = await createGovernorate({ code:'ADEN', nameAr:'عدن', nameEn:'Aden' });
      const g2 = await createGovernorate({ code:'SANA', nameAr:'صنعاء', nameEn:'Sanaa' });
      const g3 = await createGovernorate({ code:'TAIZ', nameAr:'تعز', nameEn:'Taiz' });
      await createWarehouse({ code:'WH-ADEN-1', nameAr:'مستودع عدن الرئيسي', governorateId: g1.id });
      await createWarehouse({ code:'WH-SANA-1', nameAr:'مستودع صنعاء الرئيسي', governorateId: g2.id });
      await createWarehouse({ code:'WH-TAIZ-1', nameAr:'مستودع تعز', governorateId: g3.id });
      setGovs(await repos.governorates.getAll() as unknown as Governorate[]);
      setWhs(await repos.warehouses.getAll() as unknown as Warehouse[]);
    }
  };
  useEffect(()=>{ loadMasters(); }, []);

  const handleCreateRequest = async (vals:Record<string,unknown>)=>{
    try {
      const r = await createTransportRequest({
        sourceGovernorateId: vals.sourceGovernorateId as string,
        destinationGovernorateId: vals.destinationGovernorateId as string,
        sourceWarehouseId: vals.sourceWarehouseId as string,
        receivingWarehouseId: vals.receivingWarehouseId as string,
        purpose: vals.purpose as string,
        requestingEmployee: vals.requestingEmployee as string,
      });
      setRequest(r); setLines([]);
      msgApi.success(`تم إنشاء طلب النقل ${r.requestNumber}`);
      if (onCreated) onCreated(r.id);
    } catch(e){ msgApi.error((e as Error).message); }
  };

  const handleAddLine = async (vals:Record<string,unknown>)=>{
    if (!request) return;
    try {
      const l = await addRequestLine(request.id, {
        productId: vals.productId as string,
        batchId: vals.batchId as string,
        requestedQuantity: Number(vals.requestedQuantity),
        unit: vals.unit as string,
      });
      msgApi.success('تمت إضافة البند');
      await refreshRequest();
    } catch(e){ msgApi.error((e as Error).message); }
  };

  const refreshRequest = async ()=>{
    if (!request) return;
    const r = await getRequestWithLines(request.id);
    setRequest(r.request); setLines(r.lines as unknown as Record<string,unknown>[]);
  };

  const handleTransition = async (to:TransportRequest['status'])=>{
    if (!request) return;
    try {
      const after = await transitionRequest(request.id, to);
      setRequest(after);
      await refreshRequest();
      msgApi.success(`تم ${to}`);
    } catch(e){ msgApi.error((e as Error).message); }
  };

  const handleValidate = async ()=>{
    if (!request) return;
    const v = await validateRequest(request.id);
    msgApi.info(v.allValid ? 'كل البنود صالحة' : `يوجد ${v.lines.filter(l=> l.status!=='Valid').length} بنود غير صالحة`);
    await refreshRequest();
  };

  const whByGov = (govId:string)=> whs.filter(w=> w.governorateId===govId);

  return (
    <div>
      {ctx}
      {!request ? (
        <Card title="إنشاء طلب نقل بين محافظات — Transit Request" style={{ borderRadius:12 }}>
          <Alert type="info" showIcon message="البنية الأساسية للدفتر — B2/B3/B4" description="اختر محافظة/مستودع المصدر والوجهة — النظام يتحقق من المطابقة والنشاط قبل الإنشاء" style={{ marginBottom:12, borderRadius:10 }} />
          <Form form={form} layout="vertical" onFinish={handleCreateRequest}>
            <Space style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:12, width:'100%' }}>
              <Form.Item name="sourceGovernorateId" label="محافظة المصدر" rules={[{ required:true }]}><Select options={govs.map(g=> ({ value:g.id, label:`${g.nameAr} (${g.code})` }))} placeholder="اختر محافظة المصدر" /></Form.Item>
              <Form.Item name="destinationGovernorateId" label="محافظة الوجهة" rules={[{ required:true }]}><Select options={govs.map(g=> ({ value:g.id, label:`${g.nameAr} (${g.code})` }))} placeholder="اختر محافظة الوجهة" /></Form.Item>
              <Form.Item name="sourceWarehouseId" label="مستودع المصدر" rules={[{ required:true }]}><Select options={whs.map(w=> ({ value:w.id, label:`${w.nameAr} (${w.code})` }))} /></Form.Item>
              <Form.Item name="receivingWarehouseId" label="المستودع المستلم" rules={[{ required:true }]}><Select options={whs.map(w=> ({ value:w.id, label:`${w.nameAr} (${w.code})` }))} /></Form.Item>
            </Space>
            <Form.Item name="purpose" label="الغرض والتبرير"><Input placeholder="نقل أدوية — توضيح السبب" /></Form.Item>
            <Form.Item name="requestingEmployee" label="الموظف الطالب"><Input placeholder="الاسم/القسم" /></Form.Item>
            <Button type="primary" htmlType="submit">إنشاء طلب نقل</Button>
          </Form>
        </Card>
      ) : (
        <Space direction="vertical" size={12} style={{ width:'100%' }}>
          <Card size="small" title={`طلب النقل ${request.requestNumber} — ${request.status}`} extra={<Tag color={request.status==='DRAFT'?'default':'processing'}>{request.status}</Tag>} style={{ borderRadius:12 }}>
            <Descriptions size="small" bordered column={2}>
              <Descriptions.Item label="من">{govs.find(g=> g.id===request.sourceGovernorateId)?.nameAr} → {whs.find(w=> w.id===request.sourceWarehouseId)?.nameAr}</Descriptions.Item>
              <Descriptions.Item label="إلى">{govs.find(g=> g.id===request.destinationGovernorateId)?.nameAr} → {whs.find(w=> w.id===request.receivingWarehouseId)?.nameAr}</Descriptions.Item>
              <Descriptions.Item label="الغرض">{request.purpose || '—'}</Descriptions.Item>
              <Descriptions.Item label="الحالة"><Tag>{request.status}</Tag></Descriptions.Item>
            </Descriptions>
            <Space style={{ marginTop:12 }} wrap>
              {request.status==='DRAFT' && <Button onClick={()=> handleTransition('SUBMITTED')}>تقديم الطلب</Button>}
              {request.status==='SUBMITTED' && <Button type="primary" onClick={()=> handleTransition('UNDER_VALIDATION')}>بدء التحقق</Button>}
              {request.status==='UNDER_VALIDATION' && <><Button onClick={handleValidate}>تحقق الأهلية (B3)</Button><Button type="primary" onClick={()=> handleTransition('AWAITING_APPROVAL')}>إرسال للموافقة</Button><Button onClick={()=> handleTransition('RETURNED_FOR_CORRECTION')}>إرجاع للتصحيح</Button></>}
              {request.status==='AWAITING_APPROVAL' && <><Button type="primary" onClick={()=> handleTransition('APPROVED')}>موافقة</Button><Button danger onClick={()=> handleTransition('REJECTED')}>رفض</Button></>}
              {request.status==='APPROVED' && <Button type="primary" icon={<CheckCircleOutlined/>} onClick={()=> handleTransition('QUANTITY_RESERVED')}>حجز الكمية (ذري)</Button>}
              {(request.status==='DRAFT' || request.status==='RETURNED_FOR_CORRECTION') && lines.length===0 && <Popconfirm title="إلغاء الطلب؟" onConfirm={()=> handleTransition('CANCELLED')}><Button danger icon={<CloseOutlined/>}>إلغاء</Button></Popconfirm>}
              {(request.status==='APPROVED' || request.status==='QUANTITY_RESERVED') && <Button danger onClick={()=> handleTransition('CANCELLED')}>إلغاء وتحرير الحجز</Button>}
              <Button onClick={()=> setRequest(null)}>طلب جديد</Button>
            </Space>
          </Card>

          {(request.status==='DRAFT' || request.status==='RETURNED_FOR_CORRECTION') && (
            <Card size="small" title="إضافة بند — منتج+تشغيلة+كمية (وحدات صحيحة)" style={{ borderRadius:12 }}>
              <Form form={lineForm} layout="inline" onFinish={handleAddLine} style={{ flexWrap:'wrap', gap:8 }}>
                <Form.Item name="productId" rules={[{ required:true }]}><Select placeholder="المنتج" style={{ minWidth:160 }} options={products.map(p=> ({ value:p.id as string, label:p.nameAr as string }))} /></Form.Item>
                <Form.Item name="batchId" rules={[{ required:true }]}><Select placeholder="التشغيلة" style={{ minWidth:160 }} options={batches.map(b=> ({ value:b.id as string, label:`${b.batchNumber as string} — ${b.quantity as number} ${b.unit as string||''}` }))} /></Form.Item>
                <Form.Item name="requestedQuantity" rules={[{ required:true }]}><Input type="number" placeholder="الكمية (صحيح)" style={{ width:120 }} /></Form.Item>
                <Form.Item name="unit" initialValue="unit" rules={[{ required:true }]}><Input placeholder="الوحدة" style={{ width:80 }} /></Form.Item>
                <Button type="primary" htmlType="submit" icon={<PlusOutlined/>}>إضافة بند</Button>
              </Form>
            </Card>
          )}

          <Card size="small" title={`البنود — ${lines.length}`} style={{ borderRadius:12 }}>
            <Table
              dataSource={lines as unknown as Record<string,unknown>[]}
              rowKey="id"
              size="small"
              pagination={false}
              columns={[
                { title:'التشغيلة', dataIndex:'batchId', key:'batchId', render:(v:string)=> batches.find(b=> b.id===v)?.batchNumber as string || v.slice(0,8) },
                { title:'المنتج', dataIndex:'productId', key:'productId', render:(v:string)=> products.find(p=> p.id===v)?.nameAr as string || v.slice(0,8) },
                { title:'الكمية', dataIndex:'requestedQuantity', key:'requestedQuantity', render:(v:number)=> <Tag color="blue">{v}</Tag> },
                { title:'الوحدة', dataIndex:'unit', key:'unit' },
                { title:'الحالة', dataIndex:'validationStatus', key:'validationStatus', render:(v:string)=> v ? <Tag color={v==='Valid'?'success': v==='Insufficient_Balance' ? 'error':'warning'}>{v}</Tag> : <Tag>—</Tag> },
                { title:'التفاصيل', dataIndex:'validationDetails', key:'validationDetails', render:(v:string)=> <Text style={{ fontSize:11 }}>{v||'—'}</Text> },
              ]}
            />
            {request.status==='APPROVED' && <Alert type="info" showIcon message="الموافقة ليست إرسالاً" description="حجز الكمية يتم عند QUANTITY_RESERVED — الإرسال الفعلي في المرحلة 6" style={{ marginTop:12, borderRadius:10 }} />}
          </Card>
        </Space>
      )}
    </div>
  );
}
