# دليل النشر اليدوي — Patente B v92

**الإصدار:** `versionCode 92` و`versionName 2.9.2` · **معرّف التطبيق:** `it.patenteb.sideload.v29`.

هذا الدليل يشرح خطوات المالك ولا يعني تنفيذها. لم تُنشر Cloud Functions، ولم تُعدّل أو تُنشر قواعد Firestore، ولم يُدخل رابط حذف الحساب أو نموذج Data Safety في Play Console، ولم تُرفع الحزمة إلى Closed Testing.

## المساعد والملفات

المساعد في v92 محلي بالكامل، ويبحث دون اتصال في 36 سجلًا قانونيًا مضمّنًا، بعتبة تغطية 60% مع فحص إضافي للموضوع. لا يستخدم Pollinations أو Firebase AI Logic أو Worker، ولا يرسل السؤال إلى خدمة مساعد خارجية. لا تتضمن واجهته رفع ملفات أو تسجيلًا/إملاءً صوتيًا. تسجيل الدخول الاختياري ومزامنة التقدم يظلان ميزتين منفصلتين تستخدمان Firebase Auth/Firestore.

- AAB الموقّعة: `android/app/build/outputs/bundle/release/app-release.aab` — **SHA-256:** `c056399bd1edb9f2b307e709ff4e52240aedb4dfefd00d3c1bfdb29b69d906e9`.
- APK الموقّعة للاختبار المباشر: `android/app/build/outputs/apk/release/app-release.apk` — **SHA-256:** `e79bdbf921792d6ca6e9e69b230d414f5d87704609c2eab0b0b70043a360c438`. لا ترفع APK إلى Play؛ ارفع AAB فقط.
- شهادة مفتاح الرفع: SHA-256 `6E:4A:D5:3C:3C:29:00:15:4C:7D:13:15:EA:61:61:CB:9B:62:55:B1:36:9A:8B:9E:9D:94:C3:B5:F0:8B:A1:64`، وSHA-1 `9C:7D:1D:84:87:FF:D7:54:D8:B9:FC:72:C0:93:99:62:D7:26:EA:AB`.
- مفتاح الرفع الخاص: `patente-prod-v92.jks`، alias `patente-prod`؛ احفظه في مكان خاص وآمن. لا تضعه في GitHub أو رابط تنزيل عام. شهادة AAB ذاتية التوقيع؛ نجاح التحقق المحلي لا يثبت أنها الشهادة المسجلة في Play Console، لذا قارن بصمتها هناك قبل الرفع.

## 1. نشر Cloud Functions اللازمة لحذف الحساب

تعالج `removeMyUsageContributions` مساهمات UID المسجلة قبل حذف الحساب، وتزيل `cleanupDeletedAccountTombstone` علامة الحذف بعد حذف Firebase Auth. يتضمن مجلد `functions/` كذلك وظيفة `getAiQuota` الموجودة في المشروع. هذا المصدر لم يتغير في هذه المهمة، ولم يحدث نشر حي.

بعد مراجعة المشروع الصحيح `patente-b-arabic` وصلاحيات الحساب والخطة والحدود، نفّذ من جذر المستودع:

```bash
cd functions
npm ci
npm run test:operations
cd ..
firebase deploy --only functions --project patente-b-arabic
```

تحقق من النتيجة في سجل النشر وFirebase Console، وتأكد من ظهور وظائف الحذف في المنطقة `europe-west1`. الأمر ينشر Cloud Functions فقط ولا ينشر قواعد Firestore؛ لا تنفّذ نشرًا للقواعد ضمن هذه الخطوات. لم نشغّل هذه الأوامر هنا.

## 2. إدخال رابط حذف الحساب في Google Play Console

الرابط المخصص في المشروع هو:

`https://abdo112000anad-create.github.io/Patente-B-Final/delete-account.html`

في Play Console افتح التطبيق ثم **App content → Data safety → Data deletion / Account deletion**، وأدخل الرابط في حقل رابط طلب حذف الحساب واحفظ الإجابات. قبل الإرسال، اختبر أن الصفحة العامة تفتح دون تسجيل دخول، وتشرح الحذف داخل التطبيق وتعرض وسيلة طلب مساعدة خارج التطبيق. الصفحة الثابتة لا تحذف الحساب تلقائيًا؛ على الناشر معالجة الطلبات الواردة إلى بريد الدعم وفق سياسة معلنة. لا ترسل النموذج قبل التأكد من أن الصفحة والمعلومات المنشورة مطابقة للسلوك الحالي.

