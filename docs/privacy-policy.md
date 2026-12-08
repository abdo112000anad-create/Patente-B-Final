# سياسة الخصوصية — Patente B Android v92

**مسودة للمراجعة:** `versionCode 92` و`versionName 2.9.2`. أُعد هذا النص استنادًا إلى سلوك المصدر المحلي المفحوص، وليس اعتمادًا من الناشر أو مراجعة قانونية. على الناشر تأكيد بيانات المتحكم والعنوان والأساس القانوني وإعدادات Firebase والاحتفاظ ومتطلبات القانون قبل النشر.

## العربية

### البيانات التي يعالجها التطبيق

- **الحساب:** تسجيل الدخول اختياري. عند استخدامه، يعالج Firebase Authentication البريد الإلكتروني ومعرّف الحساب، وقد يعالج بيانات الملف التي يقدمها مزود تسجيل الدخول. لا يحفظ التطبيق كلمة المرور داخل مستندات التقدم.
- **التقدم:** تبقى الدراسة متاحة محليًا. عند استخدام الحساب وتفعيل المزامنة، تُرسل حقول التقدم المحددة إلى Cloud Firestore. مخطط التقدم لا يحفظ محادثة المساعد.
- **المساعد القانوني:** يقارن النص الذي تكتبه محليًا مع 36 سجلًا قانونيًا مضمّنًا في التطبيق. لا يُرسل السؤال إلى Firebase AI Logic أو Pollinations أو Worker أو أي خدمة مساعد AI، ولا يحفظه التطبيق في Firebase أو تخزين دائم ضمن المسار المفحوص. واجهة v92 نصية فقط ولا تتضمن رفع الملفات أو الإملاء/التسجيل الصوتي. قد تكون الإجابة ناقصة أو غير محدثة، كما أن الترجمة العربية آلية غير مراجعة بشريًا؛ راجع المصادر الرسمية ولا تعتبر الرد استشارة قانونية.
- **الاتصال والمصادر:** يحتاج فتح رابط المصدر الرسمي إلى الإنترنت، وسيستقبل الموقع الذي تختاره بيانات الاتصال المعتادة مثل عنوان IP وفق سياسة ذلك الموقع. يمكن أن تتلقى Firebase الخدمات المستخدمة لتسجيل الدخول والمزامنة بيانات الاتصال اللازمة لتقديمها. لم يجر اختبار شبكة شامل على جهاز.

### الجهات والخدمات

يستخدم التطبيق Firebase Authentication لتسجيل الدخول الاختياري وCloud Firestore لمزامنة التقدم عند استخدام الحساب. لا يستدعي المساعد المحلي خدمة AI خارجية. تتلقى مواقع المصادر الرسمية اتصالًا فقط عند فتح رابطها. يجب مراجعة كل مكتبات Android وتهيئة Firebase وإفصاحات SDK قبل تحديد جميع فئات البيانات التي تجمعها أو تشاركها Play Console.

### الاحتفاظ والحذف

لا يحفظ مسار المساعد النصي المفحوص سجل المحادثة في حساب المستخدم أو تخزين دائم. يحتفظ Firebase ببيانات الحساب والتقدم السحابي وفق إعدادات المشروع وسياساته؛ لم تُراجع مدة الاحتفاظ الفعلية أو إعدادات TTL في Console.

يمكن حذف الحساب من داخل التطبيق بعد تسجيل دخول حديث. يشمل المسار حذف حساب Firebase Auth، مستند تقدم الحساب، سجل الاستخدام الفردي إن وجد، والنسخة المرتبطة بالحساب على الجهاز الحالي. تطرح الوظائف الموثوقة مساهمات UID المسجلة من المجاميع اليومية المشتركة دون حذف سجلات المستخدمين الآخرين أو التاريخ غير المنسوب. لا يحذف المسار بيانات ضيف مستقلة أو نسخ أجهزة أخرى أو سجلات جهات خارجية من إصدارات سابقة.

رابط طلب حذف الحساب خارج التطبيق: [صفحة حذف حساب Patente B](https://abdo112000anad-create.github.io/Patente-B-Final/delete-account.html). الصفحة الثابتة تشرح الحذف داخل التطبيق وتوفر رابط بريد للمساعدة عند تعذر الدخول؛ لا تحذف الحساب تلقائيًا. يجب التأكد من معالجة الطلبات فعليًا وإدخال الرابط في Google Play Console.

### حقوق المستخدم والتواصل

للاستفسارات المتعلقة بالخصوصية أو طلب حذف الحساب: [abdo112000anad@gmail.com](mailto:abdo112000anad@gmail.com). على الناشر استكمال عنوانه وبياناته القانونية ومدة معالجة الطلبات قبل نشر هذه السياسة.

## English summary

This draft describes Patente B Android v92 (`versionCode 92`, `versionName 2.9.2`). Optional Firebase Authentication processes account identifiers and email; optional Cloud Firestore sync processes defined learning-progress fields. The legal assistant searches a bundled 36-record database on-device, does not send the question to a remote AI service, and has no file-upload or speech-input UI in v92. The reviewed code does not persist assistant conversations to Firebase or durable local storage. Official source websites receive a connection only if the user opens a link. The app’s account-deletion flow covers Firebase Auth and account-scoped progress on the current device, but not guest data, other devices, or third-party records from previous versions. The public deletion page is informational and does not delete an account automatically. Confirm all SDK behavior, Firebase settings, retention, legal contact details, and local law before publication; this text is not legal advice.
