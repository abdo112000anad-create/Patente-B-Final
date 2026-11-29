# Proxy المساعد القانوني — غير منشور

## ما يفعله الكود

- يقبل `POST /ask` فقط، بسؤال لا يتجاوز 200 نقطة Unicode وبدون محتوى إضافي.
- يطلب Firebase ID token في `Authorization: Bearer …` وApp Check token في `X-Firebase-AppCheck`.
- يتحقق من توقيع RS256 ومفتاح Google العام، ثم من `iss` و`aud` و`sub` ووقت الانتهاء وهوية مشروع Firebase. لا يمر أي طلب إلى الحصة أو Gemini قبل نجاح التحققين.
- يطبق Durable Object واحدًا لحصة إجمالية 20 طلبًا في الدقيقة و100 يوميًا، وبحد أقصى 3 في الدقيقة و20 يوميًا لكل Firebase UID؛ يُخزّن مُعرّف المستخدم بعد SHA-256 فقط.
- يرسل Gemini الطلب من Worker باستخدام `GEMINI_API_KEY` بوصفه سرًا في Cloudflare، ويعيد الجواب فقط. لا تُكتب مفاتيح أو رموز في السجلات أو رد الخطأ.
- يحاول `gemini-3.5-flash-lite` مرة واحدة فقط إذا أعاد النموذج الأول 429؛ لذلك قد يستهلك سؤال واحد استدعاءين upstream.

العميل داخل التطبيق Android فقط: يطلب Firebase ID token للجلسة الحالية وApp Check token من Play Integrity، ثم يستدعي إضافة OkHttp أصلية بمضيف ومسار ثابتين وبصمتي SPKI. CORS ليس حدّ مصادقة؛ الطلبات الأصلية لا تحمل `Origin`. يعاد أي origin غير مصرّح به دون سماح CORS، بينما يتحقق Worker من Auth وApp Check لكل POST. لا يعتمد Worker على إعداد `ALLOWED_ORIGIN` لقبول Android.

## الحالة المثبتة الآن

- كود العميل والـWorker مرتبطان في مصدر المشروع، واختبارات التوقيعات والحصص مكتوبة على مفاتيح اختبار محلية.
- إعداد Wrangler يحدد `workers.dev` وSQLite-backed Durable Object ويضم `FIREBASE_PROJECT_ID` و`APP_CHECK_APP_ID` العامين. لا يحتوي `GEMINI_API_KEY`.
- لم يُنشر Worker في Cloudflare؛ فحص الحساب لم يجد Worker بهذا الاسم. عنوان الخدمة في `public/runtime-config.js` ما زال فارغًا، لذلك لا يرسل التطبيق أي سؤال.
- لم يُوفر مفتاح Gemini سرّي خادمي؛ لا توجد إجابة Gemini حيّة أو تجربة end-to-end. لم تُفعّل فوترة ولم يُستخدم اختبار مدفوع.
- يمنع شرط استخدام Gemini API إنشاء API Client متاح لمستخدمين في المنطقة الاقتصادية الأوروبية إلا عبر Paid Services؛ لذلك لا يجوز استخدام Free Tier لتطبيق Patente B المتاح في إيطاليا. استثناء EEA المتعلق بمعالجة البيانات لا يرفع هذا القيد. وبما أن الفوترة/الخدمات المدفوعة غير مصرح بها، لم يُنشأ مفتاح ولم يُنشر Worker. [شروط Gemini الرسمية](https://aistudio.google.com/docs/terms).
- يُحمّل Android موفر Play Integrity، لكن لم يُختبر إصدار App Check حقيقي على جهاز وتوقيع التوزيع. ويحتاج تفعيل/تسجيل App Check وPlay Integrity إلى تأكيد إعدادات Firebase وPlay Console للحزمة والشهادة الفعليتين.
- لا يوجد في هذا المستودع هدف iOS؛ DeviceCheck/App Attest غير مطبقين هنا.

## قبل نشر مستقبلي

1. أعد تأكيد حدود خطة Workers Free وإتاحة موارد Durable Objects في الحساب. توضح [صفحة تسعير Workers الرسمية](https://developers.cloudflare.com/workers/platform/pricing/) حصص Free، ومنها 100,000 طلب Durable Object يوميًا وSQLite-backed Durable Objects؛ حد التطبيق الإجمالي هنا أقل (100/يوم). لا يعني ذلك شيئًا عن حصة Gemini أو رسوم API، والتي يجب التحقق منها منفصلًا قبل توفير مفتاح.
2. تحقق من إعداد Play Integrity في Play Console وApp Check على Firebase للتطبيق `it.patenteb.sideload.v29` وبصمة شهادة APK/AAB التي ستوزّع. توضح [وثائق App Check لـPlay Integrity](https://firebase.google.com/docs/app-check/android/play-integrity-provider) أهمية تطابق المشروع والتطبيق والشهادة. اختبر التوكن الحقيقي على الجهاز؛ الاختبارات المحلية لا تثبت هذا المسار.
3. شروط Gemini Additional Terms تقول إن استخدام API Clients المتاحة لمستخدمين في EEA/سويسرا/المملكة المتحدة يتطلب Paid Services. لذا Free Tier غير مسموح لتطبيق متاح في إيطاليا، حتى لو كان السعر المعروض صفرًا أو انطبق استثناء EEA على حماية بيانات المطالبات. لا تنشئ مفتاحًا ولا تنشر/تختبر التطبيق عبر Gemini المجاني. بما أن المستخدم لم يصرح بخدمة مدفوعة، يبقى المسار غير منشور إلى أن تتغير الموافقة أو نطاق الخدمة، مع الالتزام بالشروط السارية.
4. لا تُجرِ هذه الخطوات إلا بعد موافقة صريحة على خدمة متوافقة مع Paid Services عند إتاحة التطبيق لمستخدمي EEA، والتحقق من شروط الحسابات لكل خدمة؛ بعدها فقط خزّن السر في Cloudflare Secret وأعد مراجعة الإعدادات. لا تلصق المفتاح في ملف أو أمر محفوظ أو CI، ولا تُظهره في السجل.
5. حدّث `public/runtime-config.js` إلى `https://patente-b-legal-assistant-proxy.abdo112000anad.workers.dev/ask` فقط بعد نشر ذلك الاسم. لا تسمح بعنوان endpoint حر من JavaScript؛ Android يقيّد المضيف والمسار وبصمات الشهادة.
6. نفّذ اختبارًا حيًا أولًا عبر جهاز Android مدعوم مع Play Integrity وFirebase Auth، واختبر فشل التوكنات والحصة وTLS. لا تعِد محاولة التثبيت/النشر تلقائيًا عند فشل غامض.

## اختبارات مصدرية

```bash
npm test
cd android && ./gradlew --no-daemon :app:testDebugUnitTest :app:assembleDebug
```

اختبارات التوقيع تستخدم مفتاح RSA مُنشأً محليًا، واختبارات Android تفحص allowlist ومجموعة pinning. لا تستبدل هذه الاختبارات تأكيد الخدمة الحية أو Play Integrity الفعلي.

راجع [توثيق بصمات TLS ومصدر الشهادة الحالي](TLS-PINNING.md)؛ سلسلة الشهادة قد تتغير ويجب مراجعتها قبل تحديث التطبيق أو إعادة توزيع pins.
