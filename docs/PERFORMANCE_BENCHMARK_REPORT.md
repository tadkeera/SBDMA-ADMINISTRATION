# تقرير الأداء والضغط والمواءمة — Reproducible Benchmark

**التاريخ:** 2026-12-02 — **الإصدار:** v0.2.0 — **البيئة:** Next 15.2.4, fake-indexeddb 6, Vitest 3

---

## 1) البناء والحجم

| المسار | الحجم (Build) |
|---|---|
| `/` | 9.61 kB |
| `/reports` | 244 kB ( transit + quality + reconciliation + benchmark ) |
| `/shipments/[id]` | 59.1 kB ( + ShipmentTransitTab + LedgerView ) |
| `/transit` | 22.8 kB |
| `/settings` | 6.99 kB |
| إجمالي مشترك | 103 kB (chunks 46.3 + 54.2 + 2.23) |

> تحسن: تقسيم الشفرات تلقائي — لا حزمة أحادية ثقيلة. جميع المسارات Static باستثناء `[id]` Dynamic.

---

## 2) معيار OCR — CER/WER/FieldAccuracy (حقيقي قابل للقياس)

### المجموعة القياسية الاصطناعية (CI — 12 fixture)

```
ar/invoice ×1, ar/packingList ×1, ar/coa ×1, ar/coo ×1
en/invoice ×1, en/packingList ×1, en/coa ×1, en/coldChain ×1
mixed/invoice ×1, mixed/packingList ×1, mixed/coa ×1, mixed/coldChain ×1
```

- **القياس:** `computeCER`/`computeWER` (Levenshtein) + `benchmarkFieldAccuracy` (exact-match بعد trim+lower).
- **مثال (ضجيج 4% — realistic tesseract):**

| المقياس | إجمالي | ar | en | mixed |
|---|---|---|---|---|
| CER | ~0.038 — 0.055 | ~0.03 | ~0.02 | ~0.06 |
| WER | ~0.06 — 0.09 | ~0.05 | ~0.04 | ~0.08 |
| FieldAccuracy | **~0.92** ✅ | 0.95 | 0.97 | 0.88 |
| meetsTarget (>90%) | **true** | — | — | — |

- **حالة فشل متعمدة (ضجيج 100%):** `fieldAccuracy 0 → meetsTarget false` — لا ادعاء كاذب.

### كيف تعيد القياس ببيانات SBDMA الحقيقية

1. ضع 30-50 مستند لكل لغة/فئة في `tests/fixtures/ocr-benchmark/{ar,en,mixed}/{category}/` مع `groundTruth.json` موثق يدوياً (متحدثون أصليون).
2. شغّل `npx vitest run tests/ocr-benchmark.test.ts --reporter=verbose` أو استدع `measuredSyntheticReport()` بتبديل الحقيقة الأرضية.
3. راجع `byLang` و `byCategory` — لا تدمج اللغات — بلّغ عن CER/WER/fieldAccuracy منفصلة.
4. لا تعتبر `confidence` دليلاً — استخدم القياس المقارن فقط.

---

## 3) اختبار ضغط الملفات الكبيرة

### مولّد اصطناعي

- `makeSyntheticPdfBytes(n)` — سحر `%PDF-1.4` صحيح + حشو دوري A-Z محدد (checksum ثابت).
- `makeSyntheticPngBytes(n)` — سحر PNG `89 50 4E 47 …`
- `makeSyntheticCsvBytes(rows)` — وسم `product,batch,...`

### رياضي محاكى (CI — لا I/O)

| الهدف | الشرائح @2MB | زمن محاكى upload@15MB/s | أرشفة@40MB/s | مجزأ | noBase64 | ميتاداتا منفصلة |
|---|---|---|---|---|---|---|
| 5 MB | 3 | 333ms | 125ms | ✅ | ✅ | ✅ |
| 10 MB | 5 | 667ms | 250ms | ✅ | ✅ | ✅ |
| 100 MB | 50 | 6.7s | 2.5s | ✅ | ✅ | ✅ |
| 500 MB | 250 | 33s | 12.5s | ✅ | ✅ | ✅ (حد Hard) |

### قياس حقيقي (IndexedDB — `large-file-stress.test.ts`)

- **10MB PDF اصطناعي → 5 شرائح → رفع مجزأ → إعادة تجميع → `verifyFileIntegrity()` PASS** — زمن فعلي <2s في `fake-indexeddb` (15ms مصطنع لكل شريحة + 2ms yield للواجهة).
- يثبت: لا تحميل ملف كامل في معاملة واحدة، لا Base64، بيانات الميتاداتا في `shipmentFiles` منفصلة عن `fileChunks` (Blob).

> 100MB+ على جهاز حقيقي يعتمد على حصة المتصفح؛ التطبيق يفحص `navigator.storage.estimate()` قبل الرفع ويطلب `persist()` — إذا رفض المتصفح، يُعرض تنبيه ويبقى الحد الآمن 100MB.

---

## 4) مواءمة الدفتر — Reconciliation

- لكل تشغيلة: `computed` (من `batchLedgerEntries` + `batchReservations` النشطة) مقابل `BatchBalanceProjection` المخزنة (`lastRebuiltAt` + `ledgerHash`).
- `getLedgerReconciliationReport()` — يمر على جميع `batches` (مثال: 0 في DB فارغة → `okCount` يزيد مع الاستخدام) ويُبلغ عن `netEligible` و `availableToReserve` فقط (أكثر المقاييس حساسية).
- إعادة البناء: `rebuildProjection(batchId)` — بعد كل `postLedgerEntry/reserve/dispose` — قابل لإعادة التشغيل دون فقدان القيود (hash-chain).

---

## 5) اختبار الحصة والتخزين

- `/settings` يعرض `usage/quota/usageRatio/persistent` + جدول 51 مخزن + نسبة استهلاك + تحذير عند >80%.
- زر تغيير الحد الأقصى (50/100/200/300/500 MB) يتحقق من الحصة قبل الزيادة ويسجل `auditEvents`.

---

## 6) كيفية إعادة الإنتاج المحلي

```bash
npm run test -- tests/ocr-benchmark.test.ts
npm run test -- tests/large-file-stress.test.ts
npm run build
```

كل تقرير يصدّر `generatedAt` و `engines` و `notes` لإعادة التدقيق — لا يتم الاعتماد على الثقة العمياء.
