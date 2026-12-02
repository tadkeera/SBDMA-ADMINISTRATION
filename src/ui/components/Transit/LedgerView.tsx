'use client';
import { useEffect, useState } from 'react';
import { Card, Table, Tag, Typography, Space, Alert, Button, Statistic, Row, Col } from 'antd';
import { computeBalances, getLedgerForBatch, reconcileBatch, rebuildProjection } from '@/lib/services/ledgerService';
import type { BatchLedgerEntry, BatchBalanceProjection } from '@/lib/db/types';

const { Text, Title } = Typography;

export function LedgerView({ batchId }: { batchId: string }) {
  const [balances, setBalances] = useState<Awaited<ReturnType<typeof computeBalances>> | null>(null);
  const [entries, setEntries] = useState<BatchLedgerEntry[]>([]);
  const [reconcile, setReconcile] = useState<Awaited<ReturnType<typeof reconcileBatch>> | null>(null);

  const load = async ()=>{
    setBalances(await computeBalances(batchId));
    setEntries(await getLedgerForBatch(batchId));
    setReconcile(await reconcileBatch(batchId));
  };
  useEffect(()=>{ load(); }, [batchId]);

  if (!balances) return <Text>تحميل...</Text>;

  return (
    <Space direction="vertical" size={12} style={{ width:'100%' }}>
      <Alert type="info" showIcon message="دفتر الأستاذ غير قابل للتغيير — كل قيد محفوظ بسلسلة هاش ولا يمكن تعديله، التصحيح بقيد عكسي فقط" style={{ borderRadius:10 }} />
      <Card size="small" title={`الأرصدة — ${batchId}`}>
        <Row gutter={[12,12]}>
          <Col span={6}><Statistic title="Final Released" value={balances.finalReleased} valueStyle={{ color:'#1677ff' }} /></Col>
          <Col span={6}><Statistic title="Lab Samples" value={balances.labSamples} valueStyle={{ color:'#722ed1' }} /></Col>
          <Col span={6}><Statistic title="Destroyed" value={balances.destroyed} valueStyle={{ color:'#cf1322' }} /></Col>
          <Col span={6}><Statistic title="Re-exported" value={balances.reExported} /></Col>
          <Col span={6}><Statistic title="Net Eligible = Final - Samples - Destroyed - Re-exported" value={balances.netEligible} valueStyle={{ color:'#389e0d', fontWeight:700 }} /></Col>
          <Col span={6}><Statistic title="Previously Dispatched" value={balances.previouslyDispatched} /></Col>
          <Col span={6}><Statistic title="Active Reserved" value={balances.activeReserved} valueStyle={{ color:'#fa8c16' }} /></Col>
          <Col span={6}><Statistic title="Available-to-Reserve = Net - Dispatched - Reserved" value={balances.availableToReserve} valueStyle={{ color: balances.availableToReserve<0 ? '#cf1322':'#389e0d', fontWeight:700 }} /></Col>
          <Col span={6}><Statistic title="In-Transit" value={balances.inTransit} /></Col>
          <Col span={6}><Statistic title="Received" value={balances.received} /></Col>
        </Row>
        <Text type="secondary" style={{ fontSize:11, display:'block', marginTop:8 }}>
          الصيغ: NetEligible = FinalReleased − LabSamples − Destroyed − Re-exported &nbsp; | &nbsp; AvailableToReserve = NetEligible − PreviouslyDispatched − ActiveReservations
        </Text>
        <Space style={{ marginTop:8 }}>
          <Button size="small" onClick={async ()=>{ await rebuildProjection(batchId); await load(); }}>إعادة بناء الإسقاط</Button>
          <Tag color={reconcile?.ok ? 'success':'warning'}>المواءمة: {reconcile?.ok ? 'مطابقة' : reconcile?.mismatches.join(' | ') || 'لا إسقاط'}</Tag>
        </Space>
      </Card>

      <Card size="small" title={`كشف القيود — ${entries.length} قيد`} extra={<Text type="secondary" style={{ fontSize:11 }}>ترتيب زمني ثابت — لا تعديل</Text>}>
        <Table
          dataSource={entries as unknown as Record<string,unknown>[]}
          rowKey="id"
          size="small"
          pagination={false}
          columns={[
            { title:'التاريخ', dataIndex:'occurredAt', key:'occurredAt', width:140, render:(v:string)=> new Date(v).toLocaleString('ar-EG') },
            { title:'النوع', dataIndex:'entryType', key:'entryType', width:140, render:(v:string)=> <Tag color={v==='FINAL_RELEASE'?'success': v==='DISPATCHED'?'processing':'default'}>{v}</Tag> },
            { title:'الكمية Δ', dataIndex:'quantityDelta', key:'quantityDelta', width:100, render:(v:number)=> <Text strong style={{ color: v>0 ? '#389e0d':'#cf1322' }}>{v>0?`+${v}`:v}</Text> },
            { title:'المرجع', dataIndex:'referenceId', key:'referenceId', width:120, render:(v:string)=> v ? v.slice(0,8) : '—' },
            { title:'idempotency', dataIndex:'idempotencyKey', key:'idempotencyKey', width:160, render:(v:string)=> <Text code style={{ fontSize:10 }}>{v.slice(0,16)}...</Text> },
            { title:'hash', dataIndex:'hash', key:'hash', width:100, render:(v:string)=> <Text code style={{ fontSize:10 }}>{v?.slice(0,8)}</Text> },
            { title:'ملاحظات', dataIndex:'notes', key:'notes', render:(v:string)=> <Text style={{ fontSize:11 }}>{v||'—'}</Text> },
          ]}
        />
      </Card>
    </Space>
  );
}
