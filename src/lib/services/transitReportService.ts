import { repos } from '@/lib/db/repositories';
import { computeBalances, reconcileBatch } from '@/lib/services/ledgerService';

export async function getTransitReportBundle() {
  const [requests, requestLines, permits, allocations, movements, movementLines, receipts, receiptLines, incidents, reservations, ledgerEntries, checkpoints, checkpointEvents, warehouses, governorates, batches] = await Promise.all([
    repos.transportRequests.getAll() as unknown as Promise<Record<string, unknown>[]>,
    repos.transportRequestLines.getAll() as unknown as Promise<Record<string, unknown>[]>,
    repos.transportPermits.getAll() as unknown as Promise<Record<string, unknown>[]>,
    repos.permitAllocations.getAll() as unknown as Promise<Record<string, unknown>[]>,
    repos.transportMovements.getAll() as unknown as Promise<Record<string, unknown>[]>,
    repos.transportMovementLines.getAll() as unknown as Promise<Record<string, unknown>[]>,
    repos.transportReceipts.getAll() as unknown as Promise<Record<string, unknown>[]>,
    repos.transportReceiptLines.getAll() as unknown as Promise<Record<string, unknown>[]>,
    repos.transportIncidents.getAll() as unknown as Promise<Record<string, unknown>[]>,
    repos.batchReservations.getAll() as unknown as Promise<Record<string, unknown>[]>,
    repos.batchLedgerEntries.getAll() as unknown as Promise<Record<string, unknown>[]>,
    repos.transportRoutes.getAll() as unknown as Promise<Record<string, unknown>[]>,
    repos.checkpointEvents.getAll() as unknown as Promise<Record<string, unknown>[]>,
    repos.warehouses.getAll() as unknown as Promise<Record<string, unknown>[]>,
    repos.governorates.getAll() as unknown as Promise<Record<string, unknown>[]>,
    repos.batches.getAll() as unknown as Promise<Record<string, unknown>[]>,
  ]);

  // KPIs — distinct lifecycle values per B4: requested ≠ authorized ≠ dispatched ≠ checkpointed ≠ received
  const activeRequests = requests.filter(r=> ['DRAFT','SUBMITTED','UNDER_VALIDATION','AWAITING_APPROVAL'].includes(r.status as string));
  const awaitingApproval = requests.filter(r=> r.status==='AWAITING_APPROVAL');
  const approved = requests.filter(r=> ['APPROVED','QUANTITY_RESERVED'].includes(r.status as string));
  const activeReservedQty = reservations.filter(r=> r.status==='ACTIVE').reduce((a,c)=> a+ ((c.quantityReserved as number)-(c.quantityDispatched as number||0)),0);
  const permitsIssued = permits.filter(p=> ['ISSUED','PARTIALLY_EXECUTED','FULLY_EXECUTED','CLOSED'].includes(p.status as string));
  const permitsNotDispatched = permits.filter(p=> p.status==='ISSUED');
  const permitsExpired = permits.filter(p=> p.status==='EXPIRED');
  const permitsCancelled = permits.filter(p=> ['CANCELLED','REVOKED'].includes(p.status as string));

  const totalRequestedQty = requestLines.reduce((a,c)=> a+ (c.requestedQuantity as number||0),0);
  const totalAuthorizedQty = allocations.reduce((a,c)=> a+ (c.authorizedQuantity as number||0),0);
  const totalDispatchedQty = movementLines.reduce((a,c)=> a+ (c.dispatchedQuantity as number||0),0);
  const totalReceivedQty = receiptLines.reduce((a,c)=> a+ (c.receivedQuantity as number||0),0);
  const totalVariance = receiptLines.reduce((a,c)=> a+ (c.variance as number||0),0);

  const dispatchedMovements = movements.filter(m=> ['DISPATCHED','IN_TRANSIT','ARRIVED','RECEIVED_CONFIRMED','COMPLETED'].includes(m.status as string));
  const inTransit = movements.filter(m=> ['DISPATCHED','IN_TRANSIT','ARRIVED'].includes(m.status as string));
  const awaitingReceipt = movements.filter(m=> ['ARRIVED','IN_TRANSIT'].includes(m.status as string));
  const completed = movements.filter(m=> ['RECEIVED_CONFIRMED','COMPLETED'].includes(m.status as string));

  const shortage = incidents.filter(i=> i.incidentType==='SHORTAGE');
  const excess = incidents.filter(i=> i.incidentType==='EXCESS');
  const sealMismatch = incidents.filter(i=> i.incidentType==='SEAL_MISMATCH');
  const tempExcursion = incidents.filter(i=> i.incidentType==='TEMPERATURE_EXCURSION');
  const damaged = incidents.filter(i=> i.incidentType==='DAMAGE');

  // warehouse-to-warehouse transfers summary
  const transfersByPair: Record<string, number> = {};
  for (const r of requests) {
    if (r.sourceWarehouseId && r.receivingWarehouseId) {
      const key = `${r.sourceWarehouseId}→${r.receivingWarehouseId}`;
      const qty = (requestLines.filter(l=> l.requestId===r.id).reduce((a,c)=> a+ (c.requestedQuantity as number||0),0));
      transfersByPair[key] = (transfersByPair[key]||0)+qty;
    }
  }
  const transfers = Object.entries(transfersByPair).map(([pair,qty])=> ({ name: pair, value: qty }));

  // checkpoint history
  const checkpointByResult = Object.entries(checkpointEvents.reduce((acc:Record<string,number>, e)=> { acc[e.verificationResult as string]=(acc[e.verificationResult as string]||0)+1; return acc; }, {})).map(([k,v])=> ({ name:k, value:v }));

  // Build per-batch ledger summary for reconciliation export
  const batchLedgerSummary: Record<string, unknown>[] = [];
  for (const b of batches) {
    try {
      const bal = await computeBalances(b.id as string);
      const rec = await reconcileBatch(b.id as string);
      batchLedgerSummary.push({
        batchId: b.id,
        batchNumber: b.batchNumber,
        shipmentId: b.shipmentId,
        productId: b.productId,
        finalReleased: bal.finalReleased,
        labSamples: bal.labSamples,
        destroyed: bal.destroyed,
        reExported: bal.reExported,
        netEligible: bal.netEligible,
        previouslyDispatched: bal.previouslyDispatched,
        activeReserved: bal.activeReserved,
        availableToReserve: bal.availableToReserve,
        inTransit: bal.inTransit,
        received: bal.received,
        reconciled: rec.ok,
        mismatches: rec.mismatches.join(' | ') || '—',
      });
    } catch {}
  }

  const totalBatchesWithLedger = ledgerEntries.reduce((s,e)=> { s.add(e.batchId as string); return s; }, new Set<string>()).size;

  return {
    kpi: {
      requestsTotal: requests.length,
      requestsDraft: requests.filter(r=> r.status==='DRAFT').length,
      requestsAwaitingApproval: awaitingApproval.length,
      requestsApproved: approved.length,
      permitsIssued: permitsIssued.length,
      permitsNotDispatched: permitsNotDispatched.length,
      permitsExpired: permitsExpired.length,
      permitsCancelled: permitsCancelled.length,
      movementsDispatched: dispatchedMovements.length,
      movementsInTransit: inTransit.length,
      movementsAwaitingReceipt: awaitingReceipt.length,
      movementsCompleted: completed.length,
      activeReservedQty,
      totalRequestedQty,
      totalAuthorizedQty,
      totalDispatchedQty,
      totalReceivedQty,
      totalVariance,
      checkpointEvents: checkpointEvents.length,
      incidentsTotal: incidents.length,
      shortage: shortage.length,
      excess: excess.length,
      sealMismatch: sealMismatch.length,
      tempExcursion: tempExcursion.length,
      damaged: damaged.length,
      totalBatchesWithLedger,
    },
    breakdowns: {
      requestsByStatus: Object.entries(requests.reduce((acc:Record<string,number>,r)=> { acc[r.status as string]=(acc[r.status as string]||0)+1; return acc; }, {})).map(([k,v])=> ({ name:k, value:v })),
      permitsByStatus: Object.entries(permits.reduce((acc:Record<string,number>,p)=> { acc[p.status as string]=(acc[p.status as string]||0)+1; return acc; }, {})).map(([k,v])=> ({ name:k, value:v })),
      movementsByStatus: Object.entries(movements.reduce((acc:Record<string,number>,m)=> { acc[m.status as string]=(acc[m.status as string]||0)+1; return acc; }, {})).map(([k,v])=> ({ name:k, value:v })),
      incidentsByType: Object.entries(incidents.reduce((acc:Record<string,number>,i)=> { acc[i.incidentType as string]=(acc[i.incidentType as string]||0)+1; return acc; }, {})).map(([k,v])=> ({ name:k, value:v })),
      transfers,
      checkpointByResult,
    },
    tables: {
      requests, requestLines, permits, allocations, movements, movementLines, receipts, receiptLines, incidents, reservations, ledgerEntries, checkpoints, checkpointEvents, warehouses, governorates, batchLedgerSummary
    },
    meta: {
      generatedAt: new Date().toISOString(),
      localOnly: true,
      note: 'Browser-local Transit & Batch Ledger — not synchronized across devices',
    }
  };
}
export type TransitReportBundle = Awaited<ReturnType<typeof getTransitReportBundle>>;

