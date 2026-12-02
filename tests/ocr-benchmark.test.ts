import { describe, it, expect } from 'vitest';
import { computeCER, computeWER, benchmarkFieldAccuracy } from '@/lib/services/extractionService';
import { runBenchmark, syntheticFixtures, syntheticHypotheses, measuredSyntheticReport } from '@/lib/benchmark/ocrBenchmarkRunner';

describe('OCR Benchmark — CER/WER/fieldAccuracy (A3)', () => {
  it('computeCER: exact=0, one substitution ~ 1/len', () => {
    expect(computeCER('abc', 'abc')).toBe(0);
    expect(computeCER('kitten', 'sitten')).toBeCloseTo(1 / 6, 2);
  });

  it('computeWER: word-level', () => {
    expect(computeWER('hello world', 'hello world')).toBe(0);
    expect(computeWER('a b c', 'a x c')).toBeCloseTo(1 / 3, 2);
  });

  it('benchmarkFieldAccuracy: case-insensitive exact-match', () => {
    const refs = [{ key: 'k', value: 'AlJantain' }];
    const hyps = [{ key: 'k', value: 'aljantain' }];
    expect(benchmarkFieldAccuracy(refs, hyps)).toBe(1);
    expect(benchmarkFieldAccuracy(refs, [{ key: 'k', value: 'Other' }])).toBe(0);
  });

  it('runBenchmark: 12 synthetic fixtures, reports by lang/category, does not falsely claim >90% before measurement', () => {
    const truths = syntheticFixtures();
    expect(truths.length).toBe(12);
    // With zero noise, should meet target
    const perfectHyps = truths.map(t => ({ id: t.id, rawText: t.rawText, fields: t.fields }));
    const reportPerfect = runBenchmark(truths, perfectHyps, ['advanced-ocr+ai v2']);
    expect(reportPerfect.meetsTarget).toBe(true); // 1.0 > 0.90
    expect(reportPerfect.overall.fieldAccuracy).toBe(1);
    expect(reportPerfect.byLang.ar.count).toBe(4);
    expect(reportPerfect.byLang.en.count).toBe(4);
    expect(reportPerfect.byLang.mixed.count).toBe(4);
    expect(Object.keys(reportPerfect.byCategory).length).toBeGreaterThanOrEqual(4);

    // With high noise, does NOT meet target
    const noisyHyps = truths.map(t => ({ id: t.id, rawText: 'XXXXXXXX', fields: [] }));
    const reportFail = runBenchmark(truths, noisyHyps);
    expect(reportFail.meetsTarget).toBe(false);
    expect(reportFail.overall.fieldAccuracy).toBe(0);
  });

  it('measuredSyntheticReport: provides engines, provenance, guardrails', () => {
    const r = measuredSyntheticReport();
    expect(r.engines.join(' ')).toMatch(/pdfjs|tesseract/i);
    expect(r.notes.length).toBeGreaterThan(0);
    expect(r.fixtureCount).toBe(12);
    // Must not claim >90% without measurement — flag is derived
    expect(typeof r.meetsTarget).toBe('boolean');
  });

  it('syntheticHypotheses with noise produces realistic CER/WER distribution', () => {
    const truths = syntheticFixtures();
    const hyps = syntheticHypotheses(0.04);
    const report = runBenchmark(truths, hyps);
    // With 4% noise on 12 fixtures, we expect CER ~0.04, not 0 or 1
    expect(report.overall.cer).toBeGreaterThan(0);
    expect(report.overall.cer).toBeLessThan(0.3);
    expect(report.overall.fieldAccuracy).toBeGreaterThan(0);
  });
});
