# سياسة الخصوصية — Patente B

**الإصدار v93 · تاريخ النفاذ: 12 ديسمبر 2026**
**للتواصل بشأن الخصوصية وطلبات الحذف:** [abdo112000anad@gmail.com](mailto:abdo112000anad@gmail.com)

توضح هذه السياسة البيانات التي قد يعالجها تطبيق Patente B، واستخدامها، وخياراتك بشأن الحساب والحذف. الحساب والمزامنة اختياريان؛ ويمكنك استخدام مواد الدراسة محليًا دون تسجيل الدخول.

## ملخص باللغة الإنجليزية

Patente B can be used locally without an account. If you register or sign in, Firebase Authentication processes account information such as your email address and Firebase user ID (UID). When you choose Google sign-in, Google may provide your display name and account information needed for sign-in. If you use sync, selected study progress is stored through Firebase Firestore. Firebase may process IP address and user-agent information for authentication, security, and service operation. App-to-Firebase connections use HTTPS.

If you use email-and-password sign-in, Firebase Authentication processes your password for account authentication. The password is protected in transit by HTTPS.

To delete an account in the app, sign in again recently and choose **Delete account**. The app attempts, in order, to delete `users/{uid}/progress/state`, delete the account-specific `usage/{uid}` document, delete the Firebase Authentication user, and then remove the account-progress copy from the current device. These steps are not atomic and may fail partway through. The deployed Firestore rules allow an account to delete its own `usage/{uid}` document. As with the other steps, an individual request can still fail; the overall process is not atomic. The flow does not delete shared `usage_daily` records, separate guest progress, exported backups, or copies on other devices. You can email us if you cannot sign in.

Firebase states that Authentication IP addresses are retained for a few weeks. Other Authentication information is removed from live systems and backups within 180 days after deletion of the Firebase user. These periods apply to Firebase Authentication information, not to every Firestore record, local copy, or backup.

## 1. استخدام التطبيق

يوفر التطبيق دروسًا وأسئلة ومراجعة. الحساب اختياري، ويمكن استخدام الدراسة الأساسية دون تسجيل الدخول. عند فتح رابط خارجي، يخضع الاتصال بالموقع لسياسة ذلك الموقع.

## 2. البيانات التي قد تُعالج

- **بيانات الحساب:** عند إنشاء حساب أو تسجيل الدخول، يعالج Firebase Authentication عنوان البريد الإلكتروني ومعرّف Firebase الفريد (UID). وعند استخدام البريد الإلكتروني وكلمة المرور، يعالج Firebase Authentication كلمة المرور لمصادقة الحساب، وتُحمى أثناء النقل باستخدام HTTPS. يعالج Firebase Auth بيانات الاعتماد كمزوّد خدمة؛ لا نبيعها ولا نستخدمها للإعلانات. تُنقل البيانات عبر HTTPS فقط. وعند اختيار تسجيل الدخول عبر Google، قد يتلقى التطبيق الاسم الظاهر ومعلومات الحساب اللازمة لتسجيل الدخول.
- **تقدم الدراسة المتزامن:** إذا استخدمت الحساب والمزامنة، يخزن التطبيق بيانات التقدم اللازمة لاستعادتها ومزامنتها في Firestore، في `users/{uid}/progress/state`. قد تشمل البيانات إجابات أو نتائج وتقدم الدروس والإعدادات أو حالة اختبار محفوظة ضمن التقدم.
- **سجل الاستخدام الخاص بالحساب:** يحاول مسار حذف الحساب حذف مستند `usage/{uid}` الخاص بالحساب. تسمح قواعد Firestore المنشورة للحساب بحذف مستند `usage/{uid}` الخاص به. ومع ذلك، قد يفشل أي طلب منفرد كما قد تفشل الخطوات الأخرى؛ فالعملية ككل غير ذرية.
- **بيانات الخدمة والأمن:** قد تعالج Firebase معلومات مثل عنوان IP وUser-Agent لتشغيل Authentication وأغراض الأمن والخدمة.
- **البيانات المحلية والنسخ:** قد يحتفظ الجهاز أو المتصفح بتقدم الدراسة والإعدادات. ويمكنك تصدير نسخة من تقدمك؛ وتبقى النسخة المصدرة تحت سيطرتك. وقد توجد بيانات ضيف منفصلة أو نسخ على أجهزة أخرى.

لا يطلب التطبيق بيانات دفع في تدفقات الاستخدام الموضحة هنا. لا ترسل كلمة المرور أو رموز تسجيل الدخول إلى الدعم.

## 3. أغراض المعالجة والجهات المقدمة للخدمة

تُستخدم بيانات الحساب للمصادقة وإدارة الجلسة، وتُستخدم بيانات التقدم عند اختيار المزامنة لاستعادتها عبر الأجهزة. تقدم Google/Firebase خدمات Authentication وFirestore وفق شروطها وسياساتها. وإذا تواصلت معنا، يعالج مزود البريد رسالتك وفق ممارساته. ولا نتحكم بممارسات المواقع الخارجية التي تختار فتحها.

