'use client';
import { useEffect, useState } from 'react';
import { Card, Button, Alert, Typography, Tag, Table, Progress, Space, Input, message } from 'antd';
import { ExperimentOutlined, FileSearchOutlined, RobotOutlined, SettingOutlined } from '@ant-design/icons';
import { getExtractedDataFile, getExtractionFields } from '@/lib/services/extractionService';
import type { ExtractedDataFile } from '@/lib/services/aiFieldExtractor';
import type { ExtractionField } from '@/lib/db/types';

const { Text, Paragraph } = Typography;

export function AiExtractorPanel({ fileId }: { fileId:string }) {
  const [dataFile, setDataFile] = useState<ExtractedDataFile | null>(null);
  const [fields, setFields] = useState<ExtractionField[]>([]);
  const [loading, setLoading] = useState(false);

  const load = async ()=>{
    setLoading(true);
    try {
      const df = await getExtractedDataFile(fileId);
      if (df) setDataFile(df as ExtractedDataFile);
      const f = await getExtractionFields(fileId);
      setFields(f);
    } finally { setLoading(false); }
  };
  useEffect(()=>{ load(); }, [fileId]);

  const [apiKey, setApiKey] = useState('');
  useEffect(()=>{
    if (typeof window !== 'undefined') setApiKey(localStorage.getItem('OPENAI_API_KEY') || '');
  }, []);
  const saveKey = ()=>{
    if (typeof window !== 'undefined') {
      if (apiKey) { localStorage.setItem('OPENAI_API_KEY', apiKey); message.success('تم حفظ المفتاح محلياً'); }
      else { localStorage.removeItem('OPENAI_API_KEY'); message.info('تمت الإزالة — سيعمل الاستخراج المحلي الذكي'); }
    }
  };

  if (!dataFile) return <Card loading={loading} size="small">جاري تحميل ملف البيانات المستخرجة...</Card>;

  return (
    <Space direction="vertical" size={12} style={{ width:'100%' }}>
      <Alert type="success" showIcon message="محرك OCR متقدم + استخراج ذكي بالذكاء الاصطناعي" description="كل صفحة مُسحت سطرياً من البداية للنهاية دون تخطي — كل سطر محفوظ برقم/موقع/ثقة — ثم حُوّلت لملف بيانات مستخرجة (JSON) وبُحث فيه لاستخراج الحقول المطلوبة بالذكاء الاصطناعي." style={{ borderRadius:10 }} />

      <Card size="small" title={<><RobotOutlined style={{ marginInlineEnd:8 }}/>إعداد الذكاء الاصطناعي (اختياري)</>} style={{ borderRadius:12 }}>
        <Text type="secondary" style={{ fontSize:11 }}>افتراضياً يعمل استخراج محلي ذكي (بدون خادم مدفوع). لإضافة دقة أعلى، أدخل مفتاح OpenAI متوافق — يُحفظ في المتصفح فقط.</Text>
        <Space style={{ marginTop:8 }} wrap>
          <Input.Password placeholder="sk-..." value={apiKey} onChange={e=> setApiKey(e.target.value)} style={{ width:280 }} />
          <Button icon={<SettingOutlined/>} onClick={saveKey}>حفظ</Button>
          <Input placeholder="https://api.openai.com/v1" style={{ width:240 }} onChange={e=> localStorage.setItem('OPENAI_BASE_URL', e.target.value)} />
          <Input placeholder="gpt-4o-mini" style={{ width:140 }} onChange={e=> localStorage.setItem('OPENAI_MODEL', e.target.value)} />
        </Space>
      </Card>

      <Card size="small" title={`ملف البيانات المستخرجة — ${dataFile.lineCount} سطر عبر ${dataFile.pages.length} صفحة`} style={{ borderRadius:12 }}>
        <Space wrap>
          <Tag color="blue">{dataFile.pages.length} صفحة ممسوحة</Tag>
          <Tag color="success">{dataFile.lineCount} سطر (لا تخطي)</Tag>
          <Tag>{dataFile.fileName}</Tag>
        </Space>
        <Table
          dataSource={dataFile.pages as unknown as Record<string,unknown>[]}
          rowKey="pageNumber"
          size="small"
          pagination={false}
          style={{ marginTop:12 }}
          columns={[
            { title:'صفحة', dataIndex:'pageNumber', key:'pageNumber', width:60 },
            { title:'المصدر', dataIndex:'source', key:'source', width:110, render:(v:string)=> <Tag>{v}</Tag> },
            { title:'الثقة', dataIndex:'confidence', key:'confidence', width:70, render:(v:number)=> <Tag color={v>85?'success': v>60?'warning':'default'}>{v}%</Tag> },
            { title:'السطور', key:'lines', render:(_:unknown, r:Record<string,unknown>)=> <Text style={{ fontSize:11 }}>{(r.lines as Array<unknown>).length} سطر — مثال: {((r.lines as Array<{text:string}>)[0]?.text || '').slice(0,60)}</Text> },
          ]}
        />
        <Paragraph type="secondary" style={{ fontSize:11, marginTop:8 }}>معاينة النص الكامل (أول 800 حرف):</Paragraph>
        <Paragraph code style={{ fontSize:11, maxHeight:120, overflow:'auto', background:'#fafafa', padding:8, borderRadius:8 }}>{dataFile.fullText.slice(0,800) || '—'}</Paragraph>
      </Card>

      <Card size="small" title={`الحقول المستخرجة بالذكاء الاصطناعي — ${fields.length} حقل`} style={{ borderRadius:12 }}>
        <Table
          dataSource={fields as unknown as Record<string,unknown>[]}
          rowKey="id"
          size="small"
          pagination={false}
          columns={[
            { title:'الحقل', dataIndex:'labelAr', key:'labelAr', width:130 },
            { title:'القيمة الخام', dataIndex:'rawValue', key:'rawValue', width:180, render:(v:string)=> <Text style={{ fontSize:11 }}>{v}</Text> },
            { title:'المطبعة', dataIndex:'normalizedValue', key:'normalizedValue', width:140, render:(v:string)=> <Text strong style={{ fontSize:11 }}>{v}</Text> },
            { title:'الثقة', dataIndex:'confidence', key:'confidence', width:70, render:(v:number)=> <Tag color={v>=85?'success': v>=60?'warning':'error'}>{v}%</Tag> },
            { title:'المصدر سطر', key:'src', width:90, render:(_:unknown, r:Record<string,unknown>)=> `ص ${r.sourcePageNumber || 1} / سطر ${(r as unknown as { sourceLineNumber?:number }).sourceLineNumber || '—'}` },
            { title:'القسم', dataIndex:'section', key:'section', width:120, render:(v:string)=> <Tag>{v}</Tag> },
          ]}
        />
        <Alert type="info" showIcon message="لا يخترع قيماً" description="الذكاء الاصطناعي يستخرج فقط ما هو موجود فعلياً في الملف — الحقول غير الموجودة لا تُخترع، المتضاربة تُعلم للمراجعة." style={{ marginTop:12, borderRadius:10 }} />
      </Card>
    </Space>
  );
}
