'use client';
import { useEffect, useState } from 'react';
import { Table, Tag, Button, Space, Typography, Progress, Tooltip, Popconfirm, message, Modal, Alert } from 'antd';
import { FileTextOutlined, FileImageOutlined, FilePdfOutlined, DeleteOutlined, ReloadOutlined, EyeOutlined, SafetyCertificateOutlined, WarningOutlined, DownloadOutlined, ExperimentOutlined } from '@ant-design/icons';
import { listFilesForShipment, listAllFiles, deleteFile, retryFile, reassembleFileBlob, getStorageUsage } from '@/lib/services/fileService';
import { formatFileSize } from '@/lib/utils/fileValidation';
import { verifyFileIntegrity } from '@/lib/services/fileService';
import type { ShipmentFile } from '@/lib/db/types';
import { useLocale } from '@/i18n/useLocale';
import { ExtractionPanel } from '@/ui/components/FileProcessing/ExtractionPanel';

const { Text } = Typography;

function formatIcon(fmt: string) {
  if (fmt === 'PDF') return <FilePdfOutlined style={{ color:'#cf1322' }} />;
  if (fmt === 'CSV') return <FileTextOutlined style={{ color:'#389e0d' }} />;
  return <FileImageOutlined style={{ color:'#1677ff' }} />;
}

function statusColor(s: string) {
  const map: Record<string,string> = { UPLOADED:'success', QUEUED:'processing', PROCESSING:'processing', FAILED:'error', CANCELLED:'default', OCR_COMPLETED:'purple', AWAITING_REVIEW:'warning', APPROVED:'success', ARCHIVED:'default', NEEDS_REPROCESSING:'warning' };
  return map[s] || 'default';
}