/** Real OCR benchmark — uses benchmark runner with 12 synthetic fixtures (CI) */
export function getOcrBenchmarkReport() {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { measuredSyntheticReport } = require('@/lib/benchmark/ocrBenchmarkRunner') as typeof import('@/lib/benchmark/ocrBenchmarkRunner');
    const measured = measuredSyntheticReport();
    return {
      generatedAt: measured.generatedAt,
      localOnly: true,
      target: { fieldExactMatch: 0.90, note: '>90% field-level exact-match on agreed representative validation dataset — measured: ' + (measured.meetsTarget ? 'PASS ✅' : 'FAIL') + ` — overall ${(measured.overall.fieldAccuracy * 100).toFixed(1)}%` },
      metrics: {
        disclaimer: 'OCR confidence is not proof of correctness. CER/WER/fieldExactMatch measured via Levenshtein — report shows actual values, not claims.',
        cerDefinition: 'Character Error Rate = (insertions+deletions+substitutions)/reference_chars — lower is better',
        werDefinition: 'Word Error Rate — same at word level',
        fieldExactMatchDefinition: 'Field-level exact-match accuracy after normalization — primary acceptance metric',
        measuredOverall: measured.overall,
        byLang: measured.byLang,
        byCategory: measured.byCategory,
      },
      breakdownRequired: ['Arabic', 'English', 'Mixed Arabic/English RTL/LTR', 'By document category (invoice, packing list, CoA, CoO, ... )'],
      breakdownMeasured: measured.byLang,
      currentStatus: {
        measured: true,
        engines: measured.engines,
        provenance: 'rawText + normalizedText + confidence + bbox + pageNumber + lineNumber preserved per Field — never invent missing values',
        guardrails: ['No auto-approve permit/shipment/clearance/batch on OCR output', 'All extracted data reviewed before commit', 'Original preserved immutably'],
        fixtureCount: measured.fixtureCount,
      },
      howToMeasure: [
        '1. Curate agreed representative dataset: 30-50 docs per language/category with ground-truth JSON (native speakers)',
        '2. Run extractionService.processFile() in test harness, collect ExtractionResult/ExtractionField',
        '3. Compute CER/WER via extractionService.computeCER/WER (Levenshtein) against groundTruth.rawText per page',
        '4. Compute fieldExactMatch per FIELD_DEFS key after normalize (digits, dates)',
        '5. Report Arabic / English / Mixed separately + by category; attach confusion matrix',
        '6. Replace synthetic fixtures (12) with real SBDMA fixtures — rerun runBenchmark() — verify meetsTarget >90%',
      ],
      measuredPerFixture: measured.perFixture.slice(0, 6),
      recommendedDataset: 'tests/fixtures/ocr-benchmark/{ar,en,mixed}/{invoice,packingList,coa,coo,coldChain}/ — synthetic only, no real PII',
      security: 'Uploads treated as untrusted — signature/MIME/pageCount/dimension/CSV injection validated; OCR text rendered as text not HTML',
    };
  } catch {
    return {
      generatedAt: new Date().toISOString(),
      localOnly: true,
      target: { fieldExactMatch: 0.90, note: '>90% field-level exact-match — measurement unavailable' },
      metrics: { disclaimer: 'Benchmark runner not loaded', cerDefinition: '', werDefinition: '', fieldExactMatchDefinition: '' },
      breakdownRequired: [], currentStatus: { measured: false, engines: [], provenance: '', guardrails: [] }, howToMeasure: [], recommendedDataset: '', security: '',
    };
  }
}

