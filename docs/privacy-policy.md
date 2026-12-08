# سياسة الخصوصية — Patente B Android v92

**مسودة للمراجعة وليست سياسة نهائية معتمدة أو منشورة.** أُعد هذا النص استنادًا إلى فحص محدود للمصدر المحلي، وليس اعتمادًا من الناشر أو مراجعة قانونية. لم يكتمل فحص SDKs وحركة الشبكة وإعدادات Firebase/Google Cloud. على الناشر التحقق من المتحكم والعنوان والأساس القانوني والاحتفاظ وكل سلوك البيانات قبل النشر.

## العربية
### البيانات وأغراض المعالجة
- **الحساب:** تسجيل الدخول اختياري. عند استخدامه، يعالج Firebase Authentication البريد الإلكتروني ومعرّف المستخدم لإدارة الحساب والمصادقة وربط بياناته.
- **التقدم:** تبقى الدراسة متاحة محليًا. عند استخدام الحساب والمزامنة، تُحفظ حقول تقدم محددة في Cloud Firestore لتقديم وظائف التطبيق ومزامنة التقدم.
- **المعالجون والإعلانات:** تُعالج بيانات الحساب والتقدم بواسطة Firebase وGoogle Cloud لتقديم هذه الخدمات. وفق المعلومات المحدودة التي جرى فحصها، لا تُستخدم هذه البيانات للإعلانات. هذا لا يمثل نتيجة فحص شامل لكل SDK أو إعداد.
- **المساعد القانوني:** يقارن النص الذي تكتبه محليًا مع قاعدة مضمّنة في التطبيق. لا يرسل المسار المفحوص السؤال إلى خدمة ذكاء اصطناعي سحابية. قد تكون الإجابة ناقصة أو غير محدثة؛ راجع المصادر الرسمية ولا تعتبر الرد استشارة قانونية.

### الاحتفاظ والحذف
يُحتفظ ببيانات الحساب والتقدم السحابي وفق إعدادات الخدمات إلى أن يطلب المستخدم حذف الحساب؛ يجب التحقق من مدد الاحتفاظ والإعدادات الفعلية لدى الناشر ومزودي الخدمة. يتيح التطبيق بدء الحذف بعد تحقق/تسجيل دخول حديث. يحذف مسار العميل مستند `users/{uid}/progress/state` من Firestore ثم يحذف حساب Firebase Authentication، وعند نجاح حذف الحساب يحاول إزالة نسخة تقدم الحساب من الجهاز الحالي. قد تفشل خطوة أو لا تكتمل؛ هذا الوصف لا يضمن حذفًا ذريًا أو إزالة جميع النسخ.

لا يستدعي المسار الحالي دوال حذف usage، ولا يحذف تلقائيًا `usage/{uid}` أو `usage_daily` التاريخية؛ لذلك قد تبقى بيانات استخدام قديمة. لا يشمل بيانات الضيف المنفصلة أو نسخ الأجهزة الأخرى. علامة/حماية الحذف محلية ولا تمنع جهازًا آخر من الاحتفاظ بنسخة أو مزامنتها، ولا تضمن منع الاستعادة متعددة الأجهزة.

### طلب الحذف والتواصل
رابط طلب حذف الحساب خارج التطبيق: [صفحة حذف حساب Patente B](https://abdo112000anad-create.github.io/Patente-B-Final/delete-account.html). الصفحة الثابتة تشرح مسار التطبيق وتوفر رابط بريد للمساعدة عند تعذر الدخول؛ لا تحذف الحساب تلقائيًا. يجب على الناشر وضع إجراء فعلي للتحقق ومعالجة الطلبات الواردة، وعدم اعتبار مجرد تقديم الطلب دليلًا على اكتمال الحذف.

للاستفسارات المتعلقة بالخصوصية أو طلب الحذف: [abdo112000anad@gmail.com](mailto:abdo112000anad@gmail.com). على الناشر استكمال بياناته القانونية والتحقق من الامتثال قبل النشر.

## English summary
This is a draft, not a final or approved privacy notice. The limited source review indicates optional Firebase Authentication processes email and user ID for account management, while optional Cloud Firestore sync stores defined app-progress fields for app functionality and learning synchronization. Firebase/Google Cloud process these data to provide those services; based on the limited review, they are not used for advertising. SDK and network-flow review is incomplete.

The reviewed legal assistant handles questions on-device and does not send them to a cloud AI service. The client deletion flow deletes `users/{uid}/progress/state`, then Firebase Authentication; after successful account deletion it attempts to remove account progress from the current device. This is not an atomic or guaranteed complete deletion. The flow does not call usage-deletion functions and does not automatically delete historical `usage/{uid}` or `usage_daily` records, guest data, or copies on other devices. Its local deletion guard cannot control another device or guarantee against multi-device restoration. The public deletion page is informational and does not delete accounts automatically. Confirm SDK behavior, service settings, retention, legal contact details, and actual request handling before publication.
