'use client';
import { useEffect, useState } from 'react';
import { Card, Table, Button, Tag, Alert, Space, Typography, Descriptions, Select, Form, Input, InputNumber, message, Popconfirm, Divider, Statistic, Row, Col, Modal, Timeline } from 'antd';
import { PlusOutlined, SwapRightOutlined, WarningOutlined, CheckCircleOutlined, FileTextOutlined, EnvironmentOutlined, AuditOutlined } from '@ant-design/icons';
import Link from 'next/link';
import { repos } from '@/lib/db/repositories';
import { createTransportRequest, addRequestLine, transitionRequest, getRequestWithLines, validateRequest } from '@/lib/services/transportRequestService';
import { computeBalances, getLedgerForBatch, reconcileBatch } from '@/lib/services/ledgerService';
import { issuePermit } from '@/lib/services/permitService';
import { tokens } from '@/ui/theme/tokens';
import { fmtDate } from '@/lib/utils/formatters';
import type { Product, Batch, TransportRequest, TransportRequestLine, Governorate, Warehouse } from '@/lib/db/types';
import { LedgerView } from '@/ui/components/Transit/LedgerView';

const { Text, Title, Paragraph } = Typography;

export function ShipmentTransitTab({ shipmentId, products, batches, onReload }: { shipmentId: string; products: Product[]; batches: Batch[]; onReload: () => void }) {
  const [msgApi, ctx] = message.useMessage();
  const [govs, setGovs] = useState<Governorate[]>([]);
  const [whs, setWhs] = useState<Warehouse[]>([]);
  const [requests, setRequests] = useState<TransportRequest[]>([]);
  const [requestLines, setRequestLines] = useState<Record<string, TransportRequestLine[]>>({});
  const [balances, setBalances] = useState<Record<string, Awaited<ReturnType<typeof computeBalances>>>>({});
  const [permits, setPermits] = useState<Record<string, unknown>[]>([]);
  const [movements, setMovements] = useState<Record<string, unknown>[]>([]);
  const [receipts, setReceipts] = useState<Record<string, unknown>[]>([]);
  const [incidents, setIncidents] = useState<Record<string, unknown>[]>([]);
  const [selectedBatch, setSelectedBatch] = useState<string>('');
  const [showCreate, setShowCreate] = useState(false);
  const [createForm] = Form.useForm();
  const [lineForm] = Form.useForm();
  const [activeRequestId, setActiveRequestId] = useState<string | null>(null);

  const productMap = Object.fromEntries(products.map(p => [p.id, p.nameAr]));
  const batchMap = Object.fromEntries(batches.map(b => [b.id, b.batchNumber]));

  const loadMasters = async () => {
    let gs = await repos.governorates.getAll() as unknown as Governorate[];
    let ws = await repos.warehouses.getAll() as unknown as Warehouse[];
    if (gs.length === 0) {
      const { createGovernorate, createWarehouse } = await import('@/lib/services/transportRequestService');
      const g1 = await createGovernorate({ code: 'ADEN', nameAr: 'عدن', nameEn: 'Aden' });
      const g2 = await createGovernorate({ code: 'SANA', nameAr: 'صنعاء', nameEn: 'Sanaa' });
      const g3 = await createGovernorate({ code: 'TAIZ', nameAr: 'تعز', nameEn: 'Taiz' });
      await createWarehouse({ code: 'WH-ADEN-1', nameAr: 'مستودع عدن الرئيسي', governorateId: g1.id });
      await createWarehouse({ code: 'WH-SANA-1', nameAr: 'مستودع صنعاء الرئيسي', governorateId: g2.id });
      await createWarehouse({ code: 'WH-TAIZ-1', nameAr: 'مستودع تعز', governorateId: g3.id });
      gs = await repos.governorates.getAll() as unknown as Governorate[];
      ws = await repos.warehouses.getAll() as unknown as Warehouse[];
    }
    setGovs(gs); setWhs(ws);
  };

  const loadRequests = async () => {
    const all = await repos.transportRequests.getAll() as unknown as TransportRequest[];
    const forShipment = all.filter(r => r.shipmentId === shipmentId);
    setRequests(forShipment.sort((a,b)=> b.createdAt.localeCompare(a.createdAt)));
    const linesMap: Record<string, TransportRequestLine[]> = {};
    for (const r of forShipment) {
      const lines = await repos.transportRequestLines.getByIndex('requestId', r.id) as unknown as TransportRequestLine[];
      linesMap[r.id] = lines;
    }
    setRequestLines(linesMap);

    // permits for these requests
    const allPermits = await repos.transportPermits.getAll() as unknown as Record<string, unknown>[];
    const requestIds = new Set(forShipment.map(r => r.id));
    setPermits(allPermits.filter(p => requestIds.has(p.requestId as string)));

    // movements for these permits
    const allMovs = await repos.transportMovements.getAll() as unknown as Record<string, unknown>[];
    const permitIds = new Set(allPermits.filter(p=> requestIds.has(p.requestId as string)).map(p=> p.id as string));
    setMovements(allMovs.filter(m=> permitIds.has(m.permitId as string)));

    // receipts
    const allReceipts = await repos.transportReceipts.getAll() as unknown as Record<string, unknown>[];
    setReceipts(allReceipts.filter(r=> permitIds.has(r.permitId as string)));

    // incidents
    const allInc = await repos.transportIncidents.getAll() as unknown as Record<string, unknown>[];
    setIncidents(allInc.filter(i=> permitIds.has(i.permitId as string) || (i.movementId && Array.from(permitIds).some(pid=> pid=== (allMovs.find(mm=> mm.id===i.movementId)?.permitId as string)))));
  };

  const loadBalances = async () => {
    const map: Record<string, Awaited<ReturnType<typeof computeBalances>>> = {};
    for (const b of batches) {
      try { map[b.id] = await computeBalances(b.id); } catch {}
    }
    setBalances(map);
    if (batches[0] && !selectedBatch) setSelectedBatch(batches[0].id);
  };

  useEffect(() => { loadMasters(); loadRequests(); loadBalances(); }, [shipmentId]);

  const handleCreateRequest = async (vals: Record<string, unknown>) => {
    try {
      const r = await createTransportRequest({
        sourceGovernorateId: vals.sourceGovernorateId as string,
        destinationGovernorateId: vals.destinationGovernorateId as string,
        sourceWarehouseId: vals.sourceWarehouseId as string,
        receivingWarehouseId: vals.receivingWarehouseId as string,
        shipmentId,
        purpose: vals.purpose as string,
        requestingEmployee: vals.requestingEmployee as string,
        intendedMovementDate: vals.intendedMovementDate as string | undefined,
      });
      msgApi.success(`تم إنشاء طلب النقل ${r.requestNumber} مرتبط بهذه الشحنة`);
      setShowCreate(false); createForm.resetFields();
      await loadRequests(); onReload();
    } catch (e) { msgApi.error((e as Error).message); }
  };

  const handleAddLine = async (requestId: string, vals: Record<string, unknown>) => {
    try {
      await addRequestLine(requestId, {
        productId: vals.productId as string,
        batchId: vals.batchId as string,
        requestedQuantity: Number(vals.requestedQuantity),
        unit: (vals.unit as string) || 'unit',
      });
      msgApi.success('تمت إضافة البند — تشغيلة من هذه الشحنة');
      await loadRequests();
    } catch (e) { msgApi.error((e as Error).message); }
  };

  const handleTransition = async (requestId: string, to: TransportRequest['status']) => {
    try {
      await transitionRequest(requestId, to);
      msgApi.success(`تم الانتقال إلى ${to}`);
      await loadRequests(); await loadBalances();
    } catch (e) { msgApi.error((e as Error).message); }
  };

  const handleIssuePermit = async (requestId: string) => {
    try {
      const { permit } = await issuePermit({ requestId });
      msgApi.success(`تم إصدار التصريح ${permit.permitNumber} — QR جاهز للتحقق`);
      await loadRequests();
    } catch (e) { msgApi.error((e as Error).message); }
  };

  // filter batches for line add: only batches of this shipment
  const lineOptions = batches.map(b => ({ value: b.id, label: `${b.batchNumber} — ${productMap[b.productId] || ''} — كمية ${b.quantity} ${b.unit||''}` }));
  const productOptions = products.map(p => ({ value: p.id, label: p.nameAr }));

  return (
    <div>
      {ctx}
      <Alert
        type="info" showIcon
        message="التكامل الثنائي — الشحنة ↔ دفتر النقل"
        description="طلب النقل مرتبط بهذه الشحنة (shipmentId). إنشاء طلب من هنا يعبّئ الشحنة تلقائياً. الحجز ذري، الإرسال ليس هو التصريح، والاستلام لا يضاعف الرصيد. كل حركة موثقة بخط زمني يربط Shipment → Product → Batch → Ledger → Request → Permit → Movement → Checkpoint → Receipt."
        style={{ borderRadius: 12, marginBottom: 12 }}
      />

      {/* A — Balances for this shipment batches */}
      <Card size="small" title={<><AuditOutlined /> أرصدة تشغيلات هذه الشحنة — Available-to-Reserve / In-Transit / Received</>} style={{ borderRadius: 12, marginBottom: 12 }}>
        <Table
          dataSource={batches as unknown as Record<string, unknown>[]}
          rowKey="id"
          size="small"
          pagination={false}
          columns={[
            { title: 'التشغيلة', dataIndex: 'batchNumber', key: 'batchNumber', render: (v:string)=> <Text strong style={{ color: tokens.color.primary }}>{v}</Text> },
            { title: 'المنتج', dataIndex: 'productId', key: 'productId', render: (v:string)=> productMap[v] || v.slice(0,6) },
            { title: 'الكمية الأصلية', dataIndex: 'quantity', key: 'quantity', render: (v:number, r:Record<string,unknown>)=> `${v} ${r.unit||''}` },
            { title: 'Net Eligible', key: 'net', render: (_:unknown, r:Record<string,unknown>)=> balances[r.id as string]?.netEligible ?? '—' },
            { title: 'المتاح للحجز', key: 'atr', render: (_:unknown, r:Record<string,unknown>)=> {
              const b = balances[r.id as string];
              if (!b) return '—';
              return <Tag color={b.availableToReserve<=0?'error':'success'}>{b.availableToReserve}</Tag>;
            }},
            { title: 'محجوز نشط', key: 'res', render: (_:unknown, r:Record<string,unknown>)=> balances[r.id as string]?.activeReserved ?? '—' },
            { title: 'قيد النقل', key: 'inTransit', render: (_:unknown, r:Record<string,unknown>)=> balances[r.id as string]?.inTransit ?? '—' },
            { title: 'مستلم', key: 'received', render: (_:unknown, r:Record<string,unknown>)=> balances[r.id as string]?.received ?? '—' },
            { title: 'تفاصيل', key: 'act', render: (_:unknown, r:Record<string,unknown>)=> <Button size="small" onClick={()=> setSelectedBatch(r.id as string)}>دفتر</Button> },
          ]}
        />
        {selectedBatch && (
          <div style={{ marginTop: 12 }}>
            <Divider style={{ margin: '12px 0' }} />
            <Text strong>دفتر التشغيلة المختارة — Drill-down</Text>
            <div style={{ marginTop: 8 }}>
              <LedgerView batchId={selectedBatch} />
            </div>
          </div>
        )}
      </Card>

      {/* B — Requests linked to shipment */}
      <Space style={{ width:'100%', justifyContent:'space-between', marginBottom: 12, flexWrap:'wrap' } as never}>
        <Text strong>طلبات النقل المرتبطة بهذه الشحنة — {requests.length} طلب</Text>
        <Space>
          <Button type="primary" icon={<PlusOutlined />} onClick={()=> setShowCreate(true)}>إنشاء طلب نقل لهذه الشحنة</Button>
          <Button onClick={()=> { loadRequests(); loadBalances(); }}>تحديث</Button>
          <Link href="/transit"><Button>فتح مركز النقل</Button></Link>
        </Space>
      </Space>

      {requests.length===0 && (
        <Alert type="warning" showIcon message="لا توجد طلبات نقل لهذه الشحنة بعد" description="أنشئ طلباً من الزر أعلاه — سيتم ربطه تلقائياً برقم الشحنة وستظهر بنوده أدناه. الحقول مقيّدة بمنتجات/تشغيلات هذه الشحنة فقط." style={{ borderRadius: 12, marginBottom: 12 }} />
      )}

      {requests.map(req => {
        const lines = requestLines[req.id] || [];
        const relatedPermits = permits.filter(p=> p.requestId===req.id);
        const relatedMovs = movements.filter(m=> relatedPermits.some(pp=> pp.id===m.permitId));
        const relatedReceipts = receipts.filter(rc=> relatedPermits.some(pp=> pp.id===rc.permitId));
        const relatedIncidents = incidents.filter(ic=> relatedPermits.some(pp=> pp.id===ic.permitId));
        return (
          <Card key={req.id} size="small" title={<><SwapRightOutlined /> {req.requestNumber} — <Tag color={req.status==='DRAFT'?'default': req.status==='QUANTITY_RESERVED'?'success':'processing'}>{req.status}</Tag></>} extra={<Text type="secondary" style={{ fontSize: 11 }}>{fmtDate(req.createdAt,'ar')}</Text>} style={{ borderRadius: 12, marginBottom: 12 }}>
            <Descriptions size="small" bordered column={2}>
              <Descriptions.Item label="من">{govs.find(g=>g.id===req.sourceGovernorateId)?.nameAr} → {whs.find(w=>w.id===req.sourceWarehouseId)?.nameAr}</Descriptions.Item>
              <Descriptions.Item label="إلى">{govs.find(g=>g.id===req.destinationGovernorateId)?.nameAr} → {whs.find(w=>w.id===req.receivingWarehouseId)?.nameAr}</Descriptions.Item>
              <Descriptions.Item label="الغرض">{req.purpose || '—'}</Descriptions.Item>
              <Descriptions.Item label="الموظف">{req.requestingEmployee || '—'}</Descriptions.Item>
            </Descriptions>

            {/* lines with scoped add */}
            <div style={{ marginTop: 12 }}>
              <Text strong>بنود الطلب — {lines.length}</Text>
              <Table
                dataSource={lines as unknown as Record<string,unknown>[]}
                rowKey="id"
                size="small"
                pagination={false}
                style={{ marginTop: 8 }}
                columns={[
                  { title:'التشغيلة', dataIndex:'batchId', key:'batchId', render:(v:string)=> batchMap[v] || v.slice(0,8) },
                  { title:'المنتج', dataIndex:'productId', key:'productId', render:(v:string)=> productMap[v] || v.slice(0,8) },
                  { title:'الكمية', dataIndex:'requestedQuantity', key:'requestedQuantity', render:(v:number)=> <Tag color="blue">{v}</Tag> },
                  { title:'الوحدة', dataIndex:'unit', key:'unit' },
                  { title:'التحقق', dataIndex:'validationStatus', key:'validationStatus', render:(v:string)=> v ? <Tag color={v==='Valid'?'success': v==='Insufficient_Balance'?'error':'warning'}>{v}</Tag> : <Tag>—</Tag> },
                  { title:'التفاصيل', dataIndex:'validationDetails', key:'validationDetails', render:(v:string)=> <Text style={{ fontSize:11 }}>{v||'—'}</Text> },
                ]}
              />
              {(req.status==='DRAFT' || req.status==='RETURNED_FOR_CORRECTION') && (
                <Form layout="inline" style={{ marginTop: 12, flexWrap:'wrap', gap:8 }} onFinish={(vals)=> handleAddLine(req.id, vals)}>
                  <Form.Item name="productId" rules={[{ required:true}]}><Select placeholder="المنتج" style={{ minWidth:140 }} options={productOptions} /></Form.Item>
                  <Form.Item name="batchId" rules={[{ required:true}]}><Select placeholder="التشغيلة (من هذه الشحنة)" style={{ minWidth:160 }} options={lineOptions} /></Form.Item>
                  <Form.Item name="requestedQuantity" rules={[{ required:true}]}><InputNumber placeholder="الكمية" min={1} style={{ width:120 }} /></Form.Item>
                  <Form.Item name="unit" initialValue="unit"><Input placeholder="الوحدة" style={{ width:80 }} /></Form.Item>
                  <Button type="primary" htmlType="submit" size="small" icon={<PlusOutlined/>}>إضافة بند</Button>
                </Form>
              )}
            </div>

            {/* lifecycle actions */}
            <Space wrap style={{ marginTop: 12 }}>
              {req.status==='DRAFT' && <Button size="small" onClick={()=> handleTransition(req.id,'SUBMITTED')}>تقديم الطلب</Button>}
              {req.status==='SUBMITTED' && <Button size="small" type="primary" onClick={()=> handleTransition(req.id,'UNDER_VALIDATION')}>بدء التحقق</Button>}
              {req.status==='UNDER_VALIDATION' && <>
                <Button size="small" onClick={async()=>{ await validateRequest(req.id); await loadRequests(); msgApi.info('تم التحقق — راجع حالة البنود'); }}>تحقق الأهلية (8 فحوص)</Button>
                <Button size="small" type="primary" onClick={()=> handleTransition(req.id,'AWAITING_APPROVAL')}>إرسال للموافقة</Button>
                <Button size="small" onClick={()=> handleTransition(req.id,'RETURNED_FOR_CORRECTION')}>إرجاع للتصحيح</Button>
              </>}
              {req.status==='AWAITING_APPROVAL' && <>
                <Button size="small" type="primary" onClick={()=> handleTransition(req.id,'APPROVED')}>موافقة</Button>
                <Popconfirm title="تأكيد الرفض؟" onConfirm={()=> handleTransition(req.id,'REJECTED')}><Button size="small" danger>رفض</Button></Popconfirm>
              </>}
              {req.status==='APPROVED' && <Button size="small" type="primary" icon={<CheckCircleOutlined/>} onClick={()=> handleTransition(req.id,'QUANTITY_RESERVED')}>حجز الكمية (ذري)</Button>}
              {req.status==='QUANTITY_RESERVED' && <Button size="small" type="primary" onClick={()=> handleIssuePermit(req.id)} icon={<FileTextOutlined/>}>إصدار تصريح QR</Button>}
              {['APPROVED','QUANTITY_RESERVED','DRAFT'].includes(req.status) && req.status!=='DRAFT' && <Popconfirm title="إلغاء يفك الحجز؟" onConfirm={()=> handleTransition(req.id,'CANCELLED')}><Button size="small" danger>إلغاء</Button></Popconfirm>}
              {req.status==='DRAFT' && lines.length===0 && <Popconfirm title="إلغاء الطلب؟" onConfirm={()=> handleTransition(req.id,'CANCELLED')}><Button size="small" danger>إلغاء</Button></Popconfirm>}
            </Space>

            {req.status==='QUANTITY_RESERVED' && <Alert type="success" showIcon message="تم الحجز — التصريح لا يعني الإرسال" description="انتقل إلى التصريح/الإرسال من مركز النقل أو من الجداول أدناه — الإرسال يتطلب فحص مركبة ناجح وإعادة تحقق." style={{ marginTop:12, borderRadius:10 }} />}
            {req.status==='APPROVED' && <Alert type="info" showIcon message="تمت الموافقة — بانتظار حجز الكمية" description="الحجز ذري ويمنع ازدواج الحجز على نفس الرصيد. بدونه لا يصدر تصريح." style={{ marginTop:12, borderRadius:10 }} />}

            {/* permits/movements/receipts drill-down */}
            {(relatedPermits.length>0 || relatedMovs.length>0) && (
              <div style={{ marginTop:12 }}>
                <Divider style={{ margin:'8px 0' }} />
                <Text strong>التصاريح / الحركات / الاستلام — سلسلة التتبع</Text>
                {relatedPermits.length>0 && (
                  <Table dataSource={relatedPermits as Record<string,unknown>[]} rowKey="id" size="small" pagination={false} style={{ marginTop:8 }} title={()=> <Text type="secondary" style={{ fontSize:11 }}>التصاريح ({relatedPermits.length})</Text>} columns={[
                    { title:'رقم التصريح', dataIndex:'permitNumber', key:'permitNumber', render:(v:string)=> <Tag color="processing">{v}</Tag> },
                    { title:'الحالة', dataIndex:'status', key:'status', render:(v:string)=> <Tag color={v==='CLOSED'?'success': v==='REVOKED'?'error':'blue'}>{v}</Tag> },
                    { title:'صالح من', dataIndex:'validFrom', key:'validFrom', render:(v:string)=> fmtDate(v,'ar') },
                    { title:'ينتهي', dataIndex:'expiryAt', key:'expiryAt', render:(v:string)=> v? fmtDate(v,'ar'):'—' },
                    { title:'الإجراء', key:'act', render:(_:unknown,r:Record<string,unknown>)=> <Link href="/transit"><Button size="small">عرض QR/تنفيذ</Button></Link> },
                  ]} />
                )}
                {relatedMovs.length>0 && (
                  <Table dataSource={relatedMovs as Record<string,unknown>[]} rowKey="id" size="small" pagination={false} style={{ marginTop:8 }} title={()=> <Text type="secondary" style={{ fontSize:11 }}>الحركات المرسلة ({relatedMovs.length}) — ليست هي التصريح</Text>} columns={[
                    { title:'الحالة', dataIndex:'status', key:'status', render:(v:string)=> <Tag>{v}</Tag> },
                    { title:'تاريخ الإرسال', dataIndex:'dispatchedAt', key:'dispatchedAt', render:(v:string)=> fmtDate(v,'ar') },
                    { title:'المركبة', dataIndex:'vehicleId', key:'vehicleId', render:(v:string)=> v? v.slice(0,8):'—' },
                    { title:'الختم', dataIndex:'sealNumber', key:'sealNumber', render:(v:string)=> v||'—' },
                  ]} />
                )}
                {relatedReceipts.length>0 && (
                  <Table dataSource={relatedReceipts as Record<string,unknown>[]} rowKey="id" size="small" pagination={false} style={{ marginTop:8 }} title={()=> <Text type="secondary" style={{ fontSize:11 }}>الاستلام — لا يضاعف الرصيد ({relatedReceipts.length})</Text>} columns={[
                    { title:'الحالة', dataIndex:'status', key:'status', render:(v:string)=> <Tag color={v==='RECEIVED_CONFIRMED'?'success':'warning'}>{v}</Tag> },
                    { title:'الوصول', dataIndex:'arrivalAt', key:'arrivalAt', render:(v:string)=> fmtDate(v,'ar') },
                    { title:'المستودع', dataIndex:'destinationWarehouseId', key:'destinationWarehouseId', render:(v:string)=> whs.find(w=>w.id===v)?.nameAr || v?.slice(0,8) || '—' },
                  ]} />
                )}
                {relatedIncidents.length>0 && (
                  <Alert type="warning" showIcon message={`${relatedIncidents.length} حادث/تباين مرتبط`} description={relatedIncidents.map(i=> `${i.incidentType} — ${i.description}`).join(' | ')} style={{ marginTop:8, borderRadius:10 }} />
                )}
              </div>
            )}

            {/* Drill breadcrumb */}
            <div style={{ marginTop:12, padding:'8px 12px', background:'rgba(61,82,161,0.06)', borderRadius:8, fontSize:11, color: tokens.color.textMuted }}>
              <Text type="secondary" style={{ fontSize:11 }}>مسار التتبع: شحنة {batches[0]?.shipmentId?.slice(0,6)} → منتج → تشغيلة → طلب {req.requestNumber} → {relatedPermits.map(p=> `تصريح ${p.permitNumber}`).join(' → ')} → {relatedMovs.length? `${relatedMovs.length} حركة (فحص مركبة/نقاط تفتيش)` : 'بانتظار الإرسال'} → {relatedReceipts.length? 'تم الاستلام' : 'بانتظار الاستلام'}</Text>
            </div>
          </Card>
        );
      })}

      {/* Create modal */}
      <Modal open={showCreate} onCancel={()=> setShowCreate(false)} footer={null} title="إنشاء طلب نقل مرتبط بهذه الشحنة" width={720} destroyOnClose>
        <Alert type="info" showIcon message="الربط التلقائي" description={`سيتم حفظ shipmentId=${shipmentId} مع الطلب. المحافظات/المستودعات قابلة للضبط (PROPOSED) — لا يُخترع مسار رسمي.`} style={{ marginBottom:12, borderRadius:10 }} />
        <Form form={createForm} layout="vertical" onFinish={handleCreateRequest}>
          <Row gutter={12}>
            <Col span={12}><Form.Item name="sourceGovernorateId" label="محافظة المصدر" rules={[{required:true}]}><Select options={govs.map(g=>({value:g.id,label:`${g.nameAr} (${g.code})`}))} /></Form.Item></Col>
            <Col span={12}><Form.Item name="destinationGovernorateId" label="محافظة الوجهة" rules={[{required:true}]}><Select options={govs.map(g=>({value:g.id,label:`${g.nameAr} (${g.code})`}))} /></Form.Item></Col>
            <Col span={12}><Form.Item name="sourceWarehouseId" label="مستودع المصدر" rules={[{required:true}]}><Select options={whs.map(w=>({value:w.id,label:`${w.nameAr} (${w.code})`}))} /></Form.Item></Col>
            <Col span={12}><Form.Item name="receivingWarehouseId" label="المستودع المستلم" rules={[{required:true}]}><Select options={whs.map(w=>({value:w.id,label:`${w.nameAr} (${w.code})`}))} /></Form.Item></Col>
            <Col span={12}><Form.Item name="purpose" label="الغرض والتبرير"><Input placeholder="توزيع — توضيح السبب" /></Form.Item></Col>
            <Col span={12}><Form.Item name="requestingEmployee" label="الموظف الطالب"><Input placeholder="الاسم/القسم" /></Form.Item></Col>
            <Col span={24}><Form.Item name="intendedMovementDate" label="تاريخ الحركة المقترح"><Input type="date" /></Form.Item></Col>
          </Row>
          <Button type="primary" htmlType="submit" block>إنشاء الطلب وربطه بهذه الشحنة</Button>
        </Form>
        <Alert type="warning" showIcon message="8 فحوص أهلية عند الموافقة" description="التشغيلة يجب أن تكون إفراج نهائي، غير منتهية/محجورة، المستودع المستلم نشط، الكمية ضمن المتاح للحجز." style={{ marginTop:12, borderRadius:10 }} />
      </Modal>
    </div>
  );
}
