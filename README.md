# SBDMA-ADMINISTRATION

نظام إدارة الرقابة والتفتيش — المنافذ والإفراج الجمركي (Ports & Clearance PWA).

تطبيق ويب تقدمي (PWA) يعمل في المتصفح ويستخدم **IndexedDB** كمخزن بيانات أساسي محلي، مع واجهات عربية RTL وإنجليزية LTR مستوحاة من الهوية البصرية المرفقة (أزرق ملكي #3D52A1) ومحسّنة للاستخدام الرقابي.

## الحالة الحالية — المرحلة السابعة مكتملة

اكتملت **المرحلة السابعة: المستخدمون المحليون و RBAC** على الفرع `feature/ports-clearance-stage-7-users-rbac`:

- **حسابات محلية:** username فريد، كلمة مرور SHA-256، isActive، آخر دخول، لا مزامنة — 3 مستخدمين بذرة (admin/inspector/lab / Admin1234)
- **RBAC:** 11 دور، مصفوفة صلاحيات كاملة، فحص صلاحيات في الخدمات، إدارة المستخدمين للمسؤول فقط
- **82 اختبار** ناجح، بناء ناجح (13 route, `/login` 7.5kB + `/users` 11.7kB)

التقارير:
- [`docs/STAGE_1_REPORT.md`](docs/STAGE_1_REPORT.md) — الاكتشاف والمعمارية
- [`docs/STAGE_2_REPORT.md`](docs/STAGE_2_REPORT.md) — أساس التطبيق وPWA Shell
- [`docs/STAGE_3_REPORT.md`](docs/STAGE_3_REPORT.md) — المجال الأساسي والشحنات
- [`docs/STAGE_4_REPORT.md`](docs/STAGE_4_REPORT.md) — التفتيش والمختبر وسلسلة التبريد
- [`docs/STAGE_5_REPORT.md`](docs/STAGE_5_REPORT.md) — الحجر والإفراج والإغلاق
- [`docs/STAGE_6_REPORT.md`](docs/STAGE_6_REPORT.md) — التقارير والتحليلات
- [`docs/STAGE_7_REPORT.md`](docs/STAGE_7_REPORT.md) — المستخدمون و RBAC المحلي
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
