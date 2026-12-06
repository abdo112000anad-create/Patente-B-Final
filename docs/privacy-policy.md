# سياسة الخصوصية — Patente B بالعربي (Android 90.0.0)

**تاريخ إعداد/تحديث النص:** 2026-12-06. هذا التاريخ لا يعني اعتمادًا من الناشر أو مراجعة قانونية. لم تُقدَّم هذه النسخة إلى Google Play Console ولم تُراجع قانونيًا من شخص مختص. قبل نشرها، على الناشر التحقق من بيانات المتحكم، وأساس المعالجة، والعنوان وبيانات الاتصال القانونية المطلوبة، وإعدادات الخدمات ومناطق المعالجة ومدد الاحتفاظ.

## العربية

### من المسؤول؟

الناشر/المتحكم المقترح: **ABDELRAHMAN AHMED ABDELHAMID EID**. بريد الخصوصية وطلبات الحذف: **abdo112000anad@gmail.com**. الاسم والبريد من بيانات المالك المقدمة للمشروع؛ يلزم تأكيدهما وتحديد العنوان وأي بيانات مطلوبة قانونًا قبل النشر. لا تمثل هذه السياسة استشارة قانونية.

تخص هذه السياسة تطبيق Android **Patente B**، الإصدار `90.0.0`، versionCode `90`، بما في ذلك مساعد الأسئلة. لا تصف بالضرورة نسخًا أو منصات أخرى.

### البيانات التي يعالجها التطبيق

