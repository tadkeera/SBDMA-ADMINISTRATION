import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { fmtDate } from '@/lib/utils/formatters';

function sanitizeSheetName(name: string) { return name.replace(/[\\/*?:\[\]]/g,'_').slice(0,31); }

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

// ── Stage 7 Transit exporters ─────────────────────────────────────
export function exportTransitExcel(bundle: { kpi: Record<string, unknown>; tables: { requests: Record<string,unknown>[]; permits: Record<string,unknown>[]; movements: Record<string,unknown>[]; receipts: Record<string,unknown>[]; incidents: Record<string,unknown>[]; ledgerEntries: Record<string,unknown>[]; batchLedgerSummary: Record<string,unknown>[] } }, filename='sbdma-transit-report.xlsx') {
  const wb = XLSX.utils.book_new();
  const summary = Object.entries(bundle.kpi).map(([k,v])=> ({ 'المؤشر': k, 'القيمة': String(v) }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summary), sanitizeSheetName('الملخص Transit'));
  if (bundle.tables.requests.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(bundle.tables.requests.map((r:any)=> ({ 'رقم الطلب': r.requestNumber, 'الحالة': r.status, 'الشحنة': r.shipmentId?.slice(0,8)||'—', 'من': r.sourceWarehouseId?.slice(0,8), 'إلى': r.receivingWarehouseId?.slice(0,8), 'التاريخ': fmtDate(r.createdAt,'ar') }))), sanitizeSheetName('الطلبات'));
  if (bundle.tables.permits.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(bundle.tables.permits.map((p:any)=> ({ 'رقم التصريح': p.permitNumber, 'الطلب': p.requestId?.slice(0,8), 'الحالة': p.status, 'صالح من': fmtDate(p.validFrom,'ar'), 'ينتهي': fmtDate(p.expiryAt,'ar') }))), sanitizeSheetName('التصاريح'));
  if (bundle.tables.movements.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(bundle.tables.movements.map((m:any)=> ({ 'التصريح': m.permitId?.slice(0,8), 'الحالة': m.status, 'الإرسال': fmtDate(m.dispatchedAt,'ar'), 'المركبة': m.vehicleId?.slice(0,8) }))), sanitizeSheetName('الحركات'));
  if (bundle.tables.receipts.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(bundle.tables.receipts.map((rc:any)=> ({ 'التصريح': rc.permitId?.slice(0,8), 'الحركة': rc.movementId?.slice(0,8), 'الحالة': rc.status, 'الوصول': fmtDate(rc.arrivalAt,'ar') }))), sanitizeSheetName('الاستلام'));
  if (bundle.tables.incidents.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(bundle.tables.incidents.map((ic:any)=> ({ 'النوع': ic.incidentType, 'الوصف': ic.description, 'الحركة': ic.movementId?.slice(0,8)||'—' }))), sanitizeSheetName('الحوادث'));
  if (bundle.tables.ledgerEntries.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(bundle.tables.ledgerEntries.slice(0,2000).map((le:any)=> ({ 'التشغيلة': le.batchId?.slice(0,8), 'النوع': le.entryType, 'Δ': le.quantityDelta, 'التاريخ': fmtDate(le.occurredAt,'ar'), 'المرجع': le.referenceId?.slice(0,8)||'—' }))), sanitizeSheetName('دفتر الأستاذ'));
  if (bundle.tables.batchLedgerSummary.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(bundle.tables.batchLedgerSummary.map((bs:any)=> ({ 'التشغيلة': bs.batchNumber, 'NetEligible': bs.netEligible, 'متاح للحجز': bs.availableToReserve, 'محجوز': bs.activeReserved, 'مرسل': bs.previouslyDispatched, 'قيد النقل': bs.inTransit, 'مستلم': bs.received, 'المواءمة': bs.reconciled? '✓':'✗' }))), sanitizeSheetName('أرصدة التشغيلات'));
  XLSX.writeFile(wb, filename);
}
export function exportTransitPdf(bundle: { kpi: Record<string, unknown>; tables: { requests: Record<string,unknown>[]; ledgerEntries: Record<string,unknown>[] } }, filename='sbdma-transit-report.pdf') {
  const doc = new jsPDF({ orientation: 'landscape' });
  doc.setFontSize(13); doc.text('SBDMA — Transit & Batch Ledger Report (Local-only)', 10, 12);
  doc.setFontSize(8); doc.text(`Generated: ${new Date().toISOString()} — Requested != Authorized != Dispatched != Received (distinct values)`, 10, 18);
  const kpiRows = Object.entries(bundle.kpi).map(([k,v])=> [k, String(v)]);
  autoTable(doc, { head:[['Indicator','Value']], body:kpiRows, startY:22, styles:{ fontSize:6 }, headStyles:{ fillColor:[61,82,161] } });
  const y = (doc as unknown as { lastAutoTable:{ finalY:number } }).lastAutoTable?.finalY || 30;
  if (bundle.tables.requests.length) {
    autoTable(doc, { head:[['Request','Status','Shipment','Created']], body: bundle.tables.requests.slice(0,80).map((r:any)=> [String(r.requestNumber), String(r.status), String(r.shipmentId||'—').slice(0,10), fmtDate(r.createdAt,'ar')]), startY: y+8, styles:{ fontSize:6 }, headStyles:{ fillColor:[61,82,161] } });
  }
  doc.save(filename);
}
export function exportReconciliationPdf(recon: { generatedAt:string; summary:{ totalBatches:number; okCount:number; mismatchCount:number }; rows: Record<string,unknown>[]; note:string }, filename='sbdma-reconciliation-report.pdf') {
  const doc = new jsPDF({ orientation:'landscape' });
  doc.setFontSize(13); doc.text('SBDMA — Ledger Reconciliation Report (Rebuildable Projection vs Computed)', 10, 12);
  doc.setFontSize(8); doc.text(`Generated: ${recon.generatedAt} — Total: ${recon.summary.totalBatches} | OK: ${recon.summary.okCount} | Mismatch: ${recon.summary.mismatchCount}`, 10, 18);
  doc.setFontSize(7); const noteLines = doc.splitTextToSize(recon.note, 280); doc.text(noteLines, 10, 23);
  autoTable(doc, { head:[['Batch','NetEligible','AvailToReserve','InTransit','Received','Reconciled','Mismatches']], body: recon.rows.slice(0,100).map((r:any)=> [String(r.batchNumber), String(r.computedNetEligible), String(r.computedAvailableToReserve), String(r.computedInTransit), String(r.computedReceived), String(r.reconciled), String(r.mismatches).slice(0,40)]), startY: 28 + noteLines.length*4, styles:{ fontSize:6 }, headStyles:{ fillColor:[34,139,34] } });
  doc.save(filename);
}
export function exportOcrBenchmarkPdf(ocr: { generatedAt:string; target:{ fieldExactMatch:number; note:string }; metrics:{ disclaimer:string; cerDefinition:string; werDefinition:string; fieldExactMatchDefinition:string }; breakdownRequired:string[]; currentStatus:{ measured:boolean; engines:string[]; provenance:string; guardrails:string[] }; howToMeasure:string[] }, filename='sbdma-ocr-benchmark.pdf') {
  const doc = new jsPDF({ orientation:'portrait' });
  doc.setFontSize(14); doc.text('SBDMA — OCR Benchmark Report (Stub — Not Measured >90%)', 10, 12);
  doc.setFontSize(8); doc.text(`Generated: ${ocr.generatedAt} — Target: ${ocr.target.fieldExactMatch*100}% field-exact-match`, 10, 18);
  doc.setFontSize(7); doc.text(ocr.metrics.disclaimer, 10, 23, { maxWidth:190 });
  autoTable(doc, { head:[['Metric','Definition']], body: [['CER', ocr.metrics.cerDefinition], ['WER', ocr.metrics.werDefinition], ['Field Exact-Match', ocr.metrics.fieldExactMatchDefinition]], startY: 30, styles:{ fontSize:7 }, headStyles:{ fillColor:[61,82,161] } });
  let y = (doc as unknown as { lastAutoTable:{ finalY:number } }).lastAutoTable?.finalY + 6 || 40;
  doc.setFontSize(8); doc.text('Required breakdown (separate reporting): ' + ocr.breakdownRequired.join(' | '), 10, y, { maxWidth:190 }); y+=8;
  doc.text('Current: measured='+String(ocr.currentStatus.measured)+' | engines: '+ocr.currentStatus.engines.join(', '), 10, y, { maxWidth:190 }); y+=8;
  doc.text('Guardrails: ' + ocr.currentStatus.guardrails.join(' | '), 10, y, { maxWidth:190 }); y+=8;
  doc.setFontSize(9); doc.text('How to Measure (do not claim >90% before this):', 10, y); y+=6;
  ocr.howToMeasure.forEach((step,i)=> { doc.setFontSize(7); const lines=doc.splitTextToSize(`${i+1}. ${step}`, 190); doc.text(lines, 10, y); y+= lines.length*4 +2; if (y>270) { doc.addPage(); y=12; } });
  doc.save(filename);
}
