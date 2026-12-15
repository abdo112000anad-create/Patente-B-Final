# قواعد أمان Firestore — الوضع المحلي وملاحظات الترحيل

## الحالة الحالية في المصدر المحلي v94

- يسمح `firestore.rules` المحلي للمالك بقراءة/حذف `users/{uid}/progress/state` فقط، وبإنشاء/تحديث المستند نفسه إذا كان `payload` نصًا يبدأ `{` وينتهي `}` وحجمه دون 900KB، و`updatedAt` يساوي وقت الخادم. هذا فحص شكلي فقط؛ لا يستطيع Firestore Rules تحليل JSON نصي اعتباطي، وقد قبل المحاكي القيمة التالفة `{broken}`.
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

## مقارنة القواعد المحلية بالمنشورة (15 ديسمبر 2026)

جُلبت القواعد النشطة من مشروع Firebase `patente-b-arabic` عبر Firebase CLI: ruleset `projects/patente-b-arabic/rulesets/40578917-b66c-4235-867b-6edba37b80d6` (آخر تحديث 14 ديسمبر 2026). النسخة المنشورة تشترط أن يكون `payload` نصًا (`payload is string`)؛ النسخة المحلية تضيف `looksLikeJsonObject()` وتتحقق من وجود القوسين الخارجيين. الفرق لا يثبت صحة JSON، كما يظهر اختبار `{broken}` المقبول. النسخة المنشورة محفوظة لأغراض المقارنة في `/workspace/.task-notes/firestore-deployed-20261215.rules`. لم تُنشر القواعد المحلية في هذه الجولة.

شغّل المحاكي: **8/8 اختبارات ناجحة**. لكن اختبارًا صريحًا يثبت أن `{broken}` يُقبل، لذا لا تعتبر هذه النتيجة إغلاقًا لمطلب رفض JSON التالف. يلزم تغيير المخطط إلى بنية Firestore أصلية قابلة للتحقق أو تنفيذ تحقق موثوق على خادم قبل الحفظ، مع خطة ترحيل متوافقة مع العملاء الحاليين؛ لا يكفي regex.

أمر إعادة نشر القواعد بعد التحقق من المشروع والمصادقة:

```sh
firebase deploy --only firestore:rules --project <PROJECT_ID>
```
