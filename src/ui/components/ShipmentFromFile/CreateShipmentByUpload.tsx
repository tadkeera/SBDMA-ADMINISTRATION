'use client';
import { useState } from 'react';
import { Modal, Button, Upload, Alert, Space, Typography, Card, Tag, Progress, Table, Descriptions, message } from 'antd';
import { UploadOutlined, InboxOutlined, FileProtectOutlined, CheckCircleOutlined, WarningOutlined, EyeOutlined, ExperimentOutlined } from '@ant-design/icons';
import { useRouter } from 'next/navigation';
import { uploadAndCreateShipmentFromFile } from '@/lib/services/shipmentFromFileService';

const { Text, Paragraph } = Typography;

export function CreateShipmentByUploadButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        type="primary"
        icon={<FileProtectOutlined />}
        style={{ background:'#0f2a6f', borderColor:'#0f2a6f' }}
        onClick={()=> setOpen(true)}
      >
        Create shipment by uploaded file
      </Button>
      <Modal
        open={open}
        onCancel={()=> setOpen(false)}
        footer={null}
        width={780}
        destroyOnClose
        title={<><FileProtectOutlined style={{ marginInlineEnd:8 }}/>Create shipment by uploaded file — إنشاء شحنة من ملف مرفوع</>}
      >
        <CreateShipmentByUploadInner onDone={(id)=>{ setOpen(false); }} />
      </Modal>
    </>
  );
}