راجع [متطلبات Google Play لحذف الحساب والبيانات](https://support.google.com/googleplay/android-developer/answer/13327111?hl=en). لم نفتح Console أو ندخل الرابط.

## 3. مراجعة Data Safety وتعبئته

الملف `docs/data-safety.md` مسودة مساعدة، وليس إجابة معتمدة أو مرسلة. راجع جميع SDKs وإعدادات المشروع الفعلية قبل اختيار الإجابات، ثم أكمل النموذج في **App content → Data safety**. على الأقل، تحقق من:

- بيانات الحساب مثل البريد ومعرّف Firebase، وحقول التقدم الدراسي التي تتزامن إلى Firestore عند استخدام الحساب.
- أن سؤال المساعد المحلي يُعالَج على الجهاز ولا يرسل إلى خدمة AI؛ لا توجد واجهة مرفقات أو صوت في v92.
- أي بيانات تلقائية من Firebase أو مكتبات Android، مثل معرّفات التطبيق أو التشخيصات أو بيانات الاتصال، من فهرس SDK وتهيئة المشروع؛ لا تعتمد على افتراضات غير مفحوصة.
- غرض الاستخدام، الاختيارية، التشفير أثناء النقل، الاحتفاظ، الحذف، وما إذا كانت البيانات تُشارك بحسب تعريف Play وشروط كل مزود.

احفظ المسودة، ثم أرسلها فقط بعد مطابقتها مع سياسة الخصوصية المنشورة وحركة التطبيق الفعلية. راجع [إرشادات Google Play Data safety](https://support.google.com/googleplay/android-developer/answer/10787469?hl=en). لم يُرسل النموذج.

## 4. رفع AAB إلى Closed Testing

1. افحص شهادة الرفع في Play Console وقارن بصمة SHA-256 بالشهادة المستخرجة من AAB. لا ترفع إذا لم تتطابق؛ استخدم إجراء Upload Key Reset الرسمي عند الحاجة، وارفع الشهادة العامة فقط.
2. افتح **Testing → Closed testing** وأنشئ إصدارًا جديدًا للتطبيق `it.patenteb.sideload.v29`.
3. ارفع ملف `app-release.aab` فقط. تحقق من أن `versionCode` هو 92 و`versionName` هو 2.9.2، وراجع تحذيرات Play Console وملاحظات الإصدار.
4. استخدم قائمة المختبرين المعتمدة فقط؛ لا تضف مختبرين جددًا دون إذن. لا تضغط نشرًا/إرسالًا للمراجعة قبل مراجعة كل عناصر الإصدار.

راجع [إنشاء إصدار لاختبار مغلق](https://support.google.com/googleplay/android-developer/answer/9859348?hl=en). لم تُرفع الحزمة ولم يُتحقق من قبولها أو مراجعتها من Google.

## التحقق المحلي وحالة النشر

اجتاز هذا الإصدار `npm test` بعدد **381/381** اختبارًا، واجتاز التدقيق البنيوي لقاعدة المساعد ذات 36 سجلًا، و7020 سؤالًا، و11 وحدة، و50 درسًا. نُفّذ `./gradlew clean bundleRelease` و`./gradlew assembleRelease` بنجاح بعد مزامنة أصول PWA إلى Android. أظهر `jarsigner -verify -verbose` النتيجة `jar verified.` مع تحذير بأن سلسلة الشهادة الذاتية غير موثوقة في مخزن شهادات Java؛ وأظهر `apksigner verify --verbose --print-certs` أن APK تتحقق وتستخدم شهادة SHA-256 أعلاه. أُكدت بيانات APK: `versionCode 92` و`versionName 2.9.2`. بصمة AAB هي `c056399bd1edb9f2b307e709ff4e52240aedb4dfefd00d3c1bfdb29b69d906e9`، وبصمة APK هي `e79bdbf921792d6ca6e9e69b230d414f5d87704609c2eab0b0b70043a360c438`. قبل الإرسال، قارن شهادة الرفع ببصمة Play Console؛ لا تُعد نتائج التحقق المحلي قبولًا أو نشرًا من Google.

تظل كل الخطوات السحابية وخطوات Play أعلاه بانتظار تنفيذ الناشر. راجع المصادر الرسمية قبل التنفيذ: [إدارة Cloud Functions](https://firebase.google.com/docs/functions/manage-functions)، [حذف الحساب](https://support.google.com/googleplay/android-developer/answer/13327111?hl=en)، [Data safety](https://support.google.com/googleplay/android-developer/answer/10787469?hl=en)، و[Closed Testing](https://support.google.com/googleplay/android-developer/answer/9859348?hl=en).
