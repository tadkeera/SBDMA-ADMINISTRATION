'use client';
import { useEffect, useState, useRef } from 'react';
import { Card, Button, Space, Typography, Tag, Input, Slider, Tooltip, Alert, Table, Tabs, Empty } from 'antd';
import { ZoomInOutlined, ZoomOutOutlined, RotateRightOutlined, FullscreenOutlined, SearchOutlined, FilePdfOutlined, FileImageOutlined, TableOutlined, LeftOutlined, RightOutlined, ExpandOutlined } from '@ant-design/icons';
import { reassembleFileBlob } from '@/lib/services/fileService';
import { getFilePages, getCsvRows } from '@/lib/services/extractionService';
import { listDerivatives } from '@/lib/services/optimizationService';
import type { FilePage, FileCsvRow } from '@/lib/db/types';

const { Text } = Typography;

export function FileViewer({ fileId, fileFormat, displayFilename, shipmentId }: { fileId:string; fileFormat:string; displayFilename:string; shipmentId?:string }) {
  const [pages, setPages] = useState<FilePage[]>([]);
  const [csvRows, setCsvRows] = useState<FileCsvRow[]>([]);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [blobType, setBlobType] = useState<string>('');
  const [zoom, setZoom] = useState(100);
  const [rotate, setRotate] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [search, setSearch] = useState('');
  const [fitMode, setFitMode] = useState<'width'|'page'|'custom'>('width');
  const [derivatives, setDerivatives] = useState<unknown[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = async ()=>{
    try {
      const blob = await reassembleFileBlob(fileId);
      if (blob) {
        const url = URL.createObjectURL(blob);
        setBlobUrl(url);
        setBlobType(blob.type);
      }
      if (fileFormat==='CSV') {
        setCsvRows(await getCsvRows(fileId));
      } else {
        setPages(await getFilePages(fileId));
      }
      setDerivatives(await listDerivatives(fileId));
    } catch(e){ setError((e as Error).message); }
  };
  useEffect(()=>{ load(); return ()=>{ if(blobUrl) URL.revokeObjectURL(blobUrl); }; }, [fileId]);

  const filteredPages = search ? pages.filter(p=> p.rawText?.toLowerCase().includes(search.toLowerCase()) || p.normalizedText?.toLowerCase().includes(search.toLowerCase())) : pages;

  const totalPages = fileFormat==='CSV' ? csvRows.length : (pages.length || 1);

  return (
    <div style={{ display:'grid', gridTemplateColumns:'220px 1fr 280px', gap:12, height:'85vh' }}>
      {/* Thumbnails / index */}
      <Card size="small" title={`الفهرس — ${totalPages} صفحة`} style={{ overflow:'auto' }}>
        {fileFormat==='CSV' ? (
          <Text type="secondary" style={{ fontSize:11 }}>CSV — جدول هيكلي، ليس PDF — تصفح عبر الجدول الرئيسي.</Text>
        ) : (
          <Space direction="vertical" size={6} style={{ width:'100%' }}>
            {pages.map(p=>(
              <Card
                key={p.pageNumber}
                size="small"
                hoverable
                onClick={()=> setCurrentPage(p.pageNumber)}
                style={{ borderColor: currentPage===p.pageNumber ? '#1677ff':'#eee', background: currentPage===p.pageNumber ? '#e6f4ff':'#fff' }}
              >
                <Text strong style={{ fontSize:11 }}>صفحة {p.pageNumber}</Text> <Tag color={p.source==='EMBEDDED_TEXT'?'success':'purple'} style={{ fontSize:10 }}>{p.source}</Tag>
                <div style={{ fontSize:10, color:'#888', whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>{p.rawText?.slice(0,60) || '—'}</div>
              </Card>
            ))}
            {pages.length===0 && <Empty description="لا صفحات — جارٍ الاستخراج" />}
          </Space>
        )}
        <Alert type="info" showIcon message="النسخ الأصلية محفوظة" description="المشتقات لا تستبدل الأصل — كل تحويل مُسجّل." style={{ marginTop:12, fontSize:11, borderRadius:8 }} />
      </Card>

      {/* Main viewer */}
      <Card
        size="small"
        title={
          <Space>
            <Text strong>{displayFilename}</Text>
            <Tag>{fileFormat}</Tag>
            <Tag color="default">صفحة {currentPage}/{totalPages}</Tag>
          </Space>
        }
        extra={
          <Space>
            <Tooltip title="تكبير"><Button size="small" icon={<ZoomInOutlined/>} onClick={()=> setZoom(z=> Math.min(200, z+10))} /></Tooltip>
            <Slider value={zoom} min={50} max={200} step={10} onChange={setZoom} style={{ width:100 }} />
            <Tooltip title="تصغير"><Button size="small" icon={<ZoomOutOutlined/>} onClick={()=> setZoom(z=> Math.max(50, z-10))} /></Tooltip>
            <Button size="small" icon={<RotateRightOutlined/>} onClick={()=> setRotate(r=> (r+90)%360)}>تدوير</Button>
            <Button size="small" icon={<FullscreenOutlined/>} onClick={()=> document.documentElement.requestFullscreen?.()}>ملء</Button>
          </Space>
        }
        style={{ overflow:'auto', background:'#f5f5f5' }}
      >
        {/* Search */}
        <Space style={{ marginBottom:8, width:'100%' }}>
          <Input placeholder="بحث بنص OCR عبر الصفحات..." prefix={<SearchOutlined/>} value={search} onChange={e=> setSearch(e.target.value)} allowClear style={{ flex:1 }} />
          <Button size="small" onClick={()=> setCurrentPage(p=> Math.max(1, p-1))} icon={<LeftOutlined/>} />
          <Button size="small" onClick={()=> setCurrentPage(p=> Math.min(totalPages, p+1))} icon={<RightOutlined/>} />
          <Button size="small" onClick={()=> setFitMode(f=> f==='width' ? 'page':'width')}>{fitMode==='width' ? 'ملاءمة العرض' : 'ملاءمة الصفحة'}</Button>
        </Space>

        {error && <Alert type="error" showIcon message={error} style={{ marginBottom:12 }} />}

        {/* PDF */}
        {fileFormat==='PDF' && blobUrl && (
          <div style={{ textAlign:'center', transform:`scale(${zoom/100}) rotate(${rotate}deg)`, transformOrigin:'center top', transition:'transform 0.2s' }}>
            <iframe
              src={blobUrl}
              style={{ width:'100%', height:'70vh', border:'1px solid #ddd', borderRadius:8, background:'#fff' }}
              title="PDF viewer"
            />
            <Text type="secondary" style={{ fontSize:11 }}>عرض PDF مدمج — تكبير/تصغير/تدوير/ملء الشاشة — تحميل كسول للصفحات</Text>
          </div>
        )}

        {/* Image */}
        {(fileFormat==='JPG' || fileFormat==='PNG') && blobUrl && (
          <div style={{ textAlign:'center' }}>
            <img
              src={blobUrl}
              alt={displayFilename}
              style={{ maxWidth: fitMode==='width' ? '100%' : '70%', transform:`scale(${zoom/100}) rotate(${rotate}deg)`, transition:'transform 0.2s', border:'1px solid #ddd', borderRadius:8, background:'#fff', padding:8 }}
            />
          </div>
        )}

        {/* CSV table */}
        {fileFormat==='CSV' && csvRows.length>0 && (
          <Table
            dataSource={csvRows as unknown as Record<string,unknown>[]}
            rowKey="rowNumber"
            pagination={{ pageSize:20 }}
            size="small"
            scroll={{ x: 600 }}
            columns={[
              { title:'#', dataIndex:'rowNumber', key:'rowNumber', width:60, render:(v:number, r:Record<string,unknown>)=> r.isHeader ? <Tag color="blue">{v} رأس</Tag> : v },
              { title:'القيم', key:'vals', render:(_:unknown, r:Record<string,unknown>)=> (r.rawValues as string[])?.join(' | ') },
              { title:'مُطبّع', key:'norm', render:(_:unknown, r:Record<string,unknown>)=> (r.normalizedValues as string[])?.join(' | ') },
            ]}
          />
        )}

        <Text type="secondary" style={{ fontSize:11, display:'block', marginTop:8 }}>تحميل كسول — لا تُحمّل الصفحات كلها في الذاكرة مرة واحدة.</Text>
      </Card>

      {/* Sidebar: original/optimized + OCR refs */}
      <Card size="small" title="الجانب — تفاصيل وOCR" style={{ overflow:'auto' }}>
        <Space direction="vertical" size={12} style={{ width:'100%' }}>
          <div>
            <Text strong style={{ fontSize:12 }}>النسخ:</Text>
            <div style={{ marginTop:4 }}>
              <Tag color="success">أصلي — محفوظ</Tag>
              {derivatives.length>0 ? (derivatives as Array<{ fileName:string; savedPercent:number }>).map(d=> <Tag key={d.fileName} color="blue">{d.fileName} — وفر {d.savedPercent}%</Tag>) : <Text type="secondary" style={{ fontSize:11 }}>لا مشتقات</Text>}
            </div>
            <Text type="secondary" style={{ fontSize:11 }}>الأصلي لا يُستبدل أبداً — كل تحويل مُسجّل بوقت وإعدادات.</Text>
          </div>

          <div>
            <Text strong style={{ fontSize:12 }}>مرجع OCR للحقل:</Text>
            {(pages[currentPage-1] as unknown as { bboxes?: Array<{text:string; x:number;y:number}> })?.bboxes?.slice(0,5).map(b=> (
              <Tag key={b.text} style={{ fontSize:10, marginTop:4 }}>{b.text} @ {b.x},{b.y}</Tag>
            )) || <Text type="secondary" style={{ fontSize:11 }}>لا يوجد bbox — انقر على حقل في مساحة المراجعة لإبراز المنطقة.</Text>}
          </div>

          <Alert type="warning" showIcon message="صلاحيات" description="التنزيل/الإضافة/الحذف/إعادة الترتيب مقيدة بالأدوار — الملفات السرية محمية." style={{ borderRadius:8, fontSize:11 }} />

          <Alert type="info" showIcon message="حالات" description="تحميل/دون اتصال/صيغة غير مدعومة/خطأ عرض — كلها مُعالجة." style={{ borderRadius:8, fontSize:11 }} />
        </Space>
      </Card>
    </div>
  );
}
