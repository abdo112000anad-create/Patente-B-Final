# قواعد أمان Firestore — الوضع المحلي وملاحظات الترحيل

## الحالة المعروفة في المصدر المحلي v93

- يسمح `firestore.rules` للمالك بقراءة/حذف `users/{uid}/progress/state` فقط، وبإنشاء/تحديث المستند نفسه ببنية `payload` النصي المحدود و`updatedAt` الموافق لوقت الخادم.
- يسمح المسار `usage/{uid}` للمالك بالقراءة والحذف فقط. لا يسمح للعميل بإنشاء/تعديل سجلات `usage` لأن Admin SDK يدير مخططًا خادميًا أوسع، ولا بحذف سجل UID آخر.
- تُرفض كل عمليات العميل على `usage_daily` و`account_deletions` والمسارات الأخرى غير المصرح بها.
- مسار حذف العميل يزيل `users/{uid}/progress/state` و`usage/{uid}` قبل حذف حساب Auth. لا يستدعي العميل Cloud Functions ولا يغير `usage_daily` المشترك.
- يوجد في `functions/` مصدر قديم للحصة وطرح المساهمات من الإجماليات، لكن العميل لا يستدعيه وحالة نشره غير متحققة. لم تُنشر أو تُشغّل Functions في هذه المهمة.

## اختبار القواعد محليًا فقط

تستخدم الاختبارات Firebase Emulator محليًا. شغّل اختبار القواعد:

```sh
firebase emulators:exec --project demo-patente-b-firestore-rules --only firestore \
  "node --test functions/test/firestore-rules.test.cjs"
```

وشغّل اختبار Firestore Lite عبر SDK العميل في المحاكي:

```sh
firebase emulators:exec --project demo-patente-b-lite-integration --only firestore \
  "node --test functions/test/firestore-lite.test.cjs"
```

تتحقق الاختبارات من أن المالك يستطيع قراءة وحذف سجل `usage/{uid}` الخاص به، ولا يستطيع العميل إنشاءه أو تعديله؛ ويُرفض الوصول إلى سجل مستخدم آخر و`usage_daily` بينما تبقى وثائقهما محفوظة. تستخدم كل الاختبارات بيانات محلية تجريبية ولا تتصل بقاعدة Firebase الحية.

## لا يعني الاختبار المحلي النشر

نُشرت `firestore.rules` بنجاح إلى مشروع Firebase `patente-b-arabic` في 2026-12-14 بعد نجاح التحقق من تجميع القواعد واختبارات المحاكي. أظهر Firebase CLI الرسالة `released rules firestore.rules` ثم `Deploy complete!`. يثبت ذلك إصدار القواعد في المشروع المحدد، ولا يعني نشر وظائف `functions/`؛ لم تُنشر أو تُشغّل الوظائف، ولا ينبغي نشرها دون مراجعة مستقلة للمصدر والمشروع المقصود.

أمر إعادة نشر القواعد بعد التحقق من المشروع والمصادقة:

```sh
firebase deploy --only firestore:rules --project <PROJECT_ID>
```
