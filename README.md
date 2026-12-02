# SBDMA-ADMINISTRATION

نظام إدارة الرقابة والتفتيش — المنافذ والإفراج الجمركي (Ports & Clearance PWA).

تطبيق ويب تقدمي (PWA) يعمل في المتصفح ويستخدم **IndexedDB** كمخزن بيانات أساسي محلي، مع واجهات عربية RTL وإنجليزية LTR مستوحاة من الهوية البصرية المرفقة (أزرق ملكي #3D52A1) ومحسّنة للاستخدام الرقابي.

## الحالة الحالية — المرحلة السادسة مكتملة

اكتملت **المرحلة السادسة: التقارير والتحليلات (محلية فقط)** على الفرع `feature/ports-clearance-stage-6-reports`:

- **تحليلات محلية:** تجميع من IndexedDB فقط، فلاتر تاريخ/حالة/بحث شامل، KPIs (شحنات/محجور/منتهي/مغلق/تجاوزات/مختبر)، تفصيلات حسب الحالة/المصدر/النتيجة
- **تصدير:** Excel (5 أوراق) + PDF (جدول KPIs + شحنات) مولد في المتصفح بدون رفع
- **77 اختبار** ناجح، بناء ناجح (11 route, `/reports` 239kB)

التقارير:
- [`docs/STAGE_1_REPORT.md`](docs/STAGE_1_REPORT.md) — الاكتشاف والمعمارية
- [`docs/STAGE_2_REPORT.md`](docs/STAGE_2_REPORT.md) — أساس التطبيق وPWA Shell
- [`docs/STAGE_3_REPORT.md`](docs/STAGE_3_REPORT.md) — المجال الأساسي والشحنات
- [`docs/STAGE_4_REPORT.md`](docs/STAGE_4_REPORT.md) — التفتيش والمختبر وسلسلة التبريد
- [`docs/STAGE_5_REPORT.md`](docs/STAGE_5_REPORT.md) — الحجر والإفراج والإغلاق
- [`docs/STAGE_6_REPORT.md`](docs/STAGE_6_REPORT.md) — التقارير والتحليلات
- [`docs/OPEN_ISSUES.md`](docs/OPEN_ISSUES.md) — الأسئلة المفتوحة

## القرار المعماري

تم اعتماد **الخيار B**: تطبيق PWA جديد Local-First في هذا المستودع، مع إعادة استخدام أنماط ووثائق النظام الشقيق `SBDMA-ICMS` دون نسخ البنية الخادمية.

## البدء محلياً

```bash
npm install
npm run dev        # http://localhost:3000
npm run build      # إنتاج
npm run test       # Vitest + fake-indexeddb
npm run typecheck
npm run lint
```

## حدود مهمة

IndexedDB محلي لجهاز/متصفح واحد. لا يوفر مشاركة بين الموظفين، ولا نسخاً مركزياً، ولا سجل تدقيق مركزياً موثوقاً. يجب أن تظهر هذه الحدود داخل التطبيق والوثائق، وأن تُستخدم بيانات Synthetic فقط.

## النشر

يُقترح إنشاء مشروع Vercel جديد لهذا المستودع بعد استقرار المراحل، وعدم الكتابة فوق مشروع `sbdma-icms` الحالي.
