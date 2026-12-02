import { repos } from '@/lib/db/repositories';
import type { Shipment, Batch, QuarantineCase, ClearanceMemo, Inspection, Sample, LabReport, TemperatureRecord } from '@/lib/db/types';

export type ReportFilters = {
  from?: string;
  to?: string;
  portId?: string;
  status?: string;
  query?: string; // search across shipmentNumber/invoice/product/batch/memo
};

function inRange(date: string | undefined, f: ReportFilters) {
  if (!date) return true;
  const t = new Date(date).getTime();
  if (f.from && t < new Date(f.from).getTime()) return false;
  if (f.to && t > new Date(f.to).getTime()) return false;
  return true;
}

export async function getReportBundle(filters: ReportFilters = {}) {
  const [shipments, batches, quarantines, memos, inspections, samples, labReports, tempRecords, invoices, products] = await Promise.all([
    repos.shipments.getAll() as Promise<Shipment[]>,
    repos.batches.getAll() as Promise<Batch[]>,
    repos.quarantineCases.getAll() as Promise<QuarantineCase[]>,
    repos.clearanceMemos.getAll() as Promise<ClearanceMemo[]>,
    repos.inspections.getAll() as Promise<Inspection[]>,
    repos.samples.getAll() as Promise<Sample[]>,
    repos.labReports.getAll() as Promise<LabReport[]>,
    repos.temperatureRecords.getAll() as Promise<TemperatureRecord[]>,
    repos.invoices.getAll() as unknown as Promise<Record<string, unknown>[]>,
    repos.products.getAll() as unknown as Promise<Record<string, unknown>[]>,
  ]);

  const q = (filters.query || '').trim().toLowerCase();

  const fShipments = shipments.filter((s) => {
    if (!inRange(s.createdAt, filters)) return false;
    if (filters.portId && s.portId !== filters.portId) return false;
    if (filters.status && s.status !== filters.status) return false;
    if (q) {
      const hay = `${s.shipmentNumber} ${s.importerName} ${s.portNameAr} ${s.importApprovalNumber}`.toLowerCase();
      if (!hay.includes(q)) {
        // also check invoices/products/memos for this shipment via containment
        const hasInvoice = invoices.some((inv: unknown) => (inv as { shipmentId: string; invoiceNumber: string }).shipmentId === s.id && (inv as { invoiceNumber: string }).invoiceNumber?.toLowerCase().includes(q));
        const hasProduct = products.some((p: unknown) => (p as { shipmentId: string; nameAr: string }).shipmentId === s.id && (p as { nameAr: string }).nameAr?.toLowerCase().includes(q));
        const hasMemo = memos.some((m) => m.shipmentId === s.id && m.memoNumber.toLowerCase().includes(q));
        const hasBatch = batches.some((b) => b.shipmentId === s.id && b.batchNumber.toLowerCase().includes(q));
        if (!hasInvoice && !hasProduct && !hasMemo && !hasBatch) return false;
      }
    }
    return true;
  });

  const shipmentIds = new Set(fShipments.map((s) => s.id));
  const fBatches = batches.filter((b) => shipmentIds.has(b.shipmentId));
  const fQuarantines = quarantines.filter((qq) => shipmentIds.has(qq.shipmentId));
  const fMemos = memos.filter((m) => shipmentIds.has(m.shipmentId));
  const fInspections = inspections.filter((i) => shipmentIds.has(i.shipmentId));
  const fSamples = samples.filter((s) => shipmentIds.has(s.shipmentId));
  const fLabs = labReports.filter((l) => shipmentIds.has(l.shipmentId));
  const fTemps = tempRecords.filter((t) => shipmentIds.has(t.shipmentId));

  // KPIs
  const kpi = {
    shipments: fShipments.length,
    pendingInspections: fShipments.filter((s) => ['RECEIVED','UNDER_REVIEW','PENDING_INSPECTION'].includes(s.status)).length,
    pendingLab: fBatches.filter((b) => ['PENDING_SAMPLING','LAB_TESTING','TRANSFERRED'].includes(b.status)).length,
    quarantined: fBatches.filter((b) => b.status === 'QUARANTINED').length,
    tempCleared: fShipments.filter((s) => s.status === 'TEMP_CLEARED').length,
    finalCleared: fBatches.filter((b) => b.status === 'FINAL_CLEARED').length,
    expiredMemos: fMemos.filter((m) => m.status === 'EXPIRED').length,
    expiringSoon: fMemos.filter((m) => m.status === 'ISSUED' && m.expiryDate && (new Date(m.expiryDate).getTime() - Date.now()) < 7*24*3600*1000 && (new Date(m.expiryDate).getTime() - Date.now()) > 0).length,
    closed: fShipments.filter((s) => s.status === 'CLOSED').length,
    excursions: fTemps.filter((t) => t.excursionDetected).length,
    labAccepted: fLabs.filter((l) => l.overallResult === 'ACCEPTED').length,
    labRejected: fLabs.filter((l) => l.overallResult === 'REJECTED').length,
  };

  // breakdowns
  const byStatus = Object.entries(fShipments.reduce((acc: Record<string, number>, s) => { acc[s.status] = (acc[s.status]||0)+1; return acc; }, {})).map(([k,v]) => ({ name: k, value: v }));
  const batchByStatus = Object.entries(fBatches.reduce((acc: Record<string, number>, b) => { acc[b.status] = (acc[b.status]||0)+1; return acc; }, {})).map(([k,v]) => ({ name: k, value: v }));
  const quarantineBySource = Object.entries(fQuarantines.reduce((acc: Record<string, number>, q) => { acc[q.source] = (acc[q.source]||0)+1; return acc; }, {})).map(([k,v]) => ({ name: k, value: v }));
  const labByResult = Object.entries(fLabs.reduce((acc: Record<string, number>, l) => { acc[l.overallResult] = (acc[l.overallResult]||0)+1; return acc; }, {})).map(([k,v]) => ({ name: k, value: v }));
  const memosByType = Object.entries(fMemos.reduce((acc: Record<string, number>, m) => { acc[m.memoType] = (acc[m.memoType]||0)+1; return acc; }, {})).map(([k,v]) => ({ name: k, value: v }));

  return {
    kpi,
    breakdowns: { byStatus, batchByStatus, quarantineBySource, labByResult, memosByType },
    tables: {
      shipments: fShipments,
      batches: fBatches,
      quarantines: fQuarantines,
      memos: fMemos,
      inspections: fInspections,
      samples: fSamples,
      labReports: fLabs,
      tempRecords: fTemps,
    },
    meta: { totalShipments: shipments.length, totalBatches: batches.length },
  };
}

export type ReportBundle = Awaited<ReturnType<typeof getReportBundle>>;