export function FileList({ shipmentId, refreshKey, onRefresh }: { shipmentId?: string; refreshKey?: number; onRefresh?: ()=>void }) {
  const { t } = useLocale();
  const [msgApi, ctx] = message.useMessage();
  const [rows, setRows] = useState<ShipmentFile[]>([]);
  const [loading, setLoading] = useState(true);
  const [verify, setVerify] = useState<Record<string, { ok?:boolean; msg?:string }>>({});
  const [extractFile, setExtractFile] = useState<ShipmentFile | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const data = shipmentId ? await listFilesForShipment(shipmentId) : await listAllFiles();
      setRows(data);
    } catch (e) { msgApi.error((e as Error).message); }
    finally { setLoading(false); }
  };
  useEffect(()=>{ load(); }, [shipmentId, refreshKey]);

  const handleDelete = async (f: ShipmentFile) => {
    try { await deleteFile(f.id); msgApi.success('تم حذف الملف'); load(); onRefresh?.(); } catch(e){ msgApi.error((e as Error).message); }
  };
  const handleRetry = async (f: ShipmentFile) => {
    try { await retryFile(f.id); msgApi.success('تمت إعادة الإدراج في الطابور — أعد الرفع إن لزم'); load(); } catch(e){ msgApi.error((e as Error).message); }
  };
  const handleDownload = async (f: ShipmentFile) => {
    const blob = await reassembleFileBlob(f.id);
    if (!blob) { msgApi.error('لا يمكن تجميع الملف'); return; }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = f.displayFilename || f.originalFilename; a.click();
    URL.revokeObjectURL(url);
  };
  const handleVerify = async (f: ShipmentFile) => {
    setVerify(v=>({ ...v, [f.id]: { msg:'جاري التحقق...' }}));
    try { const r = await verifyFileIntegrity(f.id); setVerify(v=>({ ...v, [f.id]: { ok:r.ok, msg: r.ok ? 'سليم — البصمة متطابقة' : `عدم تطابق — ${r.mismatchedChunks.length} حزم تالفة` }})); }
    catch(e){ setVerify(v=>({ ...v, [f.id]: { ok:false, msg:(e as Error).message }})); }
  };
  const handleView = async (f: ShipmentFile) => {
    const blob = await reassembleFileBlob(f.id);
    if (!blob) { msgApi.error('لا يمكن فتح الملف'); return; }
    const url = URL.createObjectURL(blob);
    window.open(url, '_blank');
    setTimeout(()=> URL.revokeObjectURL(url), 60000);
  };

  return (
    <div>
      {ctx}
      <Table
        dataSource={rows as unknown as Record<string,unknown>[]}
        rowKey="id"
        loading={loading}
        pagination={{ pageSize: 10 }}
        locale={{ emptyText: 'لا ملفات — ارفع أول ملف شحنة' }}
        size="small"
        columns={[
          { title: 'الملف', key:'file', render: (_:unknown, r: Record<string,unknown>) => (
            <Space>
              {formatIcon(r.fileFormat as string)}
              <div style={{ maxWidth:220 }}>
                <Text strong ellipsis style={{ display:'block' }}>{r.displayFilename as string}</Text>
                <Text type="secondary" style={{ fontSize:11 }} ellipsis>{r.originalFilename as string} — {r.fileExtension as string} — {r.mimeType as string}</Text>
              </div>
            </Space>
          )},
          { title: 'الحجم', dataIndex:'fileSize', key:'fileSize', width:110, render:(v:number)=> formatFileSize(v) },
          { title: 'الحالة', dataIndex:'processingStatus', key:'processingStatus', width:130, render:(v:string)=> <Tag color={statusColor(v)}>{v}</Tag> },
          { title: 'التقدم', key:'progress', width:140, render:(_:unknown, r:Record<string,unknown>)=> r.processingStatus==='PROCESSING' || r.processingStatus==='QUEUED' ? <Progress percent={r.progress as number || 0} size="small" /> : r.processingStatus==='FAILED' ? <Text type="danger" style={{ fontSize:12 }}>{r.errorMessage as string || 'خطأ'}</Text> : <Tag color="success">{r.progress as number || 100}%</Tag> },
          { title: 'البصمة', key:'checksum', width:140, render:(_:unknown, r:Record<string,unknown>)=> <Tooltip title={r.checksum as string}><Text code style={{ fontSize:11 }}>{(r.checksum as string)?.slice(0,12)}...</Text></Tooltip> },
          { title: 'مكرر؟', key:'dup', width:80, render:(_:unknown, r:Record<string,unknown>)=> r.isDuplicate ? <Tag color="warning" icon={<WarningOutlined />}>مكرر</Tag> : <Tag color="default">—</Tag> },
          { title: 'التاريخ', dataIndex:'uploadDate', key:'uploadDate', width:110, render:(v:string)=> new Date(v).toLocaleDateString('ar-EG') },
          { title: 'إجراءات', key:'actions', width:260, render:(_:unknown, rec:Record<string,unknown>)=> {
            const f = rec as unknown as ShipmentFile;
            return (
              <Space size={4} wrap>
                <Tooltip title="فتح/معاينة"><Button size="small" icon={<EyeOutlined />} onClick={()=> handleView(f)} /></Tooltip>
                <Tooltip title="تنزيل"><Button size="small" icon={<DownloadOutlined />} onClick={()=> handleDownload(f)} /></Tooltip>
                <Tooltip title="استخراج & عرض النتائج"><Button size="small" type={f.processingStatus==='OCR_COMPLETED' ? 'primary':'default'} icon={<ExperimentOutlined />} onClick={()=> setExtractFile(f)}>استخراج</Button></Tooltip>
                <Tooltip title="تحقق سلامة"><Button size="small" icon={<SafetyCertificateOutlined />} onClick={()=> handleVerify(f)} /></Tooltip>
                {(f.processingStatus==='FAILED' || f.processingStatus==='CANCELLED') && <Tooltip title="إعادة محاولة"><Button size="small" icon={<ReloadOutlined />} onClick={()=> handleRetry(f)} /></Tooltip>}
                <Popconfirm title="حذف الملف نهائياً؟" description="سيتم حذف الحزم والبيانات الوصفية — لا يمكن التراجع" onConfirm={()=> handleDelete(f)}><Button size="small" danger icon={<DeleteOutlined />} /></Popconfirm>
                {verify[f.id]?.msg && <Tag color={verify[f.id].ok ? 'success':'error'} style={{ fontSize:10 }}>{verify[f.id].msg}</Tag>}
              </Space>
            );
          }},
        ]}
        scroll={{ x: 1050 }}
      />
      {rows.length>0 && <Text type="secondary" style={{ fontSize:11 }}>{rows.length} ملف — الحجم الإجمالي {formatFileSize(rows.reduce((a,b)=> a + (b.fileSize||0),0))}</Text>}

      <Modal open={!!extractFile} onCancel={()=> setExtractFile(null)} footer={null} width={1000} title={<><ExperimentOutlined style={{ marginInlineEnd:8 }}/>الاستخراج — {extractFile?.displayFilename}</>} destroyOnClose>
        {extractFile && <ExtractionPanel fileId={extractFile.id} fileFormat={extractFile.fileFormat} />}
        <Alert type="warning" showIcon message="تنبيه: الثقة ليست دليل صحة" description="لا يُعتمد أي حقل تلقائياً — المراجعة البشرية إلزامية. CER/WER ومعدل المطابقة الحقلية يُقاس على مجموعة التحقق المعتمدة فقط." style={{ marginTop:12, borderRadius:10 }} />
      </Modal>
    </div>
  );
}
