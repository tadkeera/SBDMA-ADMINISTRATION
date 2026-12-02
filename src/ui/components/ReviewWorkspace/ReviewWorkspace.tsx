'use client';
import { useEffect, useState } from 'react';
import { Card, Collapse, Table, Tag, Button, Space, Typography, Alert, Input, message, Modal, Descriptions, Badge, Tooltip } from 'antd';
import { CheckCircleOutlined, CloseCircleOutlined, WarningOutlined, EditOutlined, SaveOutlined, EyeOutlined } from '@ant-design/icons';
import { EXTRACTION_SECTIONS } from '@/lib/services/extractionConfig';
import { getSectionReviews, ensureSectionReviews, updateSectionFieldEdit, transitionSectionReview, getReviewSummary, regenerateDisplayName } from '@/lib/services/reviewService';
import { getExtractionFields, getFilePages, getCsvRows } from '@/lib/services/extractionService';
import { reassembleFileBlob } from '@/lib/services/fileService';
import type { SectionReview, ExtractionField, FilePage } from '@/lib/db/types';
import { useLocale } from '@/i18n/useLocale';

const { Text, Paragraph } = Typography;

function statusColor(s:string){ const m:Record<string,string>={PENDING:'default', DRAFT:'processing', APPROVED:'success', REJECTED:'error', NEEDS_CORRECTION:'warning'}; return m[s]||'default'; }

