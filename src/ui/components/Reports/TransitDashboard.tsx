'use client';
import { useEffect, useState } from 'react';
import { Card, Row, Col, Statistic, Table, Button, Alert, Typography, Space, Tag, Tabs, Descriptions, Timeline } from 'antd';
import { SwapRightOutlined, DownloadOutlined, FileExcelOutlined, FilePdfOutlined, SafetyCertificateOutlined, WarningOutlined, EnvironmentOutlined, AuditOutlined } from '@ant-design/icons';
import { tokens } from '@/ui/theme/tokens';
import { getTransitReportBundle, getOcrBenchmarkReport, getLedgerReconciliationReport } from '@/lib/services/transitReportService';
import { exportTransitExcel, exportTransitPdf, exportReconciliationPdf, exportOcrBenchmarkPdf } from '@/lib/utils/exporters';
import { SimpleBar } from '@/ui/components/SimpleBar';
import { fmtDate } from '@/lib/utils/formatters';
import Link from 'next/link';

const { Text, Title } = Typography;

export function TransitDashboard() {
  const [bundle, setBundle] = useState<Awaited<ReturnType<typeof getTransitReportBundle>> | null>(null);
  const [recon, setRecon] = useState<Awaited<ReturnType<typeof getLedgerReconciliationReport>> | null>(null);
  const [ocr, setOcr] = useState<ReturnType<typeof getOcrBenchmarkReport> | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    const [b, r] = await Promise.all([getTransitReportBundle(), getLedgerReconciliationReport()]);
    setBundle(b); setRecon(r); setOcr(getOcrBenchmarkReport());
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  if (loading || !bundle || !recon || !ocr) return <Card style={{ marginTop:12, borderRadius:12 }}><Text>تحميل لوحة النقل...</Text></Card>;

  return (
    <div>
      <Card style={{ marginTop:12, borderRadius:12 }}>
        <Space wrap>
          <Button type="primary" icon={<FileExcelOutlined/>} onClick={()=> exportTransitExcel(bundle as unknown as never)}>تصدير Transit Excel</Button>
          <Button icon={<FilePdfOutlined/>} onClick={()=> exportTransitPdf(bundle as unknown as never)}>تصدير Transit PDF</Button>
          <Button icon={<AuditOutlined/>} onClick={()=> exportReconciliationPdf(recon as unknown as never)}>تصدير تقرير المواءمة PDF</Button>
          <Button icon={<WarningOutlined/>} onClick={()=> exportOcrBenchmarkPdf(ocr as unknown as never)}>تصدير تقرير OCR Benchmark PDF</Button>
          <Button onClick={load}>تحديث</Button>
        </Space>
        <Alert type="warning" showIcon message="تمييز محكم للمصطلحات" description="Requested ≠ Authorized ≠ Dispatched ≠ Checkpointed ≠ Received — كل قيمة منفصلة في KPIs. In-Transit ↔ Received انتقال ذري بدون ازدواج رصيد." style={{ marginTop:12, borderRadius:10 }} />
      </Card>

      {/* KPIs — B17 dashboard */}
      <Row gutter={[16,16]} style={{ marginTop:12 }}>
        <Col xs={12} md={6}><Card style={{ borderRadius:12 }}><Statistic title="إجمالي طلبات النقل" value={bundle.kpi.requestsTotal} prefix={<SwapRightOutlined/>} /></Card></Col>
        <Col xs={12} md={6}><Card style={{ borderRadius:12 }}><Statistic title="بانتظار الموافقة" value={bundle.kpi.requestsAwaitingApproval} valueStyle={{ color: tokens.color.warning }} /></Card></Col>
        <Col xs={12} md={6}><Card style={{ borderRadius:12 }}><Statistic title="تصاريح صادرة" value={bundle.kpi.permitsIssued} valueStyle={{ color: '#1677ff' }} /></Card></Col>
        <Col xs={12} md={6}><Card style={{ borderRadius:12 }}><Statistic title="تصاريح غير مرسلة" value={bundle.kpi.permitsNotDispatched} valueStyle={{ color: tokens.color.warning }} /></Card></Col>
        <Col xs={12} md={6}><Card style={{ borderRadius:12 }}><Statistic title="قيد النقل" value={bundle.kpi.movementsInTransit} valueStyle={{ color: '#1677ff' }} /></Card></Col>
        <Col xs={12} md={6}><Card style={{ borderRadius:12 }}><Statistic title="بانتظار الاستلام" value={bundle.kpi.movementsAwaitingReceipt} valueStyle={{ color: tokens.color.warning }} /></Card></Col>
        <Col xs={12} md={6}><Card style={{ borderRadius:12 }}><Statistic title="مكتملة" value={bundle.kpi.movementsCompleted} valueStyle={{ color: tokens.color.success }} /></Card></Col>
        <Col xs={12} md={6}><Card style={{ borderRadius:12 }}><Statistic title="الكمية المحجوزة نشطة" value={bundle.kpi.activeReservedQty} /></Card></Col>
        <Col xs={12} md={6}><Card style={{ borderRadius:12 }}><Statistic title="المطلوبة / المصرحة / المرسلة / المستلمة" value={`${bundle.kpi.totalRequestedQty} / ${bundle.kpi.totalAuthorizedQty} / ${bundle.kpi.totalDispatchedQty} / ${bundle.kpi.totalReceivedQty}`} valueStyle={{ fontSize: 16 }} /></Card></Col>
        <Col xs={12} md={6}><Card style={{ borderRadius:12 }}><Statistic title="تباين الاستلام" value={bundle.kpi.totalVariance} valueStyle={{ color: bundle.kpi.totalVariance!==0? tokens.color.error: tokens.color.success }} /></Card></Col>
        <Col xs={12} md={6}><Card style={{ borderRadius:12 }}><Statistic title="أحداث نقاط تفتيش" value={bundle.kpi.checkpointEvents} /></Card></Col>
        <Col xs={12} md={6}><Card style={{ borderRadius:12 }}><Statistic title="الحوادث" value={bundle.kpi.incidentsTotal} valueStyle={{ color: bundle.kpi.incidentsTotal? tokens.color.error: undefined }} /></Card></Col>
        <Col xs={12} md={6}><Card style={{ borderRadius:12 }}><Statistic title="نقص / زيادة / ختم / حرارة" value={`${bundle.kpi.shortage}/${bundle.kpi.excess}/${bundle.kpi.sealMismatch}/${bundle.kpi.tempExcursion}`} /></Card></Col>
        <Col xs={12} md={6}><Card style={{ borderRadius:12 }}><Statistic title="منتهية / ملغاة" value={`${bundle.kpi.permitsExpired} / ${bundle.kpi.permitsCancelled}`} /></Card></Col>
        <Col xs={12} md={6}><Card style={{ borderRadius:12 }}><Statistic title="تشغيلات لها دفتر" value={bundle.kpi.totalBatchesWithLedger} /></Card></Col>
      </Row>

      <Row gutter={[16,16]} style={{ marginTop:12 }}>
        <Col xs={24} md={8}><Card title="طلبات حسب الحالة" style={{ borderRadius:12 }}><SimpleBar data={bundle.breakdowns.requestsByStatus} /></Card></Col>
        <Col xs={24} md={8}><Card title="تصاريح حسب الحالة" style={{ borderRadius:12 }}><SimpleBar data={bundle.breakdowns.permitsByStatus} color="#1677ff" /></Card></Col>
        <Col xs={24} md={8}><Card title="حركات حسب الحالة" style={{ borderRadius:12 }}><SimpleBar data={bundle.breakdowns.movementsByStatus} color="#722ed1" /></Card></Col>
        <Col xs={24} md={8}><Card title="الحوادث حسب النوع" style={{ borderRadius:12 }}><SimpleBar data={bundle.breakdowns.incidentsByType} color={tokens.color.error} /></Card></Col>
        <Col xs={24} md={8}><Card title="نقاط تفتيش حسب النتيجة" style={{ borderRadius:12 }}><SimpleBar data={bundle.breakdowns.checkpointByResult} color={tokens.color.success} /></Card></Col>
        <Col xs={24} md={8}><Card title="تحويلات مستودع→مستودع (كمية)" style={{ borderRadius:12 }}><SimpleBar data={bundle.breakdowns.transfers} color="#1677ff" /></Card></Col>
      </Row>

      {/* Detailed tables per B17 */}
      <Tabs
        style={{ marginTop:12 }}
        items={[
          {
            key:'reqs', label:`الطلبات (${bundle.tables.requests.length})`, children: (
              <Card style={{ borderRadius:12 }}>
                <Table dataSource={bundle.tables.requests as unknown as Record<string,unknown>[]} rowKey="id" size="small" pagination={{ pageSize: 10 }} scroll={{ x: 800 }} columns={[
                  { title:'رقم الطلب', dataIndex:'requestNumber', key:'requestNumber', render:(v:string,r:Record<string,unknown>)=> <Text strong>{v}</Text> },
                  { title:'الشحنة المرتبطة', dataIndex:'shipmentId', key:'shipmentId', render:(v:string)=> v ? <Link href={`/shipments/${v}`}><Tag color="processing">{v.slice(0,8)}</Tag></Link> : <Tag>— بلا ربط</Tag> },
                  { title:'الحالة', dataIndex:'status', key:'status', render:(v:string)=> <Tag>{v}</Tag> },
                  { title:'من→إلى', key:'route', render:(_:unknown,r:Record<string,unknown>)=> `${String(r.sourceWarehouseId).slice(0,6)}→${String(r.receivingWarehouseId).slice(0,6)}` },
                  { title:'التاريخ', dataIndex:'createdAt', key:'createdAt', render:(v:string)=> fmtDate(v,'ar') },
                ]} />
              </Card>
            )
          },
          {
            key:'ledger', label:`دفتر التشغيلات (${bundle.tables.ledgerEntries.length} قيد)`, children: (
              <Card style={{ borderRadius:12 }}>
                <Alert type="info" showIcon message="دفتر غير قابل للتعديل" description="Entries are immutable, hash-chained, idempotent — correction via linked REVERSAL only. Available-to-Reserve = NetEligible − Dispatched − ActiveReservations" style={{ marginBottom:12, borderRadius:10 }} />
                <Table dataSource={bundle.tables.ledgerEntries.slice(0,100) as unknown as Record<string,unknown>[]} rowKey="id" size="small" pagination={{ pageSize: 10 }} scroll={{ x: 1000 }} columns={[
                  { title:'التشغيلة', dataIndex:'batchId', key:'batchId', render:(v:string)=> v.slice(0,8) },
                  { title:'النوع', dataIndex:'entryType', key:'entryType', render:(v:string)=> <Tag color={v==='FINAL_RELEASE'?'success': v==='DISPATCHED'?'processing': v==='REVERSAL'?'warning':'default'}>{v}</Tag> },
                  { title:'Δ الكمية', dataIndex:'quantityDelta', key:'quantityDelta', render:(v:number)=> <Text style={{ color: v>0? tokens.color.success: tokens.color.error }}>{v}</Text> },
                  { title:'idempotency', dataIndex:'idempotencyKey', key:'idempotencyKey', render:(v:string)=> <Text code style={{ fontSize:10 }}>{v.slice(0,12)}...</Text> },
                  { title:'التاريخ', dataIndex:'occurredAt', key:'occurredAt', render:(v:string)=> fmtDate(v,'ar') },
                  { title:'hash', dataIndex:'hash', key:'hash', render:(v:string)=> <Text code style={{ fontSize:10 }}>{v?.slice(0,8)}</Text> },
                ]} />
                <Card size="small" title={`ملخص أرصدة التشغيلات — ${bundle.tables.batchLedgerSummary.length} تشغيلة`} style={{ marginTop:12, borderRadius:10 }}>
                  <Table dataSource={bundle.tables.batchLedgerSummary.slice(0,50) as unknown as Record<string,unknown>[]} rowKey="batchId" size="small" pagination={{ pageSize:10 }} scroll={{ x: 1100 }} columns={[
                    { title:'التشغيلة', dataIndex:'batchNumber', key:'batchNumber', render:(v:string)=> <Text strong>{v}</Text> },
                    { title:'Net Eligible', dataIndex:'netEligible', key:'netEligible' },
                    { title:'متاح للحجز', dataIndex:'availableToReserve', key:'availableToReserve', render:(v:number)=> <Tag color={v<=0?'error':'success'}>{v}</Tag> },
                    { title:'محجوز', dataIndex:'activeReserved', key:'activeReserved' },
                    { title:'مرسل', dataIndex:'previouslyDispatched', key:'previouslyDispatched' },
                    { title:'قيد النقل', dataIndex:'inTransit', key:'inTransit' },
                    { title:'مستلم', dataIndex:'received', key:'received' },
                    { title:'المواءمة', dataIndex:'reconciled', key:'reconciled', render:(v:boolean)=> v? <Tag color="success">مطابق</Tag>: <Tag color="warning">تباين</Tag> },
                  ]} />
                </Card>
              </Card>
            )
          },
          {
            key:'permits', label:`التصاريح والمدة`, children: (
              <Card style={{ borderRadius:12 }}>
                <Table dataSource={bundle.tables.permits as unknown as Record<string,unknown>[]} rowKey="id" size="small" pagination={{ pageSize:10 }} scroll={{ x:900 }} columns={[
                  { title:'رقم التصريح', dataIndex:'permitNumber', key:'permitNumber', render:(v:string)=> <Tag color="processing">{v}</Tag> },
                  { title:'الطلب', dataIndex:'requestId', key:'requestId', render:(v:string)=> v.slice(0,8) },
                  { title:'الحالة', dataIndex:'status', key:'status', render:(v:string)=> <Tag color={v==='ISSUED'?'blue': v==='CLOSED'?'success': v==='EXPIRED'?'error':'default'}>{v}</Tag> },
                  { title:'صالح من', dataIndex:'validFrom', key:'validFrom', render:(v:string)=> fmtDate(v,'ar') },
                  { title:'ينتهي', dataIndex:'expiryAt', key:'expiryAt', render:(v:string)=> v? fmtDate(v,'ar'):'—' },
                ]} />
                <Descriptions size="small" bordered style={{ marginTop:12 }}>
                  <Descriptions.Item label="متوسط مدة النقل">تحسب لاحقاً من dispatchedAt → arrivalAt</Descriptions.Item>
                  <Descriptions.Item label="التأخيرات">تُحسب من الفارق عن intendedMovementDate</Descriptions.Item>
                  <Descriptions.Item label="مدة نقطة التفتيش"> scannedAt متتالية</Descriptions.Item>
                </Descriptions>
              </Card>
            )
          },
          {
            key:'receipts', label:`الاستلام والتباين`, children: (
              <Card style={{ borderRadius:12 }}>
                <Table dataSource={bundle.tables.receipts as unknown as Record<string,unknown>[]} rowKey="id" size="small" pagination={{ pageSize:10 }} columns={[
                  { title:'التصريح', dataIndex:'permitId', key:'permitId', render:(v:string)=> v.slice(0,8) },
                  { title:'الحركة', dataIndex:'movementId', key:'movementId', render:(v:string)=> v.slice(0,8) },
                  { title:'الحالة', dataIndex:'status', key:'status', render:(v:string)=> <Tag color={v==='RECEIVED_CONFIRMED'?'success':'warning'}>{v}</Tag> },
                  { title:'الوصول', dataIndex:'arrivalAt', key:'arrivalAt', render:(v:string)=> fmtDate(v,'ar') },
                ]} />
                <Table dataSource={bundle.tables.receiptLines as unknown as Record<string,unknown>[]} rowKey="id" size="small" pagination={{ pageSize:10 }} style={{ marginTop:12 }} columns={[
                  { title:'التشغيلة', dataIndex:'batchId', key:'batchId', render:(v:string)=> v.slice(0,8) },
                  { title:'متوقع', dataIndex:'expectedQuantity', key:'expectedQuantity' },
                  { title:'مستلم', dataIndex:'receivedQuantity', key:'receivedQuantity' },
                  { title:'التباين', dataIndex:'variance', key:'variance', render:(v:number)=> <Tag color={v===0?'success': v<0?'error':'warning'}>{v>0?`+${v}`:v}</Tag> },
                  { title:'ختم', dataIndex:'sealMismatch', key:'sealMismatch', render:(v:boolean)=> v? <Tag color="error">تباين ختم</Tag>: <Tag color="success">سليم</Tag> },
                  { title:'حرارة', dataIndex:'temperatureExcursion', key:'temperatureExcursion', render:(v:boolean)=> v? <Tag color="error">انحراف حرارة</Tag>: <Text type="secondary">—</Text> },
                ]} />
              </Card>
            )
          },
          {
            key:'incidents', label:`الحوادث والإرجاع`, children: (
              <Card style={{ borderRadius:12 }}>
                <Table dataSource={bundle.tables.incidents as unknown as Record<string,unknown>[]} rowKey="id" size="small" pagination={{ pageSize:10 }} columns={[
                  { title:'النوع', dataIndex:'incidentType', key:'incidentType', render:(v:string)=> <Tag color="error">{v}</Tag> },
                  { title:'الوصف', dataIndex:'description', key:'description', ellipsis:true, render:(v:string)=> <Text style={{ fontSize:11 }}>{v}</Text> },
                  { title:'الحركة', dataIndex:'movementId', key:'movementId', render:(v:string)=> v? v.slice(0,8):'—' },
                  { title:'التاريخ', dataIndex:'reportedAt', key:'reportedAt', render:(v:string)=> fmtDate(v,'ar') },
                ]} />
                <Alert type="info" showIcon message="الإرجاع والإلغاء" description="قبل الإرسال: فك الحجز مباشر. بعد الإرسال: لا تعديل للقيود — إرجاع بقيد جديد + تقييم حالة/حرارة قبل إعادة الإتاحة." style={{ marginTop:12, borderRadius:10 }} />
              </Card>
            )
          },
          {
            key:'coldchain', label:`سلسلة التبريد`, children: (
              <Card style={{ borderRadius:12 }}>
                <Alert type="warning" showIcon message="حدود خاصة بالمنتج" description="لا يوجد حد عام — كل منتج له tempMinC/tempMaxC. الانحراف يرفع حادث TEMPERATURE_EXCURSION ويتطلب مراجعة منظمة." style={{ marginBottom:12, borderRadius:10 }} />
                <Table dataSource={bundle.tables.receiptLines.filter(r=> (r as unknown as {temperatureExcursion:boolean}).temperatureExcursion) as unknown as Record<string,unknown>[]} rowKey="id" size="small" columns={[
                  { title:'التشغيلة', dataIndex:'batchId', key:'batchId', render:(v:string)=> v.slice(0,8) },
                  { title:'انحراف حرارة', dataIndex:'temperatureExcursion', key:'temperatureExcursion', render:()=> <Tag color="error">انحراف</Tag> },
                ]} locale={{ emptyText:'لا انحرافات مسجلة' }} />
                <Table dataSource={bundle.tables.checkpointEvents as unknown as Record<string,unknown>[]} rowKey="id" size="small" pagination={{ pageSize:10 }} style={{ marginTop:12 }} title={()=> <Text type="secondary">سجل نقاط التفتيش — تكرار المسح لا يضاعف القيود (idempotency)</Text>} columns={[
                  { title:'نقطة التفتيش', dataIndex:'checkpointId', key:'checkpointId', render:(v:string)=> v.slice(0,8) },
                  { title:'التصريح', dataIndex:'permitId', key:'permitId', render:(v:string)=> v.slice(0,8) },
                  { title:'النتيجة', dataIndex:'verificationResult', key:'verificationResult', render:(v:string)=> <Tag color={v==='PASSED'?'success': v==='FAILED'?'error':'warning'}>{v}</Tag> },
                  { title:'الختم', dataIndex:'sealCondition', key:'sealCondition', render:(v:string)=> v||'—' },
                  { title:'محلي/متزامن', dataIndex:'isLocallyCaptured', key:'isLocallyCaptured', render:(v:boolean)=> v? <Tag color="warning">محلي غير متزامن</Tag>: <Tag color="success">متحقق</Tag> },
                  { title:'التاريخ', dataIndex:'scannedAt', key:'scannedAt', render:(v:string)=> fmtDate(v,'ar') },
                ]} />
              </Card>
            )
          },
          {
            key:'recon', label:`المواءمة`, children: (
              <Card style={{ borderRadius:12 }}>
                <Descriptions bordered size="small" column={3}>
                  <Descriptions.Item label="إجمالي التشغيلات">{recon.summary.totalBatches}</Descriptions.Item>
                  <Descriptions.Item label="مطابقة"><Tag color="success">{recon.summary.okCount}</Tag></Descriptions.Item>
                  <Descriptions.Item label="متباينة"><Tag color={recon.summary.mismatchCount? 'error':'success'}>{recon.summary.mismatchCount}</Tag></Descriptions.Item>
                  <Descriptions.Item label="تاريخ التقرير">{fmtDate(recon.generatedAt,'ar')}</Descriptions.Item>
                  <Descriptions.Item label="الملاحظة" span={2}>{recon.note}</Descriptions.Item>
                </Descriptions>
                <Table dataSource={recon.rows as unknown as Record<string,unknown>[]} rowKey="batchId" size="small" pagination={{ pageSize:10 }} scroll={{ x: 1200 }} style={{ marginTop:12 }} columns={[
                  { title:'التشغيلة', dataIndex:'batchNumber', key:'batchNumber', render:(v:string)=> <Text strong>{v}</Text> },
                  { title:'صافي المؤهل (محسوب)', dataIndex:'computedNetEligible', key:'computedNetEligible' },
                  { title:'متاح للحجز (محسوب)', dataIndex:'computedAvailableToReserve', key:'computedAvailableToReserve' },
                  { title:'قيد النقل', dataIndex:'computedInTransit', key:'computedInTransit' },
                  { title:'مستلم', dataIndex:'computedReceived', key:'computedReceived' },
                  { title:'المواءمة', dataIndex:'reconciled', key:'reconciled', render:(v:string)=> <Tag color={v==='✓'?'success':'error'}>{v}</Tag> },
                  { title:'التباينات', dataIndex:'mismatches', key:'mismatches', render:(v:string)=> <Text style={{ fontSize:11 }}>{v}</Text> },
                ]} />
              </Card>
            )
          },
          {
            key:'ocr', label:`OCR Benchmark`, children: (
              <Card style={{ borderRadius:12 }}>
                <Descriptions bordered size="small" column={1}>
                  <Descriptions.Item label="الهدف">{ocr.target.fieldExactMatch*100}% — {ocr.target.note}</Descriptions.Item>
                  <Descriptions.Item label="التحذير">{ocr.metrics.disclaimer}</Descriptions.Item>
                  <Descriptions.Item label="التعريفات">CER: {ocr.metrics.cerDefinition} | WER: {ocr.metrics.werDefinition} | Field: {ocr.metrics.fieldExactMatchDefinition}</Descriptions.Item>
                  <Descriptions.Item label="التقسيم المطلوب">{ocr.breakdownRequired.join(' | ')}</Descriptions.Item>
                  <Descriptions.Item label="الحالة الحالية">قياس: {ocr.currentStatus.measured? 'تم':'لم يتم بعد'} — المحركات: {ocr.currentStatus.engines.join(', ')}</Descriptions.Item>
                  <Descriptions.Item label="الضوابط">{ocr.currentStatus.guardrails.join(' | ')}</Descriptions.Item>
                </Descriptions>
                <Divider style={{ margin:'12px 0' }}><Text type="secondary">كيفية القياس</Text></Divider>
                <Timeline items={ocr.howToMeasure.map((s,i)=> ({ color:'blue', children: <Text style={{ fontSize:12 }}>{s}</Text> }))} />
                <Alert type="info" showIcon message={`المسار المقترح للبيانات: ${ocr.recommendedDataset}`} style={{ marginTop:12, borderRadius:10 }} />
                <Alert type="warning" showIcon message={ocr.security} style={{ marginTop:8, borderRadius:10 }} />
              </Card>
            )
          },
        ]}
      />
    </div>
  );
}

function Divider({ children, style }: { children?: React.ReactNode; style?: React.CSSProperties }) {
  return <div style={{ display:'flex', alignItems:'center', gap:8, ...style }}><div style={{ flex:1, height:1, background:'rgba(0,0,0,0.08)' }} />{children?<Text type="secondary" style={{ fontSize:11 }}>{children}</Text>:null}<div style={{ flex:1, height:1, background:'rgba(0,0,0,0.08)' }} /></div>;
}
