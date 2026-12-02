'use client';
import { useEffect, useState } from 'react';
import { Card, Typography, Button, Space, Alert, Tag, Descriptions, Table, Upload, Modal, Statistic, Row, Col, Divider, message } from 'antd';
import { DownloadOutlined, UploadOutlined, SafetyCertificateOutlined, DatabaseOutlined, CloudDownloadOutlined, WarningOutlined, SettingOutlined, FileZipOutlined } from '@ant-design/icons';
import { useLocale } from '@/i18n/useLocale';
import { tokens } from '@/ui/theme/tokens';
import { exportBackup, validateBackup, importBackup } from '@/lib/db/backup';
import { getStorageEstimate, isPersistentStorage } from '@/lib/db/indexedDb';
import { DB_NAME, DB_VERSION, STORE_LIST } from '@/lib/db/constants';
import { repos } from '@/lib/db/repositories';
import { StorageUsageCard } from '@/ui/components/FileUpload/StorageUsageCard';
import { FileList } from '@/ui/components/FileUpload/FileList';
import { getMaxFileSizeMB, setMaxFileSizeMB, getStorageUsage } from '@/lib/services/fileService';

const { Title, Text, Paragraph } = Typography;

export default function SettingsPage() {
  const { t, locale } = useLocale();
  const [msgApi, ctx] = message.useMessage();
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [quota, setQuota] = useState<{ usage?: number; quota?: number; usageRatio?: number }>({});
  const [persistent, setPersistent] = useState<boolean | null>(null);
  const [preview, setPreview] = useState<{ file: unknown; result: Awaited<ReturnType<typeof validateBackup>> } | null>(null);
  const [fileSettings, setFileSettings] = useState<{ maxMB: number; usage?: { usage?:number; quota?:number; usageRatio?:number; fileCount:number; totalFileBytes:number } }>({ maxMB: 100 });
  const [filesRefresh, setFilesRefresh] = useState(0);

  const refresh = async () => {
    const cnts: Record<string, number> = {};
    for (const s of STORE_LIST) {
      const repo = (repos as unknown as Record<string, { count: () => Promise<number> }>)[s];
      cnts[s] = repo ? await repo.count() : 0;
    }
    setCounts(cnts);
    setQuota(await getStorageEstimate());
    setPersistent(await isPersistentStorage());
    try {
      const maxMB = await getMaxFileSizeMB();
      const u = await getStorageUsage();
      setFileSettings({ maxMB, usage: u });
    } catch {}
  };

  useEffect(() => { refresh(); }, []);

  const handleExport = async () => {
    try {
      const bf = await exportBackup();
      const blob = new Blob([JSON.stringify(bf, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `sbdma-backup-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.json`;
      a.click();
      URL.revokeObjectURL(url);
      msgApi.success('تم تصدير النسخة بنجاح');
    } catch (e) {
      msgApi.error((e as Error).message);
    }
  };

  const handleFile = async (file: File) => {
    try {
      const text = await file.text();
      const json = JSON.parse(text);
      const result = await validateBackup(json);
      setPreview({ file: json, result });
      if (!result.ok) msgApi.warning('النسخة تحتوي أخطاء — راجع المعاينة');
    } catch (e) {
      msgApi.error('ملف غير صالح: ' + (e as Error).message);
    }
    return false;
  };

  const doImport = async (overwrite: boolean) => {
    if (!preview) return;
    try {
      const res = await importBackup(preview.file as never, { overwrite });
      msgApi.success(`تم الاستيراد: ${res.imported} سجل`);
      setPreview(null);
      refresh();
    } catch (e) {
      msgApi.error((e as Error).message);
    }
  };

  return (
    <div>
      {ctx}
      <Title level={4} style={{ color: tokens.color.primary, marginTop: 0 }}><SettingOutlinedIcon /> {t('settingsTitle')}</Title>
      <Alert type="warning" showIcon message={t('localOnlyBadge')} description={t('backupLocalOnlyWarning')} style={{ borderRadius: 12, marginBottom: 16 }} />

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={14}>
          <Card title={<><DatabaseOutlined /> {t('settingsStorage')}</>} style={{ borderRadius: tokens.radius.lg }}>
            <Descriptions size="small" column={1} bordered>
              <Descriptions.Item label="قاعدة البيانات">{DB_NAME} — v{DB_VERSION}</Descriptions.Item>
              <Descriptions.Item label="التخزين الدائم">{persistent == null ? '—' : persistent ? 'مُفعل' : 'غير مُفعل (اطلبه من المتصفح عند الحاجة)'}</Descriptions.Item>
              <Descriptions.Item label="الاستهلاك">{quota.usage ? `${(quota.usage / 1024 / 1024).toFixed(2)} MB` : '—'} {quota.quota ? `/ ${(quota.quota / 1024 / 1024).toFixed(0)} MB` : ''} {quota.usageRatio ? <Tag color={quota.usageRatio > 0.8 ? 'error' : 'processing'}>{Math.round(quota.usageRatio * 100)}%</Tag> : null}</Descriptions.Item>
            </Descriptions>
            <Table
              dataSource={STORE_LIST.map((s) => ({ store: s, count: counts[s] ?? 0 }))}
              rowKey="store"
              size="small"
              pagination={false}
              style={{ marginTop: 16 }}
              columns={[
                { title: 'المخزن', dataIndex: 'store', key: 'store', render: (v: string) => <Text code style={{ fontSize: 12 }}>{v}</Text> },
                { title: 'السجلات', dataIndex: 'count', key: 'count', render: (v: number) => <Tag>{v}</Tag> },
              ]}
            />
            <Button onClick={refresh} style={{ marginTop: 12 }}>تحديث</Button>
          </Card>
        </Col>
        <Col xs={24} lg={10}>
          <Card title={<><CloudDownloadOutlined /> {t('settingsBackup')}</>} style={{ borderRadius: tokens.radius.lg }}>
            <Space direction="vertical" style={{ width: '100%' }} size={12}>
              <Button type="primary" icon={<DownloadOutlined />} block onClick={handleExport}>{t('exportBackup')}</Button>
              <Upload.Dragger accept=".json" maxCount={1} showUploadList={false} beforeUpload={(f) => { handleFile(f as File); return false; }}>
                <p><UploadOutlined /> {t('importBackup')}</p>
                <p style={{ color: tokens.color.textMuted, fontSize: 12 }}>JSON فقط — سيتم التحقق قبل الاستيراد</p>
              </Upload.Dragger>
              <Alert type="info" showIcon message={t('importPreview')} description="سيتم عرض معاينة بعد اختيار الملف، مع كشف التكرار والتحقق من السلامة." style={{ borderRadius: 10 }} />
            </Space>
          </Card>

          <Card title={t('settingsRoles')} style={{ borderRadius: tokens.radius.lg, marginTop: 16 }}>
            <Alert type="warning" showIcon message={t('settingsRolesWarning')} style={{ borderRadius: 10, marginBottom: 12 }} />
            <Text type="secondary" style={{ fontSize: 12 }}>الأدوار الحالية تجريبية — سيتم إكمال مصفوفة الصلاحيات في المراحل 3–5. اختيار الدور محلي فقط وليس مصادقة آمنة.</Text>
          </Card>
        </Col>
      </Row>

      {/* File Storage Settings — Stage 2 */}
      <Card title={<><FileZipOutlined /> إعدادات الملفات الذكية — Smart File Storage</>} style={{ borderRadius: tokens.radius.lg, marginTop: 16 }}>
        <Row gutter={[16,16]}>
          <Col xs={24} lg={12}>
            <StorageUsageCard />
            <Card size="small" style={{ marginTop:12, borderRadius:10 }}>
              <Text strong style={{ fontSize:12 }}>الحد الأقصى لحجم الرفع:</Text>
              <div style={{ display:'flex', gap:8, marginTop:8, flexWrap:'wrap' }}>
                {[50,100,200,300,500].map(v=> (
                  <Button key={v} size="small" type={fileSettings.maxMB===v ? 'primary':'default'} onClick={async()=>{
                    try { await setMaxFileSizeMB(v); msgApi.success(`تم تحديث الحد إلى ${v} MB`); refresh(); } catch(e){ msgApi.error((e as Error).message); }
                  }}>{v} MB</Button>
                ))}
                <Tag color="blue" style={{ marginTop:2 }}>الحالي: {fileSettings.maxMB} MB</Tag>
              </div>
              <Alert type="info" showIcon message="500 MB يتطلب فحص الحصة — قد لا تدعمه جميع الأجهزة/المتصفحات. الحد الافتراضي الآمن 100 MB." style={{ marginTop:8, borderRadius:8, fontSize:11 }} />
            </Card>
          </Col>
          <Col xs={24} lg={12}>
            <Card size="small" title="جميع الملفات المرفوعة" style={{ borderRadius:10 }}>
              <FileList refreshKey={filesRefresh} onRefresh={()=> setFilesRefresh(x=>x+1)} />
            </Card>
          </Col>
        </Row>
      </Card>

      <Modal
        open={!!preview}
        onCancel={() => setPreview(null)}
        title={t('importPreview')}
        footer={[
          <Button key="cancel" onClick={() => setPreview(null)}>إلغاء</Button>,
          <Button key="merge" onClick={() => doImport(false)}>استيراد (دمج)</Button>,
          <Button key="overwrite" danger onClick={() => Modal.confirm({ title: 'تأكيد الكتابة فوق البيانات', content: 'سيتم حذف البيانات الحالية في المخازن المستوردة قبل الاستيراد. هل أنت متأكد؟', okText: 'تأكيد', cancelText: 'إلغاء', onOk: () => doImport(true) })}>كتابة فوق البيانات</Button>,
        ]}
        width={640}
      >
        {preview && (
          <div>
            {preview.result.errors.length > 0 && <Alert type="error" showIcon message="أخطاء" description={preview.result.errors.join(' | ')} style={{ marginBottom: 12 }} />}
            {preview.result.warnings.length > 0 && <Alert type="warning" showIcon message="تحذيرات" description={preview.result.warnings.join(' | ')} style={{ marginBottom: 12 }} />}
            <Descriptions size="small" column={2} bordered>
              {Object.entries(preview.result.preview).map(([k, v]) => <Descriptions.Item key={k} label={k}>{v}</Descriptions.Item>)}
            </Descriptions>
          </div>
        )}
      </Modal>
    </div>
  );
}

function SettingOutlinedIcon() {
  return <span style={{ marginInlineEnd: 8 }}>⚙️</span>;
}
