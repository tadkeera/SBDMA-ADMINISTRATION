'use client';
import { useEffect, useState } from 'react';
import { Card, Row, Col, Statistic, Table, Input, DatePicker, Select, Button, Alert, Typography, Space, Tag, Tabs } from 'antd';
import { BarChartOutlined, DownloadOutlined, FileExcelOutlined, FilePdfOutlined, SwapRightOutlined, AuditOutlined } from '@ant-design/icons';
import { useLocale } from '@/i18n/useLocale';
import { tokens } from '@/ui/theme/tokens';
import { getReportBundle, type ReportBundle } from '@/lib/services/reportService';
import { SimpleBar } from '@/ui/components/SimpleBar';
import { exportReportExcel, exportReportPdf } from '@/lib/utils/exporters';
import { fmtDate } from '@/lib/utils/formatters';
import Link from 'next/link';
import { TransitDashboard } from '@/ui/components/Reports/TransitDashboard';

const { Title, Text } = Typography;

export default function ReportsPage() {
  const { t } = useLocale();
  const [bundle, setBundle] = useState<ReportBundle | null>(null);
  const [filters, setFilters] = useState<{ from?: string; to?: string; query?: string; status?: string }>({});
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    const b = await getReportBundle(filters);
    setBundle(b);
    setLoading(false);
  };
  useEffect(() => { load(); }, [filters]);

  const upd = (patch: Partial<typeof filters>) => setFilters((f) => ({ ...f, ...patch }));

  return (
    <div>
      <Title level={4} style={{ color: tokens.color.primary }}><BarChartOutlined /> {t('reportsTitle') as string}</Title>
      <Text type="secondary">{t('reportsSubtitle') as string} — {t('localReportNote') as string}</Text>
      <Alert type="info" showIcon message="تقارير النقل والمواءمة وOCR — حزمة الإصدار" description="تبويب النقل يعرض لوحة B17 كاملة + تصدير Excel/PDF + تقرير المواءمة + تقرير OCR benchmark. الشحنة → المنتج → التشغيلة → الدفتر → الطلب → التصريح → الحركة → نقطة التفتيش → الاستلام (drill-down)." style={{ marginTop: 12, borderRadius: 12 }} />

      <Tabs
        defaultActiveKey="shipments"
        style={{ marginTop: 12 }}
        items={[
          {
            key:'shipments', label:<><BarChartOutlined/> الشحنات والجودة</>, children: (
              <div>
                <Card style={{ borderRadius: tokens.radius.lg }}>
                  <Space wrap>
                    <Input placeholder={t('searchAll') as string} allowClear style={{ minWidth: 280 }} onChange={(e) => upd({ query: e.target.value || undefined })} />
                    <DatePicker placeholder={t('from') as string} onChange={(d) => upd({ from: d?.toISOString() })} />
                    <DatePicker placeholder={t('to') as string} onChange={(d) => upd({ to: d?.toISOString() })} />
                    <Select allowClear placeholder="الحالة" style={{ minWidth: 160 }} onChange={(v) => upd({ status: v })} options={[{ value: 'RECEIVED', label: 'واردة' }, { value: 'TEMP_CLEARED', label: 'مؤقت' }, { value: 'CLOSED', label: 'مغلقة' }, { value: 'UNDER_REVIEW', label: 'قيد المراجعة' }]} />
                    <Button type="primary" icon={<DownloadOutlined />} onClick={() => bundle && exportReportExcel(bundle as unknown as { kpi: Record<string, unknown>; tables: { shipments: Record<string, unknown>[]; batches: Record<string, unknown>[]; quarantines: Record<string, unknown>[]; memos: Record<string, unknown>[]; } })}><FileExcelOutlined /> {t('exportExcel') as string}</Button>
                    <Button icon={<FilePdfOutlined />} onClick={() => bundle && exportReportPdf(bundle as unknown as { kpi: Record<string, number>; tables: { shipments: Record<string, unknown>[] } })}>{t('exportPdf') as string}</Button>
                  </Space>
                </Card>

                {!bundle || loading ? <Card style={{ marginTop: 12, borderRadius: 12 }}><Text>تحميل...</Text></Card> : (
                  <>
                    <Row gutter={[16, 16]} style={{ marginTop: 12 }}>
                      <Col xs={12} md={6}><Card style={{ borderRadius: 12 }}><Statistic title={t('kpiShipments') as string} value={bundle.kpi.shipments} prefix={<BarChartOutlined />} /></Card></Col>
                      <Col xs={12} md={6}><Card style={{ borderRadius: 12 }}><Statistic title={t('kpiQuarantined') as string} value={bundle.kpi.quarantined} valueStyle={{ color: tokens.color.error }} /></Card></Col>
                      <Col xs={12} md={6}><Card style={{ borderRadius: 12 }}><Statistic title={t('kpiExpired') as string} value={bundle.kpi.expiredMemos} valueStyle={{ color: tokens.color.error }} /></Card></Col>
                      <Col xs={12} md={6}><Card style={{ borderRadius: 12 }}><Statistic title={t('kpiExpiringSoon') as string} value={bundle.kpi.expiringSoon} valueStyle={{ color: tokens.color.warning }} /></Card></Col>
                      <Col xs={12} md={6}><Card style={{ borderRadius: 12 }}><Statistic title={t('kpiClosed') as string} value={bundle.kpi.closed} valueStyle={{ color: tokens.color.success }} /></Card></Col>
                      <Col xs={12} md={6}><Card style={{ borderRadius: 12 }}><Statistic title={t('kpiExcursions') as string} value={bundle.kpi.excursions} /></Card></Col>
                      <Col xs={12} md={6}><Card style={{ borderRadius: 12 }}><Statistic title={t('kpiLabRejected') as string} value={bundle.kpi.labRejected} valueStyle={{ color: tokens.color.error }} /></Card></Col>
                      <Col xs={12} md={6}><Card style={{ borderRadius: 12 }}><Statistic title="مؤقت/إفراج" value={`${bundle.kpi.tempCleared}/${bundle.kpi.finalCleared}`} /></Card></Col>
                    </Row>

                    <Row gutter={[16, 16]} style={{ marginTop: 12 }}>
                      <Col xs={24} md={12}><Card title={t('breakdownStatus') as string} style={{ borderRadius: 12 }}><SimpleBar data={bundle.breakdowns.byStatus} /></Card></Col>
                      <Col xs={24} md={12}><Card title={t('breakdownBatch') as string} style={{ borderRadius: 12 }}><SimpleBar data={bundle.breakdowns.batchByStatus} color={tokens.color.warning} /></Card></Col>
                      <Col xs={24} md={8}><Card title={t('breakdownQuarantine') as string} style={{ borderRadius: 12 }}><SimpleBar data={bundle.breakdowns.quarantineBySource} color={tokens.color.quarantine} /></Card></Col>
                      <Col xs={24} md={8}><Card title={t('breakdownLab') as string} style={{ borderRadius: 12 }}><SimpleBar data={bundle.breakdowns.labByResult} color="#722ed1" /></Card></Col>
                      <Col xs={24} md={8}><Card title={t('breakdownMemo') as string} style={{ borderRadius: 12 }}><SimpleBar data={bundle.breakdowns.memosByType} color={tokens.color.success} /></Card></Col>
                    </Row>

                    <Card title={`${t('detailedTable') as string} — ${bundle.tables.shipments.length} شحنة`} style={{ marginTop: 12, borderRadius: 12 }}>
                      <Table
                        dataSource={bundle.tables.shipments as unknown as Record<string, unknown>[]}
                        rowKey="id"
                        size="small"
                        pagination={{ pageSize: 10 }}
                        scroll={{ x: 800 }}
                        columns={[
                          { title: 'رقم الشحنة', dataIndex: 'shipmentNumber', key: 'shipmentNumber', render: (v: string, r: Record<string, unknown>) => <Link href={`/shipments/${r.id}`}><Text strong style={{ color: tokens.color.primary }}>{v}</Text></Link> },
                          { title: 'المنفذ', dataIndex: 'portNameAr', key: 'portNameAr' },
                          { title: 'الحالة', dataIndex: 'status', key: 'status', render: (v: string) => <Tag>{v}</Tag> },
                          { title: 'المستورد', dataIndex: 'importerName', key: 'importerName', ellipsis: true },
                          { title: 'تاريخ الإنشاء', dataIndex: 'createdAt', key: 'createdAt', render: (v: string) => fmtDate(v, 'ar') },
                        ]}
                      />
                      <Alert type="info" showIcon message={t('localReportNote') as string} style={{ marginTop: 12, borderRadius: 12 }} />
                    </Card>

                    <Row gutter={[16, 16]} style={{ marginTop: 12 }}>
                      <Col xs={24} md={12}>
                        <Card title="التشغيلات" style={{ borderRadius: 12 }}>
                          <Table dataSource={bundle.tables.batches as unknown as Record<string, unknown>[]} rowKey="id" size="small" pagination={{ pageSize: 5 }} columns={[
                            { title: 'التشغيلة', dataIndex: 'batchNumber', key: 'batchNumber' },
                            { title: 'الكمية', dataIndex: 'quantity', key: 'quantity' },
                            { title: 'الحالة', dataIndex: 'status', key: 'status', render: (v: string) => <Tag>{v}</Tag> },
                          ]} />
                        </Card>
                      </Col>
                      <Col xs={24} md={12}>
                        <Card title="مذكرات الإفراج" style={{ borderRadius: 12 }}>
                          <Table dataSource={bundle.tables.memos as unknown as Record<string, unknown>[]} rowKey="id" size="small" pagination={{ pageSize: 5 }} columns={[
                            { title: 'رقم المذكرة', dataIndex: 'memoNumber', key: 'memoNumber' },
                            { title: 'النوع', dataIndex: 'memoType', key: 'memoType', render: (v: string) => <Tag color={v === 'TEMPORARY' ? 'warning' : 'success'}>{v}</Tag> },
                            { title: 'الحالة', dataIndex: 'status', key: 'status', render: (v: string) => <Tag color={v === 'EXPIRED' ? 'error' : 'processing'}>{v}</Tag> },
                          ]} />
                        </Card>
                      </Col>
                    </Row>
                  </>
                )}
              </div>
            )
          },
          {
            key:'transit', label:<><SwapRightOutlined/> النقل — Transit & Ledger</>, children: <TransitDashboard />
          },
        ]}
      />
    </div>
  );
}
