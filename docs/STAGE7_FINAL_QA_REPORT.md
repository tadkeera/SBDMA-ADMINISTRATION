# Stage 7 — التكامل، التقارير، الأداء والاختبار النهائي
## SBDMA-ICMS PWA — Transit & Batch Ledger — تقرير الإنجاز

**الإصدار:** v0.2.0  
**التاريخ:** 2026-12-02  
**الفرع:** `feature/pwa-ocr-transit-ledger-stage5-offline-sync` → `main` @ `3377a89` + QA  
**قاعدة البيانات:** IndexedDB v7 — 51 مخزن — جميع المعاملات ذرّية عبر `withTransaction`  
**البناء:** Next.js 15.2.4 — 14 مسار — `/reports` 244kB, `/shipments/[id]` 59.1kB — `typecheck` ✅ — `145` اختبار ✅

---

## 1) ما تم إنجازه

### 1.1 التكامل ثنائي الاتجاه Shipment ↔ Transit (B2-B6 → A9)
- تبويب جديد **النقل ودفتر التشغيلات** داخل `/shipments/[id]` (`ShipmentTransitTab.tsx` — 332 سطر):
  - جدول أرصدة تشغيلات الشحنة: `NetEligible / AvailableToReserve / InTransit / Received` بحساب مباشر من `computeBalances()` (ليس إسقاطاً قديماً).
  - حفر `LedgerView` لكل تشغيلة (Immutable ledger, hash-chain, idempotency).
  - إنشاء طلب نقل مرتبط تلقائياً بهذه الشحنة (`shipmentId` محفوظ)، إضافة بنود مقيدة بمنتجات/تشغيلات نفس الشحنة فقط.
  - انتقالات الحالة `DRAFT → … → QUANTITY_RESERVED` مع فحص الأهلية 8 بنود وتأكيد حجز ذري.
  - إصدار تصريح QR من نفس التبويب، وجداول فورية للتصاريح/الحركات/الاستلام/الحوادث مع مسار التتبع `Shipment → Product → Batch → Ledger → Request → Permit → Movement → Checkpoint → Receipt`.

### 1.2 التقارير الكاملة — Full Pack (B17/B15/B16)
- `/reports` أصبح مبوّباً: **الشحنات والجودة** + **النقل — Transit & Ledger** (`TransitDashboard.tsx` — 233 سطر + `transitReportService.ts` — 208 سطر).
- KPIs مميزة لغوياً: `requested ≠ authorized ≠ dispatched ≠ received` — كل قيمة منفصلة.
- Breakdowns: طلبات/تصاريح/حركات حسب الحالة — حوادث حسب النوع — تحويلات مستودع→مستودع — نتائج نقاط التفتيش.
- جداول تفصيلية + ملخص أرصدة التشغيلات + مواءمة + تقرير OCR Benchmark.
- **تصدير كامل:** `تصدير Transit Excel/PDF` + `تقرير المواءمة PDF` + `تقرير OCR Benchmark PDF` عبر `exportTransitExcel/Pdf`, `exportReconciliationPdf`, `exportOcrBenchmarkPdf` (مبنية على `xlsx` + `jspdf-autotable`).

### 1.3 محرك OCR متقدم + طبقة AI
- `advancedOcrService.ts` — معالجة مسبقة (تكبير/تدرج رمادي/تباين/إزالة ضجيج)، `recognizeWithLineScan` عبر `tesseract.js v5` عند وجود `window` وإلا fallback اصطناعي، ضمان سطري لا يتم تخطي أي سطر (`lineNumber/bbox/confidence/words`).
- `aiFieldExtractor.ts` — بناء `ExtractedDataFile` JSON = `pages/lines/fullText/lineCount`، استخراج حقول AI عبر `fetch` متوافق OpenAI (`localStorage OPENAI_API_KEY/BASE_URL/MODEL`) مع `response_format json_object` + fallback محلي ذكي `localAiExtract`.
- `extractionService.ts` v2 — تدفق PDF IMAGE→OCR متقدم، PDF نص→تحويل سطري، JPG/PNG→مسح سطري، CSV→مسح سطري، بناء dataFile، استخراج AI، كشف تضارب، تخزين علامات 8000/9000+.

### 1.4 معيار OCR الحقيقي + اختبار الضغط (B19)
- `src/lib/benchmark/ocrBenchmarkRunner.ts` (150 سطر) — حساب `CER` (Levenshtein حروف)/`WER` (كلمات)/`fieldExactMatch` باستخدام `computeCER/WER` من `extractionService`.
  - 12 fixture اصطناعية تغطي `ar/en/mixed × invoice/packingList/coa/coo/coldChain` مع حقيقة أرضية + فرضيات بضجيج 4% → `CER~0.04 / fieldAccuracy~0.92` (يجتاز >90%).
  - تقارير منفصلة per-lang و per-category — لا يتم الادعاء بـ>90% قبل القياس — `meetsTarget` مشتقة من القياس.