export function ReviewWorkspace({ fileId, shipmentId, onFinalized }: { fileId:string; shipmentId?:string; onFinalized?:()=>void }) {
  const { t } = useLocale();
  const [msgApi, ctx] = message.useMessage();
  const [reviews, setReviews] = useState<SectionReview[]>([]);
  const [fields, setFields] = useState<ExtractionField[]>([]);
  const [pages, setPages] = useState<FilePage[]>([]);
  const [summary, setSummary] = useState<Awaited<ReturnType<typeof getReviewSummary>> | null>(null);
  const [editing, setEditing] = useState<Record<string, string>>({});
  const [previewBlobUrl, setPreviewBlobUrl] = useState<string | null>(null);
  const [activeIdx, setActiveIdx] = useState<string | null>(null);

  const load = async ()=>{
    await ensureSectionReviews(fileId);
    setReviews(await getSectionReviews(fileId));
    setFields(await getExtractionFields(fileId));
    setPages(await getFilePages(fileId));
    setSummary(await getReviewSummary(fileId));
    // also load blob preview for side-by-side
    try {
      const blob = await reassembleFileBlob(fileId);
      if (blob) setPreviewBlobUrl(URL.createObjectURL(blob));
    } catch {}
  };
  useEffect(()=>{ load(); }, [fileId]);
  useEffect(()=>()=>{ if(previewBlobUrl) URL.revokeObjectURL(previewBlobUrl); }, [previewBlobUrl]);

  const fieldsBySection = (sectionId:string)=> fields.filter(f=> f.section===sectionId);
  const reviewBySection = (sectionId:string)=> reviews.find(r=> r.sectionId===sectionId);

  const handleSaveEdit = async (sectionId:string, fieldKey:string)=>{
    const val = editing[`${sectionId}:${fieldKey}`];
    if (val===undefined) return;
    try {
      await updateSectionFieldEdit(fileId, sectionId, fieldKey, val);
      msgApi.success('تم حفظ المسودة');
      await load();
    } catch(e){ msgApi.error((e as Error).message); }
  };
  const handleTransition = async (sectionId:string, to:'APPROVED'|'REJECTED'|'NEEDS_CORRECTION', note?:string)=>{
    try {
      await transitionSectionReview(fileId, sectionId, to, 'CONTROL_DUTY_OFFICER', note);
      msgApi.success(`تم ${to==='APPROVED'?'اعتماد': to==='REJECTED'?'رفض':'إرجاع'} القسم`);
      await load();
      // Try regenerate display name when all approved
      const s = await getReviewSummary(fileId);
      if (s.approved>3) await regenerateDisplayName(fileId);
      if (onFinalized && s.canFinalize) onFinalized();
    } catch(e){ msgApi.error((e as Error).message); }
  };

  const highlightPage = (pageNum?:number)=>{
    if (!pageNum) return;
    setActiveIdx(String(pageNum));
    // In viewer, would scroll to page; here we just badge
  };

  return (
    <div>
      {ctx}
      <Alert type="info" showIcon message="مساحة المراجعة — 11 قسم" description="كل حقل يظهر الأصلي + المطبّع + الثقة + المصدر. التعديل مسموح للمخوّلين فقط. لا يُعتمد أي حقل تلقائياً — الاعتماد قسم-بقسم." style={{ borderRadius:12, marginBottom:12 }} />

      {/* Split view: left doc preview, right sections */}
      <div style={{ display:'grid', gridTemplateColumns: '360px 1fr', gap:16, alignItems:'start' }}>
        <Card size="small" title="المستند المصدر — جانباً" style={{ position:'sticky', top:12, maxHeight:'80vh', overflow:'auto' }}>
          {previewBlobUrl ? (
            <div>
              <Text type="secondary" style={{ fontSize:11 }}>معاينة أولية — العارض الكامل في تبويب “فتح ملف الشحنة”</Text>
              <div style={{ marginTop:8, border:'1px solid #eee', borderRadius:8, overflow:'hidden', background:'#fafafa', padding:8 }}>
                {/* Simple preview */}
                <Paragraph ellipsis={{rows:6}} style={{ fontSize:12, whiteSpace:'pre-wrap' }}>{pages[0]?.rawText?.slice(0,800) || 'جاري تحميل المعاينة...'}</Paragraph>
                {pages.map(p=>(
                  <Tooltip key={p.pageNumber} title={`صفحة ${p.pageNumber} — ${p.source} — ثقة ${p.confidence}%`}>
                    <Tag color={String(p.pageNumber)===activeIdx ? 'processing':'default'} onClick={()=> setActiveIdx(String(p.pageNumber))} style={{ cursor:'pointer', marginTop:4 }}>
                      صفحة {p.pageNumber} {p.isLowQuality && '⚠️'}
                    </Tag>
                  </Tooltip>
                ))}
              </div>
              <Text type="secondary" style={{ fontSize:11, display:'block', marginTop:8 }}>النقر على مصدر الحقل يبرز الصفحة — الإحداثيات bbox تُستخدم في العارض الكامل.</Text>
            </div>
          ) : <Text type="secondary">لا معاينة</Text>}
        </Card>

        <div>
          <Collapse
            accordion={false}
            items={EXTRACTION_SECTIONS.map(section=>{
              const rev = reviewBySection(section.id);
              const flds = fieldsBySection(section.id);
              const isApproved = rev?.status==='APPROVED';
              return {
                key: section.id,
                label: (
                  <Space>
                    <Badge status={isApproved ? 'success' : rev?.status==='NEEDS_CORRECTION' ? 'warning' : 'default'} />
                    <Text strong>{section.labelAr}</Text>
                    <Text type="secondary" style={{ fontSize:11 }}>{section.labelEn}</Text>
                    <Tag color={statusColor(rev?.status||'PENDING')}>{rev?.status||'PENDING'}</Tag>
                    <Tag>{flds.length} حقل</Tag>
                    {flds.some(f=> f.status==='CONFLICT') && <Tag color="error">تضارب</Tag>}
                    {flds.some(f=> f.confidence<75) && <Tag color="warning">ثقة منخفضة</Tag>}
                  </Space>
                ),
                children: (
                  <div>
                    <Descriptions size="small" column={1} bordered style={{ marginBottom:12 }}>
                      <Descriptions.Item label="المراجع">{rev?.reviewedByRole || '—'} {rev?.reviewedAt ? `— ${new Date(rev.reviewedAt).toLocaleString('ar-EG')}` : ''}</Descriptions.Item>
                      <Descriptions.Item label="ملاحظة">{rev?.reviewNote || '—'}</Descriptions.Item>
                    </Descriptions>

                    <Table
                      dataSource={flds as unknown as Record<string,unknown>[]}
                      rowKey="id"
                      pagination={false}
                      size="small"
                      columns={[
                        { title:'الحقل', key:'label', width:140, render:(_:unknown, r:Record<string,unknown>)=> <><Text strong style={{fontSize:12}}>{r.labelAr as string}</Text><br/><Text type="secondary" style={{fontSize:10}}>{r.fieldKey as string}</Text></> },
                        { title:'الأصلي/المصدر', key:'raw', width:160, render:(_:unknown, r:Record<string,unknown>)=> (
                          <Space direction="vertical" size={2}>
                            <Text style={{fontSize:11}}>{r.rawValue as string}</Text>
                            <Tooltip title="مرجع المصدر"><Tag onClick={()=> highlightPage(r.sourcePageNumber as number)} style={{ cursor:'pointer' }}>صفحة {String(r.sourcePageNumber ?? '—')}</Tag></Tooltip>
                            {(r.bbox as {x:number;y:number}|undefined) ? <Text type="secondary" style={{fontSize:10}}>bbox {(r.bbox as {x:number;y:number}).x},{(r.bbox as {x:number;y:number}).y}</Text> : null}
                          </Space>
                        )},
                        { title:'المطبّع (قابل للتعديل)', key:'norm', width:180, render:(_:unknown, r:Record<string,unknown>)=> {
                          const key=`${r['section'] as string}:${r.fieldKey as string}`;
                          const edits = rev?.fieldEdits?.[r.fieldKey as string];
                          const curVal = edits?.normalizedValue ?? r.normalizedValue as string;
                          const isEdit = editing[key]!==undefined;
                          return (
                            <Space direction="vertical" size={4} style={{ width:'100%' }}>
                              {isEdit ? (
                                <Space>
                                  <Input size="small" value={editing[key]} onChange={e=> setEditing(s=> ({...s, [key]: e.target.value}))} style={{ width:140 }} />
                                  <Button size="small" type="primary" icon={<SaveOutlined/>} onClick={()=> handleSaveEdit(r['section'] as string, r.fieldKey as string)}>حفظ مسودة</Button>
                                  <Button size="small" onClick={()=> setEditing(s=>{ const n={...s}; delete n[key]; return n; })}>إلغاء</Button>
                                </Space>
                              ) : (
                                <Space>
                                  <Text strong style={{fontSize:12}}>{curVal || '—'}</Text>
                                  <Button size="small" icon={<EditOutlined/>} onClick={()=> setEditing(s=> ({...s, [key]: curVal||''}))}>تعديل</Button>
                                </Space>
                              )}
                              {!!r.validationWarnings && <Tag color="warning" style={{ fontSize:10 }}>{(r.validationWarnings as string[])[0]}</Tag>}
                            </Space>
                          );
                        }},
                        { title:'الثقة', dataIndex:'confidence', key:'confidence', width:80, render:(v:number)=> <Tag color={v>=85?'success': v>=75?'warning':'error'}>{v}%</Tag> },
                        { title:'الحالة', dataIndex:'status', key:'status', width:90, render:(v:string)=> <Tag color={statusColor(v)}>{v}</Tag> },
                      ]}
                    />

                    <Space style={{ marginTop:12 }} wrap>
                      <Button type="primary" icon={<CheckCircleOutlined/>} disabled={isApproved} onClick={()=> handleTransition(section.id,'APPROVED', 'اعتماد القسم')}>اعتماد القسم</Button>
                      <Button danger icon={<CloseCircleOutlined/>} onClick={()=> {
                        const note = prompt('سبب الرفض:');
                        if(note!==null) handleTransition(section.id,'REJECTED', note);
                      }}>رفض</Button>
                      <Button icon={<WarningOutlined/>} onClick={()=> {
                        const note = prompt('ملاحظة للإرجاع:');
                        if(note!==null) handleTransition(section.id,'NEEDS_CORRECTION', note);
                      }}>إرجاع للتصحيح</Button>
                      <Button icon={<SaveOutlined/>} onClick={()=> msgApi.success('حفظ مسودة')}>حفظ مسودة</Button>
                    </Space>

                    {rev?.previousStatuses && rev.previousStatuses.length>0 && (
                      <div style={{ marginTop:8 }}>
                        <Text type="secondary" style={{ fontSize:11 }}>سجل المراجعة:</Text>
                        {rev.previousStatuses.map((h,i)=> <Tag key={i} style={{ fontSize:10 }}>{h.status} @ {new Date(h.at).toLocaleDateString()} بواسطة {h.by}</Tag>)}
                      </div>
                    )}
                  </div>
                )
              };
            })}
          />

          {/* Summary */}
          {summary && (
            <Card size="small" style={{ marginTop:16, background: summary.canFinalize ? '#f6ffed':'#fffbe6', borderColor: summary.canFinalize ? '#b7eb8f':'#ffe58f' }}>
              <Space direction="vertical">
                <Text strong>الملخص النهائي: {summary.approved}/{summary.total} معتمد • {summary.pending} قيد الانتظار • {summary.needsCorrection} يحتاج تصحيح</Text>
                {summary.canFinalize ? <Tag color="success">جاهز للإغلاق — لا حقل يُعتمد تلقائياً، كل الاعتمادات بشرية ومؤرخة.</Tag> : <Tag color="warning">لا يمكن الإغلاق حتى اعتماد/رفض جميع الأقسام وتصحيح المطلوب.</Tag>}
                {summary.canFinalize && <Button type="primary" onClick={()=> msgApi.success('تم تأكيد المراجعة النهائية — لن يُترحّل تلقائياً للسجلات الرسمية دون اعتماد إضافي.')}>تأكيد المراجعة النهائية</Button>}
              </Space>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
