# سياسة الخصوصية — Patente B Android v92

**مسودة للمراجعة وليست سياسة نهائية معتمدة أو منشورة.** أُعد هذا النص استنادًا إلى فحص محدود للمصدر المحلي وتوثيق Firebase الرسمي، وليس اعتمادًا من الناشر أو مراجعة قانونية. لم يكتمل فحص SDKs وحركة الشبكة وإعدادات Firebase/Google Cloud. على الناشر التحقق من المتحكم والعنوان والأساس القانوني والاحتفاظ وكل سلوك البيانات قبل النشر.

## العربية
### البيانات وأغراض المعالجة
- **الحساب:** تسجيل الدخول اختياري. عند استخدامه، يعالج Firebase Authentication البريد الإلكتروني ومعرّف المستخدم لإدارة الحساب والمصادقة وربط بياناته.
- **بيانات SDK التلقائية:** وفق توثيق Firebase الرسمي الخاص بتطبيقات Android، يجمع Firebase Authentication تلقائيًا عنوان IP عند التسجيل والمصادقة لأغراض الأمان ومنع إساءة الاستخدام، وسلاسل user agent التي تتضمن معلومات عن استخدام FirebaseUI وإصدار SDK ومنصة الجهاز لتقديم خدمات Firebase وصيانتها وتحسينها، وكذلك Firebase Android App ID (وليس اسم حزمة التطبيق) في ترويسة كل طلب. ويوضح التوثيق Firebase user agent أيضًا. هذه المعلومات مدرجة للمراجعة ولا تحدد بمفردها مقابِل فئة Google Play أو القائمة الكاملة للبيانات.
- **الاسم الظاهر:** يذكر Firebase أن الاسم الظاهر قد يُعالج إذا وفره المطور/موفر الهوية. يطلب مسار `signInGoogle` في الشيفرة نطاق `profile`؛ وقد يُعالج لذلك اسم ظاهر يتيحه موفر الهوية، دون افتراض توفره أو تلقيه دائمًا.
- **التقدم:** تبقى الدراسة متاحة محليًا. عند استخدام الحساب والمزامنة، تُحفظ حقول تقدم محددة في Cloud Firestore لتقديم وظائف التطبيق ومزامنة التقدم.
- **المعالجون والإعلانات:** تُعالج بيانات الحساب والتقدم بواسطة Firebase وGoogle Cloud لتقديم هذه الخدمات. وفق المعلومات المحدودة التي جرى فحصها، لا تُستخدم هذه البيانات للإعلانات. هذا لا يمثل نتيجة فحص شامل لكل SDK أو إعداد.
- **احتمالات مشروطة:** يذكر توثيق Firebase احتمال جمع رمز Play Integrity في بعض تدفقات المصادقة، مثل المصادقة الهاتفية، ورمز reCAPTCHA Enterprise عند استخدامه لحماية تدفقات المصادقة. أظهر فحص AAB ملفات `firebase-auth.properties` و`integrity.properties` و`recaptcha.properties` وملحق App Check؛ وجودها لا يثبت تفعيل هذه الميزات أو جمعها بيانات. يلزم التحقق من التكوين وحركة الشبكة قبل الجزم.
- **المساعد القانوني:** يقارن النص الذي تكتبه محليًا مع قاعدة مضمّنة في التطبيق. لا يرسل المسار المفحوص السؤال إلى خدمة ذكاء اصطناعي سحابية. قد تكون الإجابة ناقصة أو غير محدثة؛ راجع المصادر الرسمية ولا تعتبر الرد استشارة قانونية.

### الاحتفاظ والحذف
يُحتفظ ببيانات الحساب والتقدم السحابي وفق إعدادات الخدمات إلى أن يطلب المستخدم حذف الحساب؛ يجب التحقق من مدد الاحتفاظ والإعدادات الفعلية لدى الناشر ومزودي الخدمة. يتيح التطبيق بدء الحذف بعد تحقق/تسجيل دخول حديث. يحذف مسار العميل مستند `users/{uid}/progress/state` من Firestore ثم يحذف حساب Firebase Authentication، وعند نجاح حذف الحساب يحاول إزالة نسخة تقدم الحساب من الجهاز الحالي. قد تفشل خطوة أو لا تكتمل؛ هذا الوصف لا يضمن حذفًا ذريًا أو إزالة جميع النسخ. لم تُتحقق مدد احتفاظ SDK أو سجلات الخدمات.

لا يستدعي المسار الحالي دوال حذف usage، ولا يحذف تلقائيًا `usage/{uid}` أو `usage_daily` التاريخية؛ لذلك قد تبقى بيانات استخدام قديمة. لا يشمل بيانات الضيف المنفصلة أو نسخ الأجهزة الأخرى. علامة/حماية الحذف محلية ولا تمنع جهازًا آخر من الاحتفاظ بنسخة أو مزامنتها، ولا تضمن منع الاستعادة متعددة الأجهزة.

### طلب الحذف والتواصل
رابط طلب حذف الحساب خارج التطبيق: [صفحة حذف حساب Patente B](https://abdo112000anad-create.github.io/Patente-B-Final/delete-account.html). الصفحة الثابتة تشرح مسار التطبيق وتوفر رابط بريد للمساعدة عند تعذر الدخول؛ لا تحذف الحساب تلقائيًا. يجب على الناشر وضع إجراء فعلي للتحقق ومعالجة الطلبات الواردة، وعدم اعتبار مجرد تقديم الطلب دليلًا على اكتمال الحذف.

للاستفسارات المتعلقة بالخصوصية أو طلب الحذف: [abdo112000anad@gmail.com](mailto:abdo112000anad@gmail.com). على الناشر استكمال بياناته القانونية والتحقق من الامتثال قبل النشر.

## English summary
This is a draft, not a final or approved privacy notice. The limited source review indicates optional Firebase Authentication processes email and user ID for account management. Firebase's official Android Play data disclosure also says Authentication automatically collects IP addresses during sign-up and authentication for security and abuse prevention; user-agent strings including FirebaseUI usage, Authentication SDK version, and device platform to provide, maintain, and improve Firebase services; and the Firebase Android App ID in each request header. The code requests the Google `profile` scope; a display name may be processed if provided by the identity provider, but is not assumed to be present for every user. These notes are for owner review and do not establish a definitive Google Play category or a complete data list.

Optional Cloud Firestore sync stores defined app-progress fields for app functionality and learning synchronization. Firebase/Google Cloud process these data to provide those services; based on the limited review, they are not used for advertising. The AAB contained `firebase-auth.properties`, `integrity.properties`, `recaptcha.properties`, and an App Check extension, but their presence does not prove these features are enabled or that they collect data. Depending on configuration and authentication flows, Play Integrity or reCAPTCHA Enterprise tokens may be involved; verify configuration and network traffic. SDK review, sharing, retention periods, and network-flow review remain incomplete.

The reviewed legal assistant handles questions on-device and does not send them to a cloud AI service. The client deletion flow deletes `users/{uid}/progress/state`, then Firebase Authentication; after successful account deletion it attempts to remove account progress from the current device. This is not an atomic or guaranteed complete deletion. The flow does not call usage-deletion functions and does not automatically delete historical `usage/{uid}` or `usage_daily` records, guest data, or copies on other devices. Its local deletion guard cannot control another device or guarantee against multi-device restoration. The public deletion page is informational and does not delete accounts automatically. Confirm SDK behavior, service settings, retention, legal contact details, and actual request handling before publication.

**Official source:** [Firebase Android Play data disclosure](https://firebase.google.com/docs/android/play-data-disclosure).
