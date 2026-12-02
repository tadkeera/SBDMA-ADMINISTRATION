import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { fmtDate } from '@/lib/utils/formatters';

export function exportReportExcel(bundle: { kpi: Record<string, unknown>; tables: { shipments: Record<string, unknown>[]; batches: Record<string, unknown>[]; quarantines: Record<string, unknown>[]; memos: Record<string, unknown>[]; } }, filename = 'sbdma-report.xlsx') {
  const wb = XLSX.utils.book_new();
  // Summary
  const summary = Object.entries(bundle.kpi).map(([k,v]) => ({ مؤشر: k, القيمة: v }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summary), 'الملخص');
  // Sheets
  if (bundle.tables.shipments.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(bundle.tables.shipments.map((s) => ({
    'رقم الشحنة': s.shipmentNumber, 'المنفذ': s.portNameAr, 'الحالة': s.status, 'المستورد': s.importerName, 'تاريخ الإنشاء': fmtDate(s.createdAt as string, 'ar'),
  }))), 'الشحنات');
  if (bundle.tables.batches.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(bundle.tables.batches.map((b) => ({
    'التشغيلة': b.batchNumber, 'الكمية': b.quantity, 'الحالة': b.status, 'تاريخ الانتهاء': fmtDate(b.expiryDate as string,'ar'),
  }))), 'التشغيلات');
  if (bundle.tables.quarantines.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(bundle.tables.quarantines.map((q) => ({
    'المصدر': q.source, 'الحالة': q.status, 'الكمية': q.quantity, 'التاريخ': fmtDate(q.quarantinedAt as string,'ar'),
  }))), 'الحجر');
  if (bundle.tables.memos.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(bundle.tables.memos.map((m) => ({
    'رقم المذكرة': m.memoNumber, 'النوع': m.memoType, 'الحالة': m.status, 'الإصدار': fmtDate(m.issueDate as string,'ar'), 'الانتهاء': fmtDate(m.expiryDate as string,'ar'),
  }))), 'الإفراج');
  XLSX.writeFile(wb, filename);
}

export function exportReportPdf(bundle: { kpi: Record<string, number>; tables: { shipments: Record<string, unknown>[] } }, filename = 'sbdma-report.pdf') {
  const doc = new jsPDF({ orientation: 'landscape' });
  doc.setFontSize(14);
  doc.text('SBDMA Ports & Clearance — Report (Local-only, not central)', 10, 12);
  doc.setFontSize(9);
  doc.text(`Generated: ${new Date().toISOString()} — IndexedDB local`, 10, 18);
  const kpiRows = Object.entries(bundle.kpi).map(([k,v]) => [k, String(v)]);
  autoTable(doc, { head: [['Indicator','Value']], body: kpiRows, startY: 22, styles: { fontSize: 7 },
    headStyles: { fillColor: [61,82,161] } });
  const y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable?.finalY || 30;
  if (bundle.tables.shipments.length) {
    autoTable(doc, {
      head: [['Shipment','Port','Status','Importer']],
      body: bundle.tables.shipments.slice(0, 100).map((s) => [String(s.shipmentNumber), String(s.portNameAr||''), String(s.status), String(s.importerName||'')]),
      startY: y + 8, styles: { fontSize: 6 }, headStyles: { fillColor: [61,82,161] },
    });
  }
  doc.save(filename);
}
