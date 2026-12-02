'use client';
import { useEffect, useState } from 'react';
import { Card, Table, Tag, Button, Alert, Space, Typography, Progress, Collapse, Badge, Tooltip, Descriptions, message } from 'antd';
import { ExperimentOutlined, CheckCircleOutlined, WarningOutlined, CloseCircleOutlined, ReloadOutlined, FileSearchOutlined, SafetyOutlined } from '@ant-design/icons';
import { processFileExtraction, getExtractionResult, getFilePages, getExtractionFields, getCsvRows } from '@/lib/services/extractionService';
import { AiExtractorPanel } from './AiExtractorPanel';
import type { ExtractionResult, FilePage, ExtractionField, FileCsvRow } from '@/lib/db/types';

const { Text, Paragraph } = Typography;

function confidenceColor(c:number): string {
  if (c >= 85) return 'success';
  if (c >= 75) return 'warning';
  return 'error';
}

export function ExtractionPanel({ fileId, fileFormat }: { fileId:string; fileFormat:string; }) {
  const [msgApi, ctx] = message.useMessage();
  const [result, setResult] = useState<ExtractionResult | null>(null);
  const [pages, setPages] = useState<FilePage[]>([]);
  const [fields, setFields] = useState<ExtractionField[]>([]);
  const [csvRows, setCsvRows] = useState<FileCsvRow[]>([]);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);

  const load = async () => {
    try {
      const r = await getExtractionResult(fileId);
      setResult(r || null);
      if (r) {
        setPages(await getFilePages(fileId));
        setFields(await getExtractionFields(fileId));
        if (fileFormat==='CSV') setCsvRows(await getCsvRows(fileId));
      }
    } catch {}
  };
  useEffect(()=>{ load(); }, [fileId]);

  const handleExtract = async () => {
    setProcessing(true); setProgress(10);
    try {
      await processFileExtraction(fileId, {
        onProgress: (p,total,stage)=> setProgress(Math.round((p/total)*90)+10),
      });
      msgApi.success('اكتمل الاستخراج');
      await load();
    } catch(e){ msgApi.error((e as Error).message); }
    finally { setProcessing(false); setProgress(100); }
  };

  const total = result?.totalFields ?? fields.length;
  const low = result?.lowConfidenceCount ?? fields.filter(f=> f.status==='LOW_CONFIDENCE').length;
  const conflicts = result?.conflictCount ?? fields.filter(f=> f.status==='CONFLICT').length;

  return (
    <Card size="small" title={<><ExperimentOutlined style={{ marginInlineEnd:8 }}/>الاستخراج الذكي — {fileFormat==='CSV' ? 'تحليل CSV' : fileFormat==='PDF' ? 'نص PDF + OCR' : 'OCR ثنائي اللغة'}</>} style={{ borderRadius:12 }}>
      {ctx}
      {!result && !processing && (
        <div style={{ textAlign:'center', padding:16 }}>
          <Alert type="info" showIcon message="لم يتم الاستخراج بعد" description="سيتم استخراج النص المضمّن تلقائياً؛ الصفحات الممسوحة تُعالج بـ OCR عربي/إنجليزي. CSV يُحلّل هيكلياً بدون OCR." style={{ marginBottom:12, borderRadius:10 }} />
          <Button type="primary" icon={<FileSearchOutlined />} onClick={handleExtract} loading={processing}>بدء الاستخراج</Button>
          <Text type="secondary" style={{ display:'block', marginTop:8, fontSize:11 }}>يحفظ النص الخام + المطبّع + رقم الصفحة/بُعد المربع + الثقة</Text>
        </div>
      )}
      {processing && <div style={{ padding:12 }}><Progress percent={progress} status="active" /><Text type="secondary" style={{ fontSize:12 }}>معالجة ... {progress}%</Text></div>}

      {result && (
        <Space direction="vertical" size={12} style={{ width:'100%' }}>
          <AiExtractorPanel fileId={fileId} />
          <Descriptions size="small" column={2} bordered>
            <Descriptions.Item label="الحالة"><Tag color={confidenceColor(100 - conflicts*20)}>{result.status}</Tag></Descriptions.Item>
            <Descriptions.Item label="الصفحات/الصفوف">{result.totalPages}</Descriptions.Item>
            <Descriptions.Item label="الحقول">{total}</Descriptions.Item>
            <Descriptions.Item label="منخفضة الثقة"><Badge count={low} color={low>0 ? 'orange':'green'} showZero /> </Descriptions.Item>
            <Descriptions.Item label="تضارب">{conflicts >0 ? <Tag color="error">{conflicts} تضارب</Tag> : <Tag color="success">لا تضارب</Tag>}</Descriptions.Item>
            <Descriptions.Item label="المحرك">{result.engines?.[0]?.engine || '—'}</Descriptions.Item>
          </Descriptions>

          {low>0 && <Alert type="warning" showIcon message="قيم منخفضة الثقة تتطلب مراجعة يدوية" description="لا يُعتمد أي حقل تلقائياً — المراجعة البشرية إلزامية قبل الترحيل للسجلات الرسمية." style={{ borderRadius:10 }} />}
          {conflicts>0 && <Alert type="error" showIcon message="تضارب بين صفحات" description="نفس المفتاح بقيم مختلفة — لا يتم الحل التلقائي." style={{ borderRadius:10 }} />}

          {/* CSV preview */}
          {fileFormat==='CSV' && csvRows.length>0 && (
            <Card size="small" title={`معاينة CSV — ${csvRows.length} صف — فاصل "${csvRows[0]?.delimiter || ','}"`}>
              <Table dataSource={csvRows.slice(0,20) as unknown as Record<string,unknown>[]} rowKey="rowNumber" pagination={false} size="small" columns={[
                { title:'#', dataIndex:'rowNumber', key:'rowNumber', width:50, render:(v:number, r:Record<string,unknown>)=> r.isHeader ? <Tag color="blue">{v} (رأس)</Tag> : v },
                { title:'القيم الخام', key:'raw', render:(_:unknown, r:Record<string,unknown>)=> <Text style={{ fontSize:11 }}>{(r.rawValues as string[])?.join(' | ')}</Text> },
                { title:'الأعمدة', key:'map', render:(_:unknown, r:Record<string,unknown>)=> r.columnMap ? <Text style={{ fontSize:11 }}>{Object.entries(r.columnMap as Record<string,string>).map(([k,v])=> `${k}=${v}`).join('؛ ')}</Text> : '—' },
              ]} />
              <Text type="secondary" style={{ fontSize:11 }}>CSV لا يُمرّر على OCR — يُحلّل هيكلياً مع كشف الترميز والفاصل والرأس.</Text>
            </Card>
          )}

          {/* Pages */}
          {pages.length>0 && (
            <Collapse items={[{
              key:'pages', label:`الصفحات المستخرجة (${pages.length})`,
              children: <Table dataSource={pages as unknown as Record<string,unknown>[]} rowKey="pageNumber" pagination={false} size="small" columns={[
                { title:'#', dataIndex:'pageNumber', key:'pageNumber', width:50 },
                { title:'المصدر', dataIndex:'source', key:'source', width:110, render:(v:string)=> <Tag color={v==='EMBEDDED_TEXT'?'success': v==='OCR'?'purple':'default'}>{v}</Tag> },
                { title:'النص الخام', dataIndex:'rawText', key:'rawText', render:(v:string)=> <Paragraph ellipsis={{rows:2}} style={{fontSize:12, maxWidth:280}}>{v?.slice(0,300)||'—'}</Paragraph> },
                { title:'المطبّع', dataIndex:'normalizedText', key:'normalizedText', render:(v:string)=> <Text style={{fontSize:11}}>{v?.slice(0,200)||'—'}</Text> },
                { title:'الثقة', dataIndex:'confidence', key:'confidence', width:90, render:(v:number)=> <Tag color={confidenceColor(v)}>{v}%</Tag> },
                { title:'محرك', dataIndex:'engine', key:'engine', width:110, render:(v:string)=> <Text style={{fontSize:11}}>{v}</Text> },
                { title:'تحذير', key:'warn', width:120, render:(_:unknown, r:Record<string,unknown>)=> r.isLowQuality ? <Tag color="warning" icon={<WarningOutlined/>}>منخفض</Tag> : r.hasHandwriting ? <Tag color="error">كتابة يدوية</Tag> : '—' },
              ]} />,
            }]} />
          )}

          {/* Fields */}
          {fields.length>0 && (
            <Card size="small" title={`الحقول المُستخرجة (${fields.length}) — كل قيمة مرتبطة بمصدرها`}>
              <Table dataSource={fields as unknown as Record<string,unknown>[]} rowKey="id" pagination={{pageSize:10}} size="small" columns={[
                { title:'الحقل', key:'label', width:140, render:(_:unknown, r:Record<string,unknown>)=> <div><Text strong style={{fontSize:12}}>{r.labelAr as string}</Text><div style={{fontSize:11, color:'#888'}}>{r.fieldKey as string}</div></div> },
                { title:'الأصلي', dataIndex:'rawValue', key:'rawValue', render:(v:string)=> <Text style={{fontSize:11}}>{v}</Text> },
                { title:'المطبّع', dataIndex:'normalizedValue', key:'normalizedValue', render:(v:string)=> <Text strong style={{fontSize:12}}>{v||'—'}</Text> },
                { title:'المصدر', key:'src', width:90, render:(_:unknown, r:Record<string,unknown>)=> <Tag>{`صفحة ${r.sourcePageNumber}`}</Tag> },
                { title:'الثقة', dataIndex:'confidence', key:'confidence', width:80, render:(v:number)=> <Tooltip title="الثقة ليست دليل صحة"><Tag color={confidenceColor(v)}>{v}%</Tag></Tooltip> },
                { title:'الحالة', dataIndex:'status', key:'status', width:110, render:(v:string)=> {
                  const map:Record<string,string>={ EXTRACTED:'success', LOW_CONFIDENCE:'warning', CONFLICT:'error', APPROVED:'success', REJECTED:'error' };
                  return <Tag color={map[v]||'default'}>{v}</Tag>;
                }},
                { title:'تضارب', key:'conf', width:120, render:(_:unknown, r:Record<string,unknown>)=> (r.conflicts as Array<{otherValue:string}>)?.length ? <Tooltip title={(r.conflicts as Array<{otherValue:string}>).map(c=> c.otherValue).join(' vs ')}><Tag color="error">تضارب</Tag></Tooltip> : '—' },
              ]} />
              <Alert type="info" showIcon message="لا يُعتمد أي حقل تلقائياً" description="جميع القيم بحاجة لمراجعة موظف مخوّل قبل ترحيلها لسجلات الشحنة الرسمية — OCR مساعد إدخال فقط." style={{ marginTop:12, borderRadius:10 }} />
            </Card>
          )}

          <Space>
            <Button icon={<ReloadOutlined />} onClick={handleExtract} loading={processing}>إعادة الاستخراج</Button>
            <Button icon={<SafetyOutlined />} onClick={load}>تحديث</Button>
          </Space>
        </Space>
      )}
    </Card>
  );
}
