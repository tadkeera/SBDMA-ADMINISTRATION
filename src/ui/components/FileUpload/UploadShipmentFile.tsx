'use client';
import { useState, useRef } from 'react';
import { Button, Upload, Progress, Alert, Space, Typography, Tag, Modal, Select, message, Tooltip, Card } from 'antd';
import { UploadOutlined, InboxOutlined, StopOutlined, ReloadOutlined, CheckCircleOutlined, WarningOutlined, DeleteOutlined, EyeOutlined } from '@ant-design/icons';
import { useLocale } from '@/i18n/useLocale';
import { uploadShipmentFile, getMaxFileSizeMB, listFilesForShipment, getStorageUsage, requestPersistentStorage } from '@/lib/services/fileService';
import { formatFileSize } from '@/lib/utils/fileValidation';
import { repos } from '@/lib/db/repositories';
import type { ShipmentFile } from '@/lib/db/types';

const { Text, Paragraph } = Typography;

interface Props {
  shipmentId?: string; // if omitted, creates draft intake (no shipment link)
  onUploaded?: (file: ShipmentFile) => void;
  onCancel?: () => void;
  compact?: boolean;
}

export function UploadShipmentFile({ shipmentId, onUploaded, compact }: Props) {
  const { t } = useLocale();
  const [msgApi, ctx] = message.useMessage();
  const [phase, setPhase] = useState<'idle'|'uploading'|'done'|'error'>('idle');
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [duplicate, setDuplicate] = useState<{ existingFileId:string; message:string } | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [maxMB, setMaxMB] = useState<number>(100);
  const [shipmentName, setShipmentName] = useState<string>('');
  const abortRef = useRef<AbortController | null>(null);
  const [recentFile, setRecentFile] = useState<ShipmentFile | null>(null);

  const loadMeta = async () => {
    const m = await getMaxFileSizeMB();
    setMaxMB(m);
    if (shipmentId) {
      try { const s = await repos.shipments.getById(shipmentId) as unknown as { shipmentNumber:string; importerName?:string } | undefined; if(s) setShipmentName(s.shipmentNumber); } catch {}
    }
  };
  // load max on mount
  // Avoid useEffect dep warnings by inline
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const ensureMeta = () => { if(maxMB===100) loadMeta(); };

  const handlePick = (file: File) => {
    ensureMeta();
    setSelectedFile(file);
    setError(null);
    setDuplicate(null);
    setRecentFile(null);
    setPhase('idle');
    setProgress(0);
    return false; // prevent antd auto upload
  };

  const doUpload = async () => {
    if (!selectedFile) return;
    setPhase('uploading');
    setError(null);
    setDuplicate(null);
    abortRef.current = new AbortController();
    try {
      const res = await uploadShipmentFile(selectedFile, {
        shipmentId,
        actorRole: 'CONTROL_DUTY_OFFICER',
        signal: abortRef.current.signal,
        maxSizeMB: maxMB,
        onProgress: (pct, st) => { setProgress(pct); setStage(st); },
      });
      setPhase('done');
      setRecentFile(res.fileRecord);
      if (res.duplicateWarning) {
        setDuplicate({ existingFileId: res.duplicateWarning.existingFileId, message: res.duplicateWarning.message });
        msgApi.warning(res.duplicateWarning.message);
      } else {
        msgApi.success('تم رفع الملف بنجاح');
      }
      if (onUploaded) onUploaded(res.fileRecord);
      // request persist best-effort
      requestPersistentStorage();
    } catch (e) {
      const msg = (e as Error).message || 'فشل الرفع';
      if (msg.includes('الإلغاء')) {
        setPhase('idle');
        msgApi.info('تم إلغاء الرفع');
        setProgress(0);
      } else {
        setPhase('error');
        setError(msg);
        msgApi.error(msg);
      }
    }
  };

  const doCancel = () => {
    abortRef.current?.abort();
  };

  const doReset = () => {
    setSelectedFile(null);
    setPhase('idle');
    setProgress(0);
    setStage('');
    setError(null);
    setDuplicate(null);
    setRecentFile(null);
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const f = e.dataTransfer.files?.[0];
    if (f) handlePick(f);
  };

  return (
    <div onDragOver={e=>{e.preventDefault(); setDragOver(true);}} onDragLeave={()=>setDragOver(false)} onDrop={onDrop}>
      {ctx}
      {/* Header info */}
      <Card size="small" style={{ marginBottom: 12, background: '#f6f8ff', borderColor: '#d6ddff' }}>
        <Space direction="vertical" size={4} style={{ width:'100%' }}>
          <Space>
            <Tag color="blue">{shipmentId ? `شحنة: ${shipmentName || shipmentId}` : 'سجل استلام مبدئي (بدون شحنة)'}</Tag>
            <Text type="secondary" style={{ fontSize:12 }}>الحد الأقصى: {maxMB} MB — الملف المختار: {selectedFile ? formatFileSize(selectedFile.size) : '—'}</Text>
          </Space>
          <Text type="secondary" style={{ fontSize:12 }}>الصيغ المدعومة: PDF, JPG, PNG, CSV — يتم التحقق من توقيع الملف وليس الامتداد فقط</Text>
        </Space>
      </Card>

      {/* Drop zone + picker */}
      <div
        style={{
          border: `2px dashed ${dragOver ? '#3D52A1' : selectedFile ? '#52c41a' : '#d9d9d9'}`,
          borderRadius: 12,
          padding: compact ? 16 : 24,
          background: dragOver ? '#eef2ff' : '#fafafa',
          textAlign: 'center',
          transition: 'all 0.2s',
        }}
      >
        {!selectedFile ? (
          <>
            <InboxOutlined style={{ fontSize: 32, color: '#3D52A1', marginBottom: 8 }} />
            <div style={{ marginBottom: 8 }}>
              <Text strong>رفع ملف الشحنة / Upload Shipment File</Text>
              <br />
              <Text type="secondary" style={{ fontSize:12 }}>اسحب الملف هنا أو اختر من الجهاز — يدعم ملفات متعددة الصفحات</Text>
            </div>
            <Upload
              beforeUpload={handlePick}
              maxCount={1}
              accept=".pdf,.jpg,.jpeg,.png,.csv"
              showUploadList={false}
            >
              <Button type="primary" icon={<UploadOutlined />} onClick={ensureMeta}>اختر ملفاً</Button>
            </Upload>
          </>
        ) : (
          <Space direction="vertical" size={8} style={{ width:'100%' }}>
            <Space>
              <CheckCircleOutlined style={{ color:'#52c41a' }} />
              <Text strong ellipsis style={{ maxWidth: 260 }}>{selectedFile.name}</Text>
              <Tag>{formatFileSize(selectedFile.size)}</Tag>
              <Tag color="default">{selectedFile.type || '—'}</Tag>
            </Space>
            {phase === 'uploading' && (
              <div style={{ width:'100%', maxWidth:420, margin:'0 auto' }}>
                <Progress percent={progress} status="active" strokeColor="#3D52A1" />
                <Text type="secondary" style={{ fontSize:12 }}>{stage} ... {progress}%</Text>
                <div style={{ marginTop:8 }}>
                  <Button danger size="small" icon={<StopOutlined />} onClick={doCancel}>إلغاء</Button>
                </div>
              </div>
            )}
            {phase === 'idle' && (
              <Space>
                <Button type="primary" onClick={doUpload}>بدء الرفع والمعالجة</Button>
                <Button onClick={doReset}>تغيير الملف</Button>
              </Space>
            )}
            {phase === 'done' && recentFile && (
              <Space direction="vertical" size={4} style={{ width:'100%' }}>
                <Alert type="success" showIcon message="اكتمل الرفع" description={`${recentFile.displayFilename} — ${formatFileSize(recentFile.fileSize)} — بصمة: ${recentFile.checksum.slice(0,16)}...`} />
                <Space>
                  <Button onClick={doReset} icon={<ReloadOutlined />}>رفع ملف آخر</Button>
                  <Button type="link" href={`/shipments/${shipmentId || recentFile.shipmentId || ''}`}>عرض الشحنة</Button>
                </Space>
              </Space>
            )}
            {phase === 'error' && error && (
              <Alert type="error" showIcon message="فشل الرفع" description={error} action={<Space><Button size="small" onClick={doUpload} icon={<ReloadOutlined />}>إعادة المحاولة</Button><Button size="small" onClick={doReset}>تغيير الملف</Button></Space>} />
            )}
          </Space>
        )}
      </div>

      {duplicate && (
        <Alert
          type="warning"
          showIcon
          icon={<WarningOutlined />}
          message="تنبيه تكرار محتمل — لن يتم الكتابة فوق الملف الأصلي"
          description={`${duplicate.message} — يمكنك المتابعة بقرار موظف مخوّل، أو حذف المكرر.`}
          style={{ marginTop:12 }}
        />
      )}

      {error && phase !== 'error' && (
        <Alert type="error" showIcon message={error} style={{ marginTop:12 }} />
      )}

      {/* Progress & cancel retry already above */}
    </div>
  );
}

export default UploadShipmentFile;