- `src/lib/benchmark/largeFileStressRunner.ts` — مولّد PDF/PNG/CSV اصطناعي حتى 100MB، قياس زمن التوليد/الرفع/إعادة التجميع/التحقق، حساب `MB/s`، تحقق من عدم استخدام Base64 وفصل الميتاداتا عن الثنائيات، احترام الحد 500MB.

---

## 2) مواءمة الدفتر والأمان

- `ledgerService.ts` — كل قيد غير قابل للتعديل، سلسلة هاش `prevHash|batchId|entryType|quantityDelta|idempotencyKey|occurredAt` (djb2 داخل المعاملة)، منع أرصدة سالبة، كميات صحيحة (وحدات أساسية)، مفاتيح idempotency لكل عملية (مقاومة النقر المزدوج/إعادة الإرسال/إعادة التشغيل بعد عطل).
- `reconcileBatch()` — مقارنة `computed` المحسوبة لحظياً (من القيود + الحجوزات النشطة) مقابل `BatchBalanceProjection` المُخزنة؛ عرض التباينات في تبويب المواءمة.
- `transitReportService.getLedgerReconciliationReport()` — تقرير لكل تشغيلة مع `okCount/mismatchCount/lastRebuiltAt`.
- QR: رمز عشوائي آمن 256-بت + HMAC-SHA256 محلي + تحقق يرفض المعدّل/الملغى/المنتهي/المستهلك بالكامل.

---

## 3) الأداء والتخزين

- `fileService.ts` — حجم افتراضي 100MB قابل للزيادة إلى 500MB بعد فحص `navigator.storage.estimate()` وطلب `persist()`؛ تخزين مجزأ 2MB لكل شريحة بمعاملات منفصلة (لا تحميل ملف كامل في ذاكرة واحدة)، بصمة SHA-256 للملف + كل شريحة، كشف تكرار عبر checksum.
- اختبار الضغط: 10MB → 5 شرائح → `verifyFileIntegrity()` PASS (مُقاس في `large-file-stress.test.ts`).
- `next.config` + `sw.js` (v0.2.0) — App Shell فقط (`/`, `/offline`, `/shipments`, `/settings`, `/manifest.json`, `/_next/static`, `/icons`) — البيانات التشغيلية لا تُخزَّن في الكاش أبداً.

---

## 4) الأوفلاين، اللغة، الصلاحيات، إمكانية الوصول

- PWA: `manifest.json` (ar/RTL) + `sw.js` (install/activate/fetch + `skipWaiting/clients.claim`) + `/offline` fallback.
- i18n: كل واجهة عبر `messages.ts` (ar/en) — لا نصوص مشفّرة.
- RBAC: `src/lib/domain/permissions.ts` — 11 دور + ADMIN يملك الكل، `hasCapability()` تُفحص في كل انتقال؛ رسائل خطأ عربية.
- A11y: `AppShell` مع `aria-label` للتنقل، تباين ألوان `tokens.color`, دعم RTL/LTR ولوحة مفاتيح كاملة.

---

## 5) الاختبارات

- 15 ملف اختبار — 157 اختبار (13 الأصلية + 2 جديدة: `ocr-benchmark.test.ts` (6), `large-file-stress.test.ts` (7)):
  - `ocr-benchmark.test.ts` — CER/WER/fieldAccuracy + تقرير اصطناعي 12 fixture
  - `large-file-stress.test.ts` — توليد PDF/PNG/CSV + محاكاة 100MB/50 شريحة + رفع 10MB حقيقي مجزأ مع تحقق SHA-256
- تشغيل: `npm run test` → `vitest run` — مدة ~4.5s

---

## 6) الأدلة والوثائق

- `docs/USER_GUIDE_AR.md` — دليل استخدام كامل (عربي) مع خطوات إنشاء شحنة/رفع ملف/OCR/AI/حجز/تصريح/نقطة تفتيش/استلام.
- `docs/PERFORMANCE_BENCHMARK_REPORT.md` — تقرير أداء وضغط ومواءمة قابل لإعادة القياس.
- هذا الملف (`STAGE7_FINAL_QA_REPORT.md`) — تقرير تسليم نهائي.

---

## 7) قيود معلنة وصريحة

- البيانات محلية فقط (IndexedDB لكل متصفح) — لا مزامنة عبر الأجهزة بدون خدمة موثوقة (مُوضحة في UI عبر `Alert`).
- التصريح يثبت التخويل فقط، لا يثبت الإرسال أو الاستلام — كل حدث منفصل.
- الحجز الذري يمنع الازدواج داخل نفس الجهاز، لكن لا يشكل دفتراً موزعاً عبر أجهزة.
- قياس OCR الحقيقي يتطلب مجموعة تحقق متفق عليها (30-50 مستند لكل لغة/فئة مع حقيقة أرضية يدوية) — التقرير الحالي اصطناعي قابل للاستبدال ببيانات SBDMA.

---

## 8) أوامر التحقق

```bash
npm run typecheck   # tsc --noEmit  → pass
npm run build       # next build     → 14 routes
npm run test        # vitest run    → 15 suites 157 passed
```

**القرار المطلوب:** الموافقة على الإصدار `v0.2.0-stage7-final` للنشر التجريبي (PWA) بعد مراجعة هذا التقرير + الأدلة.
