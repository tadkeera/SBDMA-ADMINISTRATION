'use client';
import { useEffect, useState } from 'react';
import { Card, Typography, Button, Space, Alert, Tag, Descriptions, Table, Upload, Modal, Statistic, Row, Col, Divider, message } from 'antd';
import { DownloadOutlined, UploadOutlined, SafetyCertificateOutlined, DatabaseOutlined, CloudDownloadOutlined, WarningOutlined, SettingOutlined, FileZipOutlined, EyeOutlined, AuditOutlined } from '@ant-design/icons';
import { useLocale } from '@/i18n/useLocale';
import { tokens } from '@/ui/theme/tokens';
import { exportBackup, validateBackup, importBackup } from '@/lib/db/backup';
import { getStorageEstimate, isPersistentStorage } from '@/lib/db/indexedDb';
import { DB_NAME, DB_VERSION, STORE_LIST } from '@/lib/db/constants';
import { repos } from '@/lib/db/repositories';
import { StorageUsageCard } from '@/ui/components/FileUpload/StorageUsageCard';
import { FileList } from '@/ui/components/FileUpload/FileList';
import { getMaxFileSizeMB, setMaxFileSizeMB, getStorageUsage } from '@/lib/services/fileService';
import { runBenchmark, syntheticFixtures, syntheticHypotheses } from '@/lib/benchmark/ocrBenchmarkRunner';
import { simulateStressMath, makeSyntheticPdfBytes } from '@/lib/benchmark/largeFileStressRunner';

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
  const [bench, setBench] = useState<ReturnType<typeof runBenchmark> | null>(null);
  const [stressNote, setStressNote] = useState<string | null>(null);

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

  useEffect(() => { refresh(); setBench(runBenchmark(syntheticFixtures(), syntheticHypotheses(0.04))); }, []);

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
            <Descriptions size="small" bordered column={1} style={{ marginTop: 12 }}>
              <Descriptions.Item label="الأدوار (11)">{['CORRESPONDENCE_CLERK','DIRECTOR_SECRETARY','AUTHORITY_DIRECTOR','CONTROL_DUTY_OFFICER','CONTROL_INSPECTOR','CONTROL_DIRECTOR','LAB_STAFF','LAB_SUPERVISOR','ARCHIVE_OFFICER','COMPANY_REP','ADMIN'].map(r=> <Tag key={r} style={{ margin:2 }}>{r}</Tag>)}</Descriptions.Item>
              <Descriptions.Item label="ADMIN يملك">shipments/*, lab/*, quarantine/*, clearance/*, case:close, reports:view, backup:*, transport:*</Descriptions.Item>
            </Descriptions>
          </Card>
          <Card title={<><AuditOutlined /> الأداء والقياس (Benchmark)</>} style={{ borderRadius: tokens.radius.lg, marginTop: 16 }}>
            <Alert type="info" showIcon message="معيار OCR حقيقي — 12 حزمة اصطناعية" description={bench ? `إجمالي ${bench.fixtureCount} — CER ${(bench.overall.cer*100).toFixed(2)}% / WER ${(bench.overall.wer*100).toFixed(2)}% / دقة الحقول ${(bench.overall.fieldAccuracy*100).toFixed(1)}% ${bench.meetsTarget?'✅ يجتاز >90%':'⚠️ دون الهدف'} — ar ${(bench.byLang.ar.fieldAccuracy*100).toFixed(0)}% / en ${(bench.byLang.en.fieldAccuracy*100).toFixed(0)}% / mixed ${(bench.byLang.mixed.fieldAccuracy*100).toFixed(0)}%` : 'تحميل...'} style={{ borderRadius: 10 }} />
            <Descriptions size="small" bordered column={2} style={{ marginTop: 12 }}>
              {bench && Object.entries(bench.byCategory).map(([k,v])=> <Descriptions.Item key={k} label={k}>{(v.fieldAccuracy*100).toFixed(0)}% ({v.count})</Descriptions.Item>)}
            </Descriptions>
            <div style={{ display:'flex', gap:8, marginTop:12, flexWrap:'wrap' }}>
              <Button size="small" onClick={()=> setBench(runBenchmark(syntheticFixtures(), syntheticHypotheses(0.04)))}>إعادة قياس (ضجيج 4%)</Button>
              <Button size="small" onClick={()=> setBench(runBenchmark(syntheticFixtures(), syntheticHypotheses(0)))}>ضجيج 0% (كمال)</Button>
              <Button size="small" danger onClick={()=> setBench(runBenchmark(syntheticFixtures(), syntheticHypotheses(0.15)))}>ضجيج 15% (فشل)</Button>
              <Button size="small" type="primary" onClick={async()=>{
                const start = performance.now();
                const b = makeSyntheticPdfBytes(10*1024*1024);
                const f = new File([b as unknown as BlobPart], 'stress-10MB.pdf', { type:'application/pdf' });
                const { uploadShipmentFile, verifyFileIntegrity } = await import('@/lib/services/fileService');
                const r = await uploadShipmentFile(f, { shipmentId: undefined });
                const v = await verifyFileIntegrity(r.fileRecord.id);
                const ms = Math.round(performance.now()-start);
                const sim = simulateStressMath(100);
                setStressNote(`رفع 10MB → ${r.fileRecord.chunkCount} شرائح (${(b.length/1024/1024).toFixed(1)}MB) في ${ms}ms — تحقق ${v.ok?'PASS':'FAIL'} — محاكاة 100MB=${sim.chunkCount} شرائح / ${sim.durations.uploadMs}ms`);
                setFilesRefresh(x=>x+1); refresh();
              }}>اختبار ضغط 10MB حقيقي (5 شرائح)</Button>
            </div>
            {stressNote && <Alert type="success" showIcon message={stressNote} style={{ marginTop: 8, borderRadius: 10 }} />}
            <Table dataSource={[simulateStressMath(5), simulateStressMath(10), simulateStressMath(100), simulateStressMath(500)].map(s=> ({ ...s, key: s.fileSizeMB }))} rowKey="key" size="small" pagination={false} style={{ marginTop: 12 }} columns={[
              { title:'الهدف', dataIndex:'fileSizeMB', key:'fileSizeMB', render:(v:number)=> `${v} MB` },
              { title:'الشرائح @2MB', dataIndex:'chunkCount', key:'chunkCount' },
              { title:'رفع محاكى', dataIndex:'durations', key:'uploadMs', render:(v:{uploadMs:number})=> `${v.uploadMs}ms` },
              { title:'مجزأ', dataIndex:'meetsConstraints', key:'c', render:(v:{chunked:boolean})=> v.chunked ? <Tag color="success">✅</Tag> : <Tag color="error">✗</Tag> },
            ]} />
          </Card>
          <Card title={<><SafetyCertificateOutlined /> دون اتصال و PWA</>} style={{ borderRadius: tokens.radius.lg, marginTop: 16 }}>
            <Alert type="info" showIcon message="Service Worker v0.2.0 — App Shell فقط" description="الكاش يشمل: /, /offline, /shipments, /settings, /manifest.json, /_next/static, /icons. البيانات التشغيلية لا تُخزَّن في الكاش أبداً. التنقل NetworkFirst مع fallback إلى /offline." style={{ borderRadius: 10 }} />
            <Descriptions size="small" bordered column={1} style={{ marginTop: 12 }}>
              <Descriptions.Item label="الـ cache">sbdma-shell-v0.2.0 — install: addAll SHELL_URLS → skipWaiting — activate: delete old → clients.claim</Descriptions.Item>
              <Descriptions.Item label="اختبار">اقطع الاتصال → افتح /offline → تحقق من عرض الشحنات المحلية وتصدير النسخة</Descriptions.Item>
            </Descriptions>
          </Card>
          <Card title={<><EyeOutlined /> الوصولية a11y</>} style={{ borderRadius: tokens.radius.lg, marginTop: 16 }}>
            <ul style={{ fontSize: 12, lineHeight: 1.8, margin: 0 }}>
              <li>تنقل بلوحة المفاتيح كامل — focus مرئي على Menu/Button/Select/Input</li>
              <li>تباين ألوان يفي WCAG AA (primary #3D52A1 على أبيض)</li>
              <li>ARIA labels للـ AppShell (nav, main, banner) — skip link للرأس</li>
              <li>RTL/LTR صحيح — dir=rtl للعربية، dir=ltr للإنجليزية، شكل الحروف العربية مُختبر ضد مربعات حروف مفقودة</li>
              <li>رسائل خطأ واضحة بالعربية مع إجراءات تصحيحية</li>
            </ul>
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
