# سياسة الخصوصية — Patente B

**الإصدار v96 · آخر تحديث: 24 ديسمبر 2026**  
**للاستفسارات المتعلقة بالخصوصية أو المساعدة في حذف الحساب:** [abdo112000anad@gmail.com](mailto:abdo112000anad@gmail.com)

تشرح هذه السياسة ما تدعمه مراجعة مصدر التطبيق v96 بشأن البيانات. الحساب والمزامنة اختياريان؛ يمكنك استخدام مواد الدراسة الأساسية كضيف مع حفظ التقدم محليًا. لا نبيع البيانات.

## English summary

Patente B can be used as a guest without creating an account; account-based sync is optional. If you register or sign in, Firebase Authentication processes your email address and Firebase user ID (UID). Email-and-password sign-in sends the password to Firebase Authentication for authentication. Google sign-in requests the `email` and `profile` scopes, so Google may provide a display name and account information needed for sign-in; availability is not guaranteed. Firebase documentation describes IP-address processing by Authentication and Firebase user-agent/device and app metadata in SDK requests. The exact identifiers and any runtime collection in this app have not been fully verified.

When an authenticated user syncs, the app reads and writes structured study progress in Cloud Firestore at `users/{uid}/progress/state` for saving and synchronizing progress across devices. Guest progress remains local unless the user explicitly imports/merges it into an account. The source references deletion of an account-specific `usage/{uid}` document, but the reviewed client code does not establish its contents, whether it is populated in the deployed service, or the deployment state of related backend functions. We do not sell data.

Speech playback uses the Android native text-to-speech engine and the device's installed system voice. The device's speech engine may process the text being spoken; we have not verified whether the selected engine sends text outside the device or how it handles it. This app source does not establish use of an external TTS service.