لا يستخدم التطبيق البيانات للإعلانات وفق استخدامه الموضح في هذه السياسة.

## 4. النقل والأمن

تستخدم اتصالات التطبيق بخدمات Firebase HTTPS لحماية البيانات أثناء النقل. لا يعني ذلك أن كل تخزين محلي أو نسخة يصدرها المستخدم مشفرة بالطريقة نفسها؛ كما يعتمد أمن الجهاز وحساب البريد على إعداداتك وممارساتك.

## 5. حذف الحساب والاحتفاظ بالبيانات

لحذف الحساب من التطبيق، سجّل الدخول مجددًا إذا طُلب منك ذلك، ثم اختر **حذف الحساب**. يتطلب التطبيق تسجيل دخول حديثًا. يحاول تنفيذ الخطوات التالية بالترتيب:

1. حذف `users/{uid}/progress/state` من Firestore.
2. حذف مستند الحساب الخاص `usage/{uid}` من Firestore.
3. حذف مستخدم Firebase Authentication.
4. بعد نجاح حذف مستخدم Authentication، محاولة إزالة نسخة تقدم الحساب من الجهاز الحالي.

الحذف غير ذري ولا يضمن نجاح جميع الخطوات. إذا لم تسمح صلاحيات Firestore بحذف أحد المستندين أو حدث خطأ، قد تتوقف العملية قبل حذف حساب Authentication، وقد يكون أحد المستندين قد حُذف والآخر لم يُحذف. وإذا فشل حذف حساب Authentication بعد حذف مستندات Firestore، قد يبقى الحساب مع تعطيل مزامنته إلى أن تعيد محاولة الحذف. وإذا تعذرت إزالة النسخة المحلية بعد حذف الحساب، فقد تبقى على الجهاز الحالي. تسمح قواعد Firestore المنشورة للحساب بحذف مستند `usage/{uid}` الخاص به. ومع ذلك، قد يفشل هذا الطلب أو أي خطوة أخرى؛ لذلك لا يعني بدء الحذف اكتماله فورًا أو نجاح جميع مراحله.

لا يحذف هذا المسار سجلات `usage_daily` المشتركة ولا يعدلها. كما لا يحذف تلقائيًا بيانات الضيف المنفصلة، أو النسخ على أجهزة أخرى، أو الملفات التي صدّرتها. قد تحتاج إلى إزالة النسخ المحلية أو المصدرة كلٌّ على حدة.
لحذف النسخ المحلية المتبقية، امسح بيانات التطبيق على كل جهاز احتفظ بها واحذف النسخ المصدّرة منفصلًا؛ حذف الحساب السحابي قد يمنع تسجيل الدخول مجددًا.

بحسب [معلومات الخصوصية لدى Firebase](https://firebase.google.com/support/privacy)، تحتفظ Firebase بعنوان IP الذي تسجله خدمة Authentication لبضعة أسابيع. وتُزال معلومات Authentication الأخرى من الأنظمة الحية والنسخ الاحتياطية خلال 180 يومًا من حذف مستخدم Firebase. لا تنطبق هذه المدة بوصفها ضمانًا لحذف كل بيانات Firestore أو السجلات المشتركة أو النسخ المحلية والنسخ التي صدّرتها.

## 6. طلب المساعدة أو الحذف بالبريد

إذا تعذر عليك تسجيل الدخول، راسل [abdo112000anad@gmail.com](mailto:abdo112000anad@gmail.com?subject=Patente%20B%20account%20deletion%20request). اذكر البريد المستخدم للحساب ومعرّف Firebase UID إن كان متاحًا، لتسهيل تحديد الحساب. لا ترسل كلمة المرور أو بيانات الدفع أو وثائق الهوية. قد نحتاج إلى التحقق من ملكيتك للحساب قبل معالجة الطلب.

تتوفر أيضًا [صفحة طلب حذف الحساب](https://abdo112000anad-create.github.io/Patente-B-Final/delete-account.html). الصفحة ثابتة؛ يفتح رابط البريد تطبيق البريد ولا يحذف البيانات تلقائيًا. لا تمثل الصفحة أو إرسال الرسالة تأكيدًا بأن الحذف اكتمل، ولا تحدد مدة معالجة مضمونة.

## 7. التواصل والتغييرات

للاستفسارات المتعلقة بالخصوصية أو طلب المساعدة في حذف الحساب: [abdo112000anad@gmail.com](mailto:abdo112000anad@gmail.com). سنحدّث هذه السياسة إذا تغيرت معالجة البيانات أو وظائف التطبيق تغييرًا جوهريًا، ويُذكر تاريخ نفاذ النسخة في أعلاها.
