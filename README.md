# SBDMA-ADMINISTRATION

نظام إدارة الرقابة والتفتيش — المنافذ والإفراج الجمركي (Ports & Clearance PWA).

تطبيق ويب تقدمي (PWA) يعمل في المتصفح ويستخدم **IndexedDB** كمخزن بيانات أساسي محلي، مع واجهات عربية RTL وإنجليزية LTR مستوحاة من الهوية البصرية المرفقة (أزرق ملكي #3D52A1) ومحسّنة للاستخدام الرقابي.

## الحالة الحالية — المرحلة الثانية مكتملة

اكتملت **المرحلة الثانية: أساس التطبيق وPWA Shell** على الفرع `feature/ports-clearance-stage-2-foundation`:

- App Shell متجاوب (Sidebar أزرق ملكي RTL + Header + Content)، لوحة تحكم، شحنات، إعدادات، صفحات دون اتصال.
- PWA كامل: `manifest.json` + `sw.js` + أيقونات 192/512/maskable + Offline fallback.
- IndexedDB مركزي: `sbdma-ports-clearance-db` v1، 23 Object Store، فهارس، ترحيلات آمنة، معاملات ذرية، معالجة Quota/Blocked/Abort.
- طبقة Domain: State Machines، Validators (Zod)، Permissions (Deny-by-Default).
- i18n خارجي (ar/en) + Design Tokens + تنسيقات Asia/Aden.
- نسخ احتياطي/استعادة: JSON + SHA-256 + معاينة + تحقق صارم.
- بيانات تجريبية Synthetic فقط.

التقارير:
- [`docs/STAGE_1_REPORT.md`](docs/STAGE_1_REPORT.md) — الاكتشاف والمعمارية
- [`docs/STAGE_2_REPORT.md`](docs/STAGE_2_REPORT.md) — أساس التطبيق وPWA Shell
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

يُقترح إنشاء مشروع Vercel جديد لهذا المستودع بعد استقرار المرحلة 2/3، وعدم الكتابة فوق مشروع `sbdma-icms` الحالي.
