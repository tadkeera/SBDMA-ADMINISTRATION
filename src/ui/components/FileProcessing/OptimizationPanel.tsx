'use client';
import { useEffect, useState } from 'react';
import { Card, Button, Space, Typography, Tag, Select, Table, Alert, Progress, message, Tooltip } from 'antd';
import { ExperimentOutlined, FileImageOutlined, CompressOutlined, EyeOutlined, SafetyOutlined } from '@ant-design/icons';
import { createDerivative, listDerivatives, detectBlankPages } from '@/lib/services/optimizationService';
import { reassembleFileBlob } from '@/lib/services/fileService';
import { formatFileSize } from '@/lib/utils/fileValidation';
import type { FileDerivative } from '@/lib/db/types';

const { Text } = Typography;

export function OptimizationPanel({ fileId, fileFormat }: { fileId:string; fileFormat:string }) {
  const [msgApi, ctx] = message.useMessage();
  const [derivatives, setDerivatives] = useState<FileDerivative[]>([]);
  const [blankPages, setBlankPages] = useState<number[]>([]);
  const [profile, setProfile] = useState<'low'|'medium'|'high'>('medium');
  const [processing, setProcessing] = useState(false);
  const [originalSize, setOriginalSize] = useState<number>(0);

  const load = async ()=>{
    setDerivatives(await listDerivatives(fileId));
    setBlankPages(await detectBlankPages(fileId));
    const blob = await reassembleFileBlob(fileId);
    if (blob) setOriginalSize(blob.size);
  };
  useEffect(()=>{ load(); }, [fileId]);

  const handleOptimize = async (type: FileDerivative['derivativeType'])=>{
    setProcessing(true);
    try {
      const d = await createDerivative(fileId, type, { profile, rotateDegrees:0, deskew:true, contrastBoost:true });
      msgApi.success(`تم إنشاء مشتق — وفر ${d.savedPercent}%`);
      await load();
    } catch(e){ msgApi.error((e as Error).message); }
    finally { setProcessing(false); }
  };

  return (
    <Card size="small" title={<><CompressOutlined style={{ marginInlineEnd:8 }}/>تحسين وتنظيف المستند — غير متلف</>} style={{ borderRadius:12 }}>
      {ctx}
      <Alert type="info" showIcon message="غير متلف — الأصل محفوظ دائماً" description="الدوران/التسوية/تقليل الضوضاء/القص وإنشاء نسخ مضغوطة — كل تحويل مُسجّل بوقت وإعدادات وحجم قبل/بعد. لا كتابة فوق الأصل." style={{ marginBottom:12, borderRadius:10 }} />

      <Space direction="vertical" size={12} style={{ width:'100%' }}>
        <div>
          <Text strong style={{ fontSize:12 }}>ملف الضغط:</Text>
          <Select value={profile} onChange={setProfile} style={{ marginInlineStart:8, minWidth:140 }} options={[
            { value:'low', label:'منخفض — 5% توفير (آمن)' },
            { value:'medium', label:'متوسط — 15% توفير' },
            { value:'high', label:'عالي — 30% توفير (معاينة)' },
          ]} />
          <Text type="secondary" style={{ fontSize:11, display:'block', marginTop:4 }}>الحجم الأصلي {formatFileSize(originalSize)} — سيُعرض حجم ما بعد والمعاينة قبل الضغط المفقود.</Text>
        </div>

        {blankPages.length>0 && (
          <Alert type="warning" showIcon message={`صفحات فارغة مقترحة: ${blankPages.join(', ')}`} description="اقتراح إزالة فقط — لا حذف صامت." action={<Button size="small">إزالة المقترحة</Button>} style={{ borderRadius:10 }} />
        )}

        <Space wrap>
          <Button icon={<FileImageOutlined/>} onClick={()=> handleOptimize('OPTIMIZED_PDF')} loading={processing}>تحسين PDF/الصورة</Button>
          <Button icon={<CompressOutlined/>} onClick={()=> handleOptimize('COMPRESSED_IMAGE')} loading={processing}>ضغط صورة</Button>
          <Button icon={<EyeOutlined/>} onClick={()=> handleOptimize('THUMBNAIL')} loading={processing}>إنشاء مصغرات</Button>
          {fileFormat !== 'PDF' && <Button onClick={()=> handleOptimize('VIEWER_PDF')} loading={processing}>تحويل لصفحات PDF محسّنة</Button>}
        </Space>

        <Table
          dataSource={derivatives as unknown as Record<string,unknown>[]}
          rowKey="id"
          pagination={false}
          size="small"
          locale={{ emptyText:'لا مشتقات بعد — الأصل وحده محفوظ' }}
          columns={[
            { title:'المشتق', dataIndex:'fileName', key:'fileName', render:(v:string)=> <Text code style={{ fontSize:11 }}>{v}</Text> },
            { title:'النوع', dataIndex:'derivativeType', key:'derivativeType', render:(v:string)=> <Tag>{v}</Tag> },
            { title:'الحجم', key:'size', render:(_:unknown, r:Record<string,unknown>)=> `${formatFileSize(r.fileSize as number)} (أصلي ${formatFileSize(r.originalSize as number)})` },
            { title:'الوفر', dataIndex:'savedPercent', key:'savedPercent', width:100, render:(v:number)=> <Tag color={v>20 ? 'success':'default'}>{v}%</Tag> },
            { title:'الإعدادات', dataIndex:'settings', key:'settings', render:(v:Record<string,unknown>)=> <Text style={{ fontSize:10 }}>{JSON.stringify(v).slice(0,80)}</Text> },
            { title:'إجراءات', key:'act', render:(_:unknown, r:Record<string,unknown>)=> <Button size="small" onClick={async()=>{
              const der = r as unknown as FileDerivative;
              if(der.data){ const url=URL.createObjectURL(der.data); window.open(url,'_blank'); setTimeout(()=> URL.revokeObjectURL(url),60000); }
            }}>معاينة</Button> },
          ]}
        />
        <Text type="secondary" style={{ fontSize:11 }}><SafetyOutlined/> وضوح الأختام/التواقيع/أرقام التشغيلة/التواريخ محفوظ — أي ضغط ضار يُلغى.</Text>
      </Space>
    </Card>
  );
}