To delete an account, use the in-app **Delete account** action after recent sign-in when requested. The app attempts, in order, to delete `users/{uid}/progress/state`, delete `usage/{uid}`, delete the Firebase Authentication user, and then remove the account-progress copy on the current device. The process is not atomic and can fail partway through. The public [account deletion page](https://abdo112000anad-create.github.io/Patente-B-Final/delete-account-v2.html) includes a Google Form for requests and an email alternative. The request is processed manually after account ownership verification; a receipt is not confirmation of deletion. Deletion does not automatically remove shared `usage_daily` records, separate guest data, exports, or copies on other devices.

The reviewed sources do not establish comprehensive runtime network behavior, all SDK data flows, backend deployment/configuration, or retention for Firestore and local/exported copies. Firebase's documented Authentication retention periods are not a guarantee for every record or service. For privacy questions or deletion assistance, contact [abdo112000anad@gmail.com](mailto:abdo112000anad@gmail.com).

## 1. استخدام التطبيق والحساب

يمكن استخدام الدروس والأسئلة والدراسة الأساسية دون إنشاء حساب. عند اختيار الحساب، يستخدم التطبيق Firebase Authentication لتسجيل الدخول، ويمكنه مزامنة تقدم الحساب عبر Firestore. يظل الحساب والمزامنة اختياريين، كما يمكن دمج تقدم الضيف بالحساب باختيار المستخدم.

## 2. البيانات التي قد تُعالج وأغراض استخدامها

- **البريد الإلكتروني ومعرّف المستخدم (UID):** عند إنشاء حساب أو تسجيل الدخول، يعالج Firebase Authentication البريد الإلكتروني ومعرّف Firebase الفريد للحساب. يستخدم UID لربط مسار تقدم الحساب في Firestore ولإدارة جلسة الحساب. وفي تسجيل البريد وكلمة المرور، تُرسل كلمة المرور إلى Firebase Authentication لغرض المصادقة؛ لا تُخزن كلمة المرور ضمن مستند تقدم الدراسة الذي ينشئه التطبيق.
- **تسجيل Google والاسم:** يطلب مسار تسجيل Google نطاقي `email` و`profile`. لذلك قد يوفّر Google الاسم الظاهر ومعلومات الحساب اللازمة لتسجيل الدخول؛ لا نفترض أن الاسم متاح أو يصل لكل مستخدم.
- **عنوان IP وبيانات طلبات SDK:** يذكر توثيق Firebase أن خدمة Authentication تعالج عناوين IP لأغراض الخدمة والأمان، وأن طلبات Firebase قد تتضمن بيانات وصفية مثل Firebase user-agent وFirebase Android App ID. قد يتضمن user-agent معلومات منصة الجهاز أو إصدارات SDK. لم نتحقق من كل طلب أو من تفاصيل جميع المعرّفات في التشغيل الفعلي، ولا نقرر هنا أن مُعرّفًا معينًا للجهاز يُجمع أو يرتبط بالمستخدم.
- **تقدم الدراسة المتزامن:** عند استخدام الحساب والمزامنة، يقرأ التطبيق ويكتب حالة تقدم منظمة في `users/{uid}/progress/state` لاستعادة التقدم ومزامنته بين الأجهزة. تشمل الحقول التي يسمح بها تنسيق التقدم: الإجابات الصحيحة والخاطئة والمحلولة، أعداد الممارسة، نتائج الموضوعات، إكمال الدروس ومراجعتها، المفضلات، جداول المراجعة، آخر درس/دراسة، السلسلة، إحصاءات الأسئلة والجلسات والهدف اليومي. لا يرفع مسار التقدم السحابي حجم الخط أو الوضع أو ترتيب اللغة. يبقى تقدم الضيف محليًا ما لم يختر المستخدم دمجه بالحساب.
- **سجل `usage/{uid}`:** يحتوي مصدر العميل على محاولة حذف مستند بهذا المسار أثناء حذف الحساب، وتذكر المراجعة وجود قواعد تسمح للمالك بحذفه. لكن فحص العميل وحده لا يثبت محتوى هذا المستند أو ما إذا كان يُنشأ/يُحدّث في الخدمة المنشورة؛ كما أن نشر الوظائف الخلفية ذات الصلة وإعداداتها لم يُتحقق منهما. لذلك لا نصف محتوى أو غرضًا تفصيليًا لهذا السجل على أنه مؤكد.
- **النطق النصي (TTS):** يستخدم التطبيق إضافة النطق الأصلية على Android ومحرك تحويل النص إلى كلام المثبت على الجهاز. قد يعالج المحرك النص المطلوب نطقه. لم يُتحقق مما إذا كان المحرك المختار يعالج النص محليًا بالكامل أو يرسله إلى خدمة خارج الجهاز؛ كما لم يثبت المصدر استخدام التطبيق لخدمة TTS خارجية.
- **البيانات المحلية والنسخ:** يحتفظ التطبيق بتقدم الضيف وتفضيلات الدراسة على الجهاز. يمكن للمستخدم تصدير نسخة تقدم محلية؛ وعند استيرادها إلى حساب مسجل قد تُزامن بيانات التقدم الناتجة مع الحساب.

## 3. الجهات المقدمة للخدمة والاستخدام

تقدم Google/Firebase خدمات Authentication وCloud Firestore التي يستخدمها التطبيق للحساب والمزامنة. وفق نطاق المصدر الذي راجعناه، نستخدم هذه البيانات لأغراض المصادقة وإدارة الحساب وحفظ التقدم ومزامنته، ولا نبيع البيانات. لم يُجر فحص شامل لكل SDK أو وجهة اتصال أو إعداد بعيد، لذلك لا تمثل هذه السياسة تحققًا من كل تدفق شبكي أو إعداد مشاركة في الإنتاج.

## 4. النقل والأمن

تستخدم تدفقات Firebase المعروفة اتصالات الخدمة المعتادة، ويذكر توثيق Firebase تشفير بيانات SDK المدرجة أثناء النقل عبر HTTPS. لم يُنفذ فحص شامل لحركة شبكة إصدار الإنتاج وكل SDK والوجهات؛ لذلك لا نعمم هذا الاستنتاج على كل اتصال أو تخزين محلي أو نسخة يصدّرها المستخدم.

## 5. حذف الحساب والاحتفاظ

لحذف الحساب من التطبيق، افتح إعدادات الحساب واختر **حذف الحساب**. قد يطلب التطبيق تسجيل دخول حديثًا. يحاول مسار التطبيق تنفيذ الخطوات التالية بالترتيب:

1. حذف `users/{uid}/progress/state` من Firestore.
2. حذف مستند `usage/{uid}` الخاص بالحساب.
3. حذف مستخدم Firebase Authentication.
4. بعد نجاح حذف مستخدم Authentication، محاولة إزالة نسخة تقدم الحساب من الجهاز الحالي.

هذه العملية غير ذرية وقد تتوقف عند فشل خطوة. قد تُحذف بعض البيانات السحابية دون اكتمال حذف حساب Authentication، أو قد يتعذر حذف النسخة المحلية. لا يحذف هذا المسار تلقائيًا سجلات `usage_daily` المشتركة، أو تقدم الضيف المنفصل، أو النسخ المصدرة، أو بيانات الأجهزة الأخرى.

بحسب [معلومات الخصوصية لدى Firebase](https://firebase.google.com/support/privacy)، تحتفظ Firebase بعنوان IP الذي تسجله Authentication لبضعة أسابيع، وتزيل معلومات Authentication الأخرى من الأنظمة الحية والنسخ الاحتياطية خلال 180 يومًا من حذف مستخدم Firebase. هذه معلومات تخص Authentication ولا تمثل مدة مؤكدة لبيانات Firestore أو الوظائف الخلفية أو النسخ المحلية والمصدرة.

## 6. صفحة طلب الحذف والتواصل

تتوفر [صفحة حذف الحساب العامة](https://abdo112000anad-create.github.io/Patente-B-Final/delete-account-v2.html) وبداخلها نموذج Google لطلب الحذف، مع رابط بريد بديل. لا تشترط إعدادات النموذج تسجيل الدخول، ويُراجع الطلب يدويًا بعد التحقق من ملكية الحساب. تعالج Google Forms بريد الحساب وسبب الطلب الاختياري والتأكيد لاستلام الطلب، وترسل نسخة إلى البريد المُدخل. لا يحذف إرسال النموذج الحساب تلقائيًا، ولا يمثل تأكيد الاستلام إقرارًا باكتمال الحذف؛ ولا تحدد هذه الصفحة مدة معالجة مضمونة.

للاستفسارات المتعلقة بالخصوصية أو طلب المساعدة في حذف الحساب: [abdo112000anad@gmail.com](mailto:abdo112000anad@gmail.com). لا ترسل كلمة المرور أو رموز تسجيل الدخول إلى الدعم.

## 7. حدود التحقق وتحديث السياسة

استندت هذه السياسة إلى مراجعة `src/firebase-account.mjs` و`src/cloud-progress.mjs` و`src/speech.mjs` و`docs/DATA_SAFETY_AUDIT_V96.md` وإلى السياسة السابقة. لم يُتحقق من تدفقات التشغيل الشبكية بالكامل، أو التكوين البعيد لـApp Check، أو استخدام Crashlytics، أو حالة نشر الوظائف، أو مطابقة نموذج Google Play الحالي. وجود إضافة SDK أو معاملات SDK المجهولة في شجرة الاعتماديات لا يثبت وحده تشغيلها أو جمعها بيانات؛ لا نقدم هذه الاحتمالات بوصفها نتائج مؤكدة.

سنحدّث هذه السياسة إذا تغيرت معالجة البيانات أو وظائف التطبيق تغييرًا جوهريًا. تاريخ آخر تحديث لهذه النسخة: **24 ديسمبر 2026**.