- **الحساب:** إنشاء الحساب بالبريد وكلمة المرور أو تسجيل الدخول عبر Google اختياري. يستخدم Firebase Authentication معرّف الحساب والبريد الإلكتروني؛ وقد يوفّر تسجيل Google الاسم أو معلومات ملف الحساب. تُرسل بيانات المصادقة إلى Firebase Authentication للتحقق منها؛ لا يضع التطبيق كلمة المرور في مستند التقدم أو نص المحادثة.
- **التقدم الدراسي:** يُحفظ محليًا افتراضيًا، وقد يشمل الدروس المكتملة أو المراجَعة والمفضلة والأخطاء وإحصاءات الأسئلة والموضوعات ونتائج الجلسات ومواعيد المراجعة والهدف اليومي. عند تسجيل الدخول وتوثيق البريد، يمكن مزامنة حقول التقدم المحددة في التطبيق إلى Cloud Firestore تحت `users/{uid}/progress/state`. مخطط التقدم لا يتضمن محادثات المساعد.
- **عدادات الاستخدام:** قد ينشئ Firebase Authentication معرّفًا مجهولًا للزائر. يخزن Firestore سجلات فردية في `usage/{uid}` ومجاميع يومية في `usage_daily/{date}`، مثل عدادات النص والمرفقات وعدد المستخدمين النشطين لذلك اليوم. لا تحتوي العدادات على نص السؤال. لا يفرض المصدر الحالي حصة يومية للنص؛ توجد حصة للمرفقات على أساس أفضل جهد.
- **أسئلة المساعد النصية:** عند إرسال سؤال نصي بلا مرفقات، يرسل التطبيق نص السؤال وحده إلى Pollinations.ai Free API Classic عبر HTTPS بطلب `GET`؛ يظهر النص داخل مسار عنوان URL. لا يرسل هذا المسار مرفقًا أو مقتطف ACI. يوجد حد تقني قدره 7000 بايت لعنوان الطلب، ويُرفض السؤال الأطول بدل اقتطاعه. يحاول التطبيق منع مؤشرات شائعة للبريد والهاتف والعنوان والهوية وغيرها، لكن هذا الفحص الآلي غير كامل ولا يضمن اكتشاف جميع البيانات الشخصية.
- **الملفات والمرفقات:** إذا اختار المستخدم صورًا أو PDF أو TXT أو ملفًا صوتيًا أو سجله، فقد تُرسل الملفات مع طلب التحليل إلى Firebase AI Logic لاستخدام Gemini. هذا مسار منفصل عن Pollinations. يقبل التطبيق حتى 4 ملفات، و8 MB لكل ملف، و12 MB إجمالًا؛ ولا يفحص محتوى كل ملف لاكتشاف المعلومات الشخصية. لا ترفق مستندات حساسة.
- **الإملاء الصوتي:** يستخدم Android واجهة التعرف على الكلام في النظام، وقد يتعامل مزود التعرف المحدد مع الصوت وفق شروطه. يتلقى التطبيق النص المتعرف عليه؛ ولا يرسله إلا عندما يختار المستخدم إرسال السؤال. أما الملف الصوتي الذي يُسجَّل أو يُرفق داخل المساعد فيُرسل إلى Firebase AI Logic.
- **المعلومات التقنية:** تتلقى الخدمات عنوان IP وبيانات الطلب اللازمة للاتصال. لا يطلب التطبيق إذن GPS أو إذن الموقع، لكن قد يستنتج مزود الخدمة بلدًا تقريبيًا من IP. لم يُحسم تصنيف IP/البلد ضمن فئات Google Play Data safety؛ راجع الجدول في [إفصاح Data safety](data-safety.md).
- **الإعلانات والتحليلات:** يثبت تاريخ المستودع أن AdMob وUMP كانا موجودين في إصدار سابق ثم أزيلا في commit [`a585c4f3e90e2bb3c917ee88cc5fec6ef03eb3be`](https://github.com/abdo112000anad-create/Patente-B-Final/commit/a585c4f3e90e2bb3c917ee88cc5fec6ef03eb3be). لا يظهر تكامل إعلانات في المصدر المفحوص لهذا الإصدار، وإعداد جمع Firebase Analytics معطّل في Manifest. هذا لا يعوّض مراجعة جميع SDKs أو اختبار الشبكة على جهاز.

### الجهات التي قد تتلقى البيانات

1. **Pollinations.ai:** يتلقى سؤال المساعد النصي فقط عبر `https://text.pollinations.ai/`، إلى جانب بيانات الاتصال التي ترافق طلب HTTPS. وفق [سياسة Pollinations](https://pollinations.ai/privacy) (آخر تحديث ظاهر: 2026-11-28)، قد تشمل سجلات الخدمة وقت الطلب ونقطته وحالته وIP/البلد وبيانات الإحالة أو التطبيق. قد تختلف الجهات اللاحقة ومدة الاحتفاظ ومكان المعالجة بحسب المسار أو النموذج. تذكر السياسة أن مخابئ الاستجابة عادةً قصيرة الأجل (حتى نحو 30 يومًا)، مع احتمال بقاء نسخ في مخابئ عامة أو متصفحات. كما رصد اختبارا اتصال غير شخصيين يومي 1 و2 ديسمبر 2026 ترويسة `Cache-Control: public, max-age=31536000, immutable`؛ هذه الترويسة لا تثبت أن كل سؤال يُحفظ سنة، لكنها تعني أن التخزين الوسيط الأطول ممكن. لا ترسل أسرارًا أو معلومات شخصية إلى المساعد.
2. **Google/Firebase:** يستخدم Firebase Authentication للحسابات والمعرّفات المجهولة، وCloud Firestore لمزامنة التقدم والعدادات، وFirebase AI Logic/Gemini لتحليل المرفقات. يستخدم التطبيق App Check على Android لمسارات Firebase. راجع [خصوصية Firebase](https://firebase.google.com/support/privacy) و[Firebase AI Logic](https://firebase.google.com/docs/ai-logic). إعدادات المشروع الفعلية ومناطق التخزين والاحتفاظ لم تُراجع من Firebase Console في هذا العمل.
3. **ACI:** عند تحليل مرفق مع سياق درس، قد يجلب التطبيق نص مادة مرورية محددة من مصدر ACI الرسمي عبر HTTPS. يُستخدم رقم المادة للاسترجاع؛ هذا المسار لا يرسل سؤال المستخدم أو المرفق إلى ACI.
4. **مزود الإملاء:** قد يتلقى مزود التعرف على الكلام في Android أو المتصفح الصوت وفق إعداد الجهاز وشروط المزود؛ لم يُحدّد هذا العمل جميع المزودين أو مدد احتفاظهم.

### الاحتفاظ والحذف

تُعرض المحادثة في واجهة الجلسة، ولا تحفظها الشيفرة المفحوصة في Firestore أو في تخزين محلي دائم. هذا لا يمنع Pollinations أو مزوديها أو مخابئ الشبكة من الاحتفاظ بالطلب أو الاستجابة وفق سياساتهم. لا يستطيع التطبيق حذف نسخهم. إعدادات مدة الاحتفاظ وTTL في Firebase Console لم تُتحقق.

يمكن حذف الحساب من واجهة الحساب داخل التطبيق بعد تسجيل دخول حديث (آخر مصادقة خلال خمس دقائق). عند النجاح، يحذف التطبيق مستند التقدم `users/{uid}/progress/state` وسجل الاستخدام الفردي `usage/{uid}` وحساب Firebase Authentication ونسخة التقدم المرتبطة بالحساب على الجهاز الحالي. كما يطرح مساهمات ذلك UID المسجلة من حقول `textCount` و`mediaCount` و`activeUserCount` في مجاميع `usage_daily`، مع منع القيم من النزول تحت الصفر، لكنه لا يحذف مستندات المجاميع المشتركة. عندما يغيب سجل النسبة في البيانات القديمة، يمكن إسناد عدادات اليوم الحالي فقط؛ وتبقى المجاميع التاريخية غير المنسوبة كما هي. لا يشمل الحذف بيانات الضيف المنفصلة أو نسخ الأجهزة الأخرى أو سجلات ومخابئ مزودي الذكاء الاصطناعي والخدمات. قد يؤدي فشل الحذف السحابي أو حذف Auth إلى حظر المزامنة وطلب إعادة المحاولة؛ وإذا تعذر حذف النسخة المحلية بعد نجاح الحذف، يعرض التطبيق تنبيهًا لمسح بيانات التطبيق يدويًا.

**رابط طلب حذف الحساب خارج التطبيق:** [https://abdo112000anad-create.github.io/Patente-B-Final/delete-account.html](https://abdo112000anad-create.github.io/Patente-B-Final/delete-account.html). الصفحة عامة وتشرح الحذف من التطبيق وتوفر رابط بريد لطلب المساعدة إذا تعذر الدخول؛ وهي صفحة ثابتة لا تحذف الحساب تلقائيًا ولا تعد بمدة معالجة. اختُبرت الصفحة العامة وظهرت عبر HTTPS بتاريخ 2026-12-06. يجب على الناشر إدخال هذا الرابط في قسم حذف البيانات في Google Play Console.

تفاصيل توزيع المساهمات التاريخية موثقة في [سياسة الاحتفاظ](DATA_RETENTION_POLICY.md). ولمحو التقدم المحلي استخدم إعدادات تخزين التطبيق/المتصفح أو أزل التطبيق. ملف JSON الذي يصدره المستخدم محلي ولا يُرفع تلقائيًا؛ قد تتم مزامنته عند استيراده إلى حساب.

### الأمان وحقوق المستخدم

تستخدم نقاط الاتصال المباشرة المفحوصة HTTPS/TLS، ويعطّل Android النسخ الاحتياطي للنظام في Manifest، ويقيّد CSP نطاقات الاتصال، ويستخدم App Check لمسارات Firebase على Android. لا يثبت ذلك إعدادات Firestore أو سلامة جميع SDKs أو حذف سجلات الأطراف الخارجية، ولم يُجر التقاط حركة شبكة على جهاز حقيقي ضمن هذا العمل.

يمكن إرسال طلبات الخصوصية إلى **abdo112000anad@gmail.com**. على الناشر تأكيد هوية المتحكم والأسس القانونية ومدة الرد والعنوان وحقوق المستخدم وفق القوانين ذات الصلة قبل نشر السياسة. الفئة العمرية المستهدفة المقصودة للتطبيق 13 سنة فأكثر، لكن لم يُتحقق من إعداد العمر في Play Console ولا توجد بوابة عمر مؤكدة هنا؛ يجب مراجعة القيود المحلية وعدم ادعاء توافر عالمي قبل التحقق.

### المصادر

- [متطلبات حذف الحساب في Google Play](https://support.google.com/googleplay/android-developer/answer/13327111?hl=en)
- [إرشادات Google Play Data safety](https://support.google.com/googleplay/android-developer/answer/10787469?hl=en)
- [سياسة خصوصية Pollinations](https://pollinations.ai/privacy) · [شروطها](https://pollinations.ai/terms) · [وثائق API](https://gen.pollinations.ai/docs)
- [خصوصية Firebase](https://firebase.google.com/support/privacy) · [Firebase AI Logic](https://firebase.google.com/docs/ai-logic)
- [Google Play App Signing](https://support.google.com/googleplay/android-developer/answer/9842756?hl=en)

## English summary

This policy covers Patente B for Android `90.0.0` (versionCode 90). It was prepared/updated on **2026-12-06**; that date is not publisher approval or legal review. The publisher/data controller proposed for this document is **ABDELRAHMAN AHMED ABDELHAMID EID**, with privacy and deletion requests at **abdo112000anad@gmail.com**. Confirm the controller, required postal/contact details, lawful bases, service settings, locations and retention before publication.

The app can process an optional Firebase Authentication account (email, user ID and, when supplied by Google, profile name); locally stored learning progress and, after sign-in and email verification, a defined progress snapshot in Cloud Firestore; and usage counters in `usage/{uid}` and `usage_daily/{date}` that do not include question text. Text questions are sent alone to Pollinations Free API Classic over HTTPS using GET, with the question encoded in the URL path. The app rejects request URLs over 7,000 bytes and applies an incomplete heuristic for common personal-data patterns. User-selected images, PDF, TXT and audio files (up to four files, 8 MB each and 12 MB total) are sent to Firebase AI Logic for Gemini, not Pollinations. Android speech recognition may involve a device-selected provider; the app receives recognized text and sends it only when the user submits it.

Pollinations may log request metadata including IP/country and may route content through providers with different retention and processing locations. Its policy (last updated 2026-11-28) describes response caches typically up to about 30 days, while non-personal endpoint tests on 1 and 2 December 2026 observed a `Cache-Control: public, max-age=31536000, immutable` header. This header does not prove that every question is retained for a year, but longer intermediary caching is possible. Do not submit secrets or sensitive personal information.

Account deletion is available in the app after a recent sign-in (within five minutes). It removes the Firebase Auth account, account progress, UID-scoped usage record and this device’s account-scoped progress. It subtracts recorded UID contributions from shared daily totals but leaves shared aggregate documents and historical unattributed totals in place. Guest data, copies on other devices and provider logs/caches are outside this deletion flow. The public [account-deletion page](https://abdo112000anad-create.github.io/Patente-B-Final/delete-account.html) explains the in-app route and offers an email request path; it does not delete data automatically. The page was checked over HTTPS on 2026-12-06.

The current source does not show an advertising integration; Firebase Analytics collection is disabled in the Android manifest. This is not a complete SDK audit or physical-device network test. The intended age target is 13+, but Play Console age settings and local eligibility have not been verified. This document is not legal advice or a claim of legal approval.
