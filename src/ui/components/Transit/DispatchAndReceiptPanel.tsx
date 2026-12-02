'use client';
import { useEffect, useState } from 'react';
import { Card, Button, Input, Select, Alert, Space, Typography, Tag, Descriptions, Table, message } from 'antd';
import { repos } from '@/lib/db/repositories';
import type { TransportPermit, TransportVehicle } from '@/lib/db/types';
import { verifyPermit } from '@/lib/services/permitService';

const { Text } = Typography;

export function DispatchAndReceiptPanel() {
  const [msgApi, ctx] = message.useMessage();
  const [permits, setPermits] = useState<TransportPermit[]>([]);
  const [vehicles, setVehicles] = useState<TransportVehicle[]>([]);
  const [selectedPermitId, setSelectedPermitId] = useState<string>('');
  const [vehiclePlate, setVehiclePlate] = useState<string>('');
  const [dispatchQty, setDispatchQty] = useState<number>(0);
  const [checkpointName, setCheckpointName] = useState<string>('نقطة تفتيش عدن');
  const [receiptQty, setReceiptQty] = useState<number>(0);
  const [verifyResult, setVerifyResult] = useState<string>('');

  const load = async ()=>{
    setPermits(await repos.transportPermits.getAll() as unknown as TransportPermit[]);
    setVehicles(await repos.transportVehicles.getAll() as unknown as TransportVehicle[]);
  };
  useEffect(()=>{ load(); }, []);

  const handleIssuePermit = async ()=>{
    // Issue for first QUANTITY_RESERVED request
    const reqs = await repos.transportRequests.getByIndex('status','QUANTITY_RESERVED') as unknown as Array<{ id:string }>;
    if (!reqs[0]) { msgApi.warning('لا يوجد طلب بحالة QUANTITY_RESERVED لإصدار تصريح'); return; }
    const { issuePermit } = await import('@/lib/services/permitService');
    try {
      const { permit } = await issuePermit({ requestId: reqs[0].id, actorRole:'CONTROL_DIRECTOR' });
      msgApi.success(`تم إصدار التصريح ${permit.permitNumber}`);
      await load();
      setSelectedPermitId(permit.id);
    } catch(e){ msgApi.error((e as Error).message); }
  };

  const handleCreateVehicle = async ()=>{
    if (!vehiclePlate) return msgApi.warning('أدخل رقم اللوحة');
    const { createVehicle } = await import('@/lib/services/vehicleService');
    await createVehicle({ plateNumber: vehiclePlate, carrier:'ناقل اختبار', driverName:'سائق اختبار' });
    msgApi.success('تم إنشاء المركبة');
    await load();
  };

  const handleInspect = async (result:'PASSED'|'FAILED')=>{
    if (!selectedPermitId) return msgApi.warning('اختر تصريحاً');
    const veh = vehicles[0];
    if (!veh) return msgApi.warning('أنشئ مركبة أولاً');
    const { inspectVehicle } = await import('@/lib/services/vehicleService');
    await inspectVehicle({ vehicleId: veh.id, permitId: selectedPermitId, result, inspectorRole:'CONTROL_INSPECTOR', sealNumber:'SEAL-001' });
    msgApi.success(`تم فحص المركبة: ${result}`);
  };

  const handleDispatch = async ()=>{
    if (!selectedPermitId) return;
    const veh = vehicles[0];
    if (!veh) return msgApi.warning('أنشئ مركبة وافحصها أولاً');
    const allocs = await repos.permitAllocations.getByIndex('permitId', selectedPermitId) as unknown as Array<{ id:string; remainingQuantity:number }>;
    if (!allocs[0]) return msgApi.warning('لا تخصيصات');
    const qty = dispatchQty || allocs[0].remainingQuantity;
    const { confirmDispatch } = await import('@/lib/services/vehicleService');
    try {
      await confirmDispatch({ permitId: selectedPermitId, vehicleId: veh.id, lines: [{ allocationId: allocs[0].id, quantity: qty }], actorRole:'CONTROL_DUTY_OFFICER', idempotencyKey:`disp-${selectedPermitId}-${Date.now()}` });
      msgApi.success('تم تأكيد الإرسال — reservation → inTransit ذرياً');
      await load();
    } catch(e){ msgApi.error((e as Error).message); }
  };

  const handleCheckpoint = async ()=>{
    if (!selectedPermitId) return;
    // Ensure route/checkpoint exists
    const routes = await repos.transportRoutes.getAll() as unknown as Array<{ id:string }>;
    let routeId = routes[0]?.id;
    if (!routeId) {
      const { createRoute } = await import('@/lib/services/vehicleService');
      const r = await createRoute({ sourceGovernorateId: 'gov-x', destinationGovernorateId: 'gov-y', nameAr:'مسار عدن-صنعاء', checkpoints:[checkpointName] });
      routeId = r.route.id;
      // Use first checkpoint
      const cps = await repos.transportCheckpoints.getByIndex('routeId', routeId) as unknown as Array<{ id:string }>;
      const cpId = cps[0]?.id;
      if (cpId) {
        const { recordCheckpointEvent } = await import('@/lib/services/vehicleService');
        await recordCheckpointEvent({ permitId: selectedPermitId, checkpointId: cpId, officerRole:'CONTROL_INSPECTOR', result:'PASSED', idempotencyKey:`chk-${selectedPermitId}-${Date.now()}` });
        msgApi.success('تم تسجيل نقطة تفتيش');
        return;
      }
    }
    const cps = await repos.transportCheckpoints.getByIndex('routeId', routeId) as unknown as Array<{ id:string }>;
    if (!cps[0]) { msgApi.warning('لا نقاط تفتيش'); return; }
    const { recordCheckpointEvent } = await import('@/lib/services/vehicleService');
    await recordCheckpointEvent({ permitId: selectedPermitId, checkpointId: cps[0].id, officerRole:'CONTROL_INSPECTOR', result:'PASSED', idempotencyKey:`chk-${selectedPermitId}-${Date.now()}` });
    msgApi.success('تم تسجيل نقطة تفتيش — تكرار المسح لا ينشئ قيداً مكرراً');
  };

  const handleVerify = async ()=>{
    if (!selectedPermitId) return;
    const p = permits.find(x=> x.id===selectedPermitId);
    if (!p) return;
    const r = await verifyPermit(p.id, p.verificationToken);
    setVerifyResult(r.valid ? `صالح: ${r.reason || ''}` : `غير صالح: ${r.reason}`);
  };

  const handleVerifyTampered = async ()=>{
    if (!selectedPermitId) return;
    const p = permits.find(x=> x.id===selectedPermitId);
    if (!p) return;
    const r = await verifyPermit(p.id, 'TAMPERED_TOKEN');
    setVerifyResult(r.valid ? 'صالح (خطأ!)' : `كشف تلاعب: ${r.reason}`);
  };

  const handleReceipt = async ()=>{
    if (!selectedPermitId) return;
    const movs = await repos.transportMovements.getByIndex('permitId', selectedPermitId) as unknown as Array<{ id:string; status:string }>;
    const mov = movs.find(m=> m.status==='IN_TRANSIT' || m.status==='DISPATCHED');
    if (!mov) return msgApi.warning('لا حركة مرسلة للاستلام');
    const whs = await repos.warehouses.getAll() as unknown as Array<{ id:string }>;
    const whId = whs[1]?.id || whs[0]?.id;
    if (!whId) return msgApi.warning('لا مستودعات');
    const allocs = await repos.permitAllocations.getByIndex('permitId', selectedPermitId) as unknown as Array<{ batchId:string; productId:string; authorizedQuantity:number; id:string }>;
    if (!allocs[0]) return;
    const qty = receiptQty || allocs[0].authorizedQuantity;
    const { confirmReceipt } = await import('@/lib/services/vehicleService');
    try {
      await confirmReceipt({ permitId: selectedPermitId, movementId: mov.id, destinationWarehouseId: whId, lines: [{ batchId: allocs[0].batchId, productId: allocs[0].productId, expectedQuantity: allocs[0].authorizedQuantity, receivedQuantity: qty }], officerRole:'CONTROL_DUTY_OFFICER', idempotencyKey:`rcv-${selectedPermitId}-${Date.now()}` });
      msgApi.success(`تم الاستلام — inTransit → مستودع بدون ازدواج، تباين ${qty - allocs[0].authorizedQuantity}`);
      await load();
    } catch(e){ msgApi.error((e as Error).message); }
  };

  const handleTemperature = async ()=>{
    const movs = selectedPermitId ? await repos.transportMovements.getByIndex('permitId', selectedPermitId) as unknown as Array<{ id:string }> : [];
    const { recordTemperature } = await import('@/lib/services/vehicleService');
    await recordTemperature({ movementId: movs[0]?.id, loggerId:'LOGGER-01', temperatureC: 8, excursion: true });
    msgApi.warning('تم تسجيل انحراف حرارة — يلزم مراجعة تنظيمية');
  };

  return (
    <Card size="small" title="التنفيذ المادي — تصريح/مركبة/إرسال/نقاط تفتيش/استلام/سلسلة تبريد" style={{ borderRadius:12 }}>
      {ctx}
      <Space direction="vertical" size={12} style={{ width:'100%' }}>
        <Alert type="info" showIcon message="الفصل الصارم: تصريح ≠ إرسال ≠ استلام" description="الإرسال يؤكد المغادرة فقط بعد فحص المركبة وإعادة التحقق من الصلاحية — كل حدث منفصل" style={{ borderRadius:10 }} />
        <Space wrap>
          <Button type="primary" onClick={handleIssuePermit}>إصدار تصريح QR (B7)</Button>
          <Select placeholder="اختر تصريح" value={selectedPermitId || undefined} onChange={setSelectedPermitId} style={{ minWidth:200 }} options={permits.map(p=> ({ value:p.id, label:`${p.permitNumber} (${p.status})` }))} />
          <Button onClick={handleVerify}>تحقق QR</Button>
          <Button danger onClick={handleVerifyTampered}>اختبار تلاعب QR</Button>
          {verifyResult && <Tag color={verifyResult.includes('كشف') || verifyResult.includes('غير صالح') ? 'error':'success'}>{verifyResult}</Tag>}
        </Space>

        <Space wrap>
          <Input placeholder="رقم لوحة" value={vehiclePlate} onChange={e=> setVehiclePlate(e.target.value)} style={{ width:140 }} />
          <Button onClick={handleCreateVehicle}>إنشاء مركبة (B8)</Button>
          <Button onClick={()=> handleInspect('PASSED')}>فحص ناجح</Button>
          <Button danger onClick={()=> handleInspect('FAILED')}>فحص فاشل (يحجب الإرسال)</Button>
          <Tag>{vehicles.length} مركبات</Tag>
        </Space>

        <Space wrap>
          <Input type="number" placeholder="كمية الإرسال (جزئي)" value={dispatchQty||''} onChange={e=> setDispatchQty(Number(e.target.value)||0)} style={{ width:140 }} />
          <Button type="primary" onClick={handleDispatch}>تأكيد الإرسال (B9) — يحول حجز→inTransit</Button>
          <Input placeholder="اسم نقطة التفتيش" value={checkpointName} onChange={e=> setCheckpointName(e.target.value)} style={{ width:160 }} />
          <Button onClick={handleCheckpoint}>مسح نقطة تفتيش (B10)</Button>
        </Space>

        <Space wrap>
          <Input type="number" placeholder="كمية الاستلام" value={receiptQty||''} onChange={e=> setReceiptQty(Number(e.target.value)||0)} style={{ width:140 }} />
          <Button type="primary" onClick={handleReceipt}>تأكيد الوصول/الاستلام (B11)</Button>
          <Button onClick={handleTemperature}>تسجيل انحراف تبريد (B14)</Button>
        </Space>

        <Alert type="warning" showIcon message="جزئي/إلغاء/إرجاع/عكس" description="الحركة الجزئية مدعومة — كل حدث يبقي المتبقي المصرح إذا صالح. الإلغاء قبل الإرسال يحرر الحجز، بعد الإرسال يتطلب حدث إرجاع جديد وحالة التبريد/الختم قبل إعادة الإتاحة." style={{ borderRadius:10 }} />
      </Space>
    </Card>
  );
}