function CreateShipmentByUploadInner({ onDone }: { onDone?: (shipmentId:string)=>void }) {
  const router = useRouter();
  const [msgApi, ctx] = message.useMessage();
  const [file, setFile] = useState<File | null>(null);
  const [phase, setPhase] = useState<'pick'|'uploading'|'done'>('pick');
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState('');
  const [result, setResult] = useState<Awaited<ReturnType<typeof uploadAndCreateShipmentFromFile>> | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handlePick = (f: File)=>{ setFile(f); setError(null); setResult(null); return false; };

  const doCreate = async ()=>{
    if (!file) return;
    setPhase('uploading'); setProgress(0); setStage('بدء الرفع'); setError(null);
    try {
      const res = await uploadAndCreateShipmentFromFile(file, {
        onProgress:(pct, st)=>{ setProgress(pct); setStage(st); },
      });
      setResult(res);
      setPhase('done');
      msgApi.success('تم إنشاء مسودة الشحنة من الملف — بانتظار موافقتك على الحقول');
    } catch(e){
      setError((e as Error).message || 'فشل الإنشاء');
      setPhase('pick');
      msgApi.error((e as Error).message);
    }
  };

  return (
    <div>
      {ctx}
      <Alert
        type="info" showIcon
        message="OCR آمن — لا اعتماد تلقائي"
        description="عند رفع الملف سيتم استخراج البيانات بالـ OCR وتعبئة حقول مسودة الشحنة. ستبقى الحقول بانتظار موافقتك اليدوية — لن يُعتمد أي حقل تلقائياً."
        style={{ marginBottom:12, borderRadius:10 }}
      />

      {phase==='pick' && !result && (
        <>
          <Card size="small" style={{ background:'#f6f8ff', borderColor:'#d6ddff', marginBottom:12 }}>
            <Space direction="vertical" size={4}>
              <Text strong>اختر ملف PDF/JPG/PNG/CSV — سيتم استخراج البيانات منه لإنشاء الشحنة</Text>
              <Text type="secondary" style={{ fontSize:12 }}>التحقق من توقيع الملف، OCR ثنائي اللغة (عربي+إنجليزي)، حفظ مصدر كل حقل ودرجة الثقة.</Text>
            </Space>
          </Card>

          <div style={{ border:'2px dashed #3D52A1', borderRadius:12, padding:24, textAlign:'center', background:'#fafafa' }}>
            {!file ? (
              <>
                <InboxOutlined style={{ fontSize:32, color:'#3D52A1' }} />
                <div style={{ margin:'8px 0' }}><Text strong>اسحب الملف هنا أو اختر من الجهاز</Text></div>
                <Upload beforeUpload={handlePick} maxCount={1} accept=".pdf,.jpg,.jpeg,.png,.csv" showUploadList={false}>
                  <Button type="primary" icon={<UploadOutlined />}>اختر ملفاً</Button>
                </Upload>
              </>
            ) : (
              <Space direction="vertical" size={8} style={{ width:'100%' }}>
                <Space><CheckCircleOutlined style={{ color:'#52c41a' }}/><Text strong>{file.name}</Text><Tag>{(file.size/1024).toFixed(1)} KB</Tag></Space>
                <Space>
                  <Button type="primary" icon={<ExperimentOutlined />} onClick={doCreate}>رفع واستخراج وإنشاء الشحنة</Button>
                  <Button onClick={()=> setFile(null)}>تغيير الملف</Button>
                </Space>
              </Space>
            )}
          </div>
          {error && <Alert type="error" showIcon message={error} style={{ marginTop:12 }} />}
        </>
      )}

      {phase==='uploading' && (
        <Card style={{ textAlign:'center' }}>
          <Progress percent={progress} status="active" strokeColor="#0f2a6f" />
          <Text type="secondary">{stage} — {progress}%</Text>
          <Paragraph type="secondary" style={{ marginTop:8, fontSize:12 }}>جاري الرفع والاستخراج — قد تستغرق العملية ثوانٍ للـ OCR</Paragraph>
        </Card>
      )}

      {phase==='done' && result && (
        <Space direction="vertical" size={12} style={{ width:'100%' }}>
          <Alert
            type="success" showIcon
            message={`تم إنشاء الشحنة ${result.shipment.shipmentNumber}`}
            description={<Text>الملف: <Text code>{result.fileRecord.originalFilename}</Text> — {result.fields.length} حقل مستخرج — افتح الشحنة لمراجعة الحقول والموافقة عليها.</Text>}
          />

          <Descriptions size="small" bordered column={1} title="الحقول المستخرجة — بانتظار موافقتك (لن يُعتمد شيء تلقائياً)">
            <Descriptions.Item label="رقم الشحنة">{result.draft.shipmentNumber || <Tag color="warning">مولد تلقائياً — يتطلب تصحيح</Tag>} {result.draft.shipmentNumber && <Tag color="default">{result.shipment.shipmentNumber}</Tag>}</Descriptions.Item>
            <Descriptions.Item label="المستورد">{result.draft.importerName || <Text type="secondary">— غير موجود في المستند</Text>}</Descriptions.Item>
            <Descriptions.Item label="الشركة المصنعة">{result.draft.manufacturerName || <Text type="secondary">—</Text>}</Descriptions.Item>
            <Descriptions.Item label="بلد المنشأ">{result.draft.originCountry || '—'}</Descriptions.Item>
            <Descriptions.Item label="رقم الفاتورة">{result.draft.invoiceNumber || '—'}</Descriptions.Item>
            <Descriptions.Item label="رقم التشغيلة">{result.draft.batchNumber || '—'}</Descriptions.Item>
            <Descriptions.Item label="الكمية">{result.draft.quantity || '—'}</Descriptions.Item>
            <Descriptions.Item label="تاريخ الانتهاء">{result.draft.expiryDate || '—'}</Descriptions.Item>
          </Descriptions>

          {result.fields.length>0 && (
            <Table
              dataSource={result.fields as unknown as Record<string,unknown>[]}
              rowKey="id"
              size="small"
              pagination={false}
              columns={[
                { title:'الحقل', dataIndex:'labelAr', key:'labelAr', width:140 },
                { title:'القيمة المستخرجة', dataIndex:'normalizedValue', key:'normalizedValue', render:(v:string, r:Record<string,unknown>)=> v || r.rawValue as string },
                { title:'الثقة', dataIndex:'confidence', key:'confidence', width:80, render:(v:number)=> <Tag color={v>=85?'success': v>=60?'warning':'error'}>{v}%</Tag> },
                { title:'المصدر', dataIndex:'sourcePageNumber', key:'sourcePageNumber', width:70, render:(v:number)=> `صفحة ${v||1}` },
                { title:'الحالة', dataIndex:'status', key:'status', width:110, render:(v:string)=> v==='CONFLICT' ? <Tag color="error">تضارب</Tag> : v==='LOW_CONFIDENCE' ? <Tag color="warning">ثقة منخفضة</Tag> : <Tag>بانتظار الموافقة</Tag> },
              ]}
            />
          )}
          {result.fields.some(f=> f.status==='CONFLICT' || f.confidence<75) && (
            <Alert type="warning" showIcon message="تنبيه مراجعة" description="بعض الحقول بثقة منخفضة أو متضاربة — يجب مراجعتها يدوياً قبل الاعتماد في مساحة المراجعة." />
          )}

          <Space>
            <Button type="primary" icon={<EyeOutlined />} onClick={()=> router.push(`/shipments/${result.shipment.id}`)}>فتح الشحنة ومراجعة الحقول</Button>
            <Button onClick={()=> { if(onDone) onDone(result.shipment.id); }}>إغلاق والبقاء في القائمة</Button>
          </Space>
          <Text type="secondary" style={{ fontSize:11 }}>تم إنشاء الشحنة كـ <Tag>DRAFT</Tag> مع سجل تدقيق — لن ينتقل أي حقل للسجلات الرسمية دون موافقة صريحة منك في مساحة المراجعة (11 قسم).</Text>
        </Space>
      )}
    </div>
  );
}