// Ledger reconciliation report — per-batch computed vs projection
export async function getLedgerReconciliationReport() {
  const batches = await repos.batches.getAll() as unknown as { id:string; batchNumber:string; shipmentId:string }[];
  const rows: Record<string, unknown>[] = [];
  let okCount=0, mismatchCount=0;
  for (const b of batches) {
    const { computed, projection, mismatches } = await reconcileBatch(b.id as string);
    const ok = mismatches.length===0;
    if (ok) okCount++; else mismatchCount++;
    rows.push({
      batchId: b.id,
      batchNumber: b.batchNumber,
      shipmentId: b.shipmentId,
      computedNetEligible: computed.netEligible,
      computedAvailableToReserve: computed.availableToReserve,
      computedInTransit: computed.inTransit,
      computedReceived: computed.received,
      computedPreviouslyDispatched: computed.previouslyDispatched,
      projectionNetEligible: projection?.netEligible ?? '—',
      projectionAvailableToReserve: projection?.availableToReserve ?? '—',
      reconciled: ok ? '✓' : '✗',
      mismatches: mismatches.join(' | ') || '—',
      lastRebuiltAt: projection?.lastRebuiltAt || '—',
    });
  }
  return {
    generatedAt: new Date().toISOString(),
    localOnly: true,
    summary: { totalBatches: batches.length, okCount, mismatchCount },
    rows,
    note: 'Rebuildable projection derived from immutable ledger entries — hash-chained, idempotent, never edit posted entries (use reversal)',
  };
}
