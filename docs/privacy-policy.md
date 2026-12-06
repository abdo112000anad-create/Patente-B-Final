# سياسة الخصوصية — Patente B بالعربي (Android v89)

> **هذه نسخة معلوماتية للمراجعة النهائية من الناشر؛ لم تُنشر على موقع عام ولم تُقدَّم إلى Google Play Console، ولم تخضع لمراجعة قانونية بشرية أو لاستشارة قانونية.** أُعدّت وفق الشيفرة والإعدادات المستهدفة لإصدار `89.0.0` بتاريخ 6 ديسمبر 2026. لا تُنشر قبل التحقق من بيانات الناشر وبريد الاتصال المثبتين هنا وإضافة أي عنوان أو بيانات اتصال قانونية لازمة، والتحقق من مزودي الخدمات والمنطقة والاحتفاظ والحذف. لا تمثل هذه الوثيقة استشارة قانونية.

## العربية

### من المسؤول؟

الناشر/المتحكم بالبيانات: **ABDELRAHMAN AHMED ABDELHAMID EID**. بريد الخصوصية: **abdo112000anad@gmail.com**. الاسم القانوني وبريد الخصوصية أعلاه أكدهما المالك لهذه الوثيقة؛ يجب التحقق منهما وتحديد عنوان المتحكم وأي بيانات اتصال قانونية لازمة قبل النشر. كما يجب تحديد الأساس القانوني لكل معالجة ومراجعة متطلبات GDPR وقواعد المتاجر في البلدان التي يتوفر فيها التطبيق. لا تخمّن العنوان أو البيانات غير المؤكدة.

تخص هذه الوثيقة تطبيق Android `Patente B بالعربي` الإصدار 89.0.0، بما في ذلك مساعد الأسئلة. قد تختلف معالجة الموقع أو النسخ الأخرى من التطبيق.

### ما البيانات التي يعالجها التطبيق؟

- **الحساب الاختياري:** عند تسجيل الدخول بالبريد وكلمة المرور أو Google، يعالج Firebase Authentication معرّف المستخدم والبريد، وقد يعالج الاسم وصورة/بيانات الملف التي يوفرها Google. كلمات المرور تُرسل إلى Firebase Authentication للتحقق ولا تظهر في سجل المحادثة أو مستند تقدم التطبيق.
- **التقدم الدراسي:** يبقى التقدم على الجهاز افتراضيًا. يشمل ذلك الدروس المكتملة والمراجعة، المفضلة والأخطاء، إحصاءات الأسئلة والموضوعات، نتائج الجلسات، مواعيد المراجعة والهدف اليومي. إذا سجّل المستخدم الدخول ووثّق بريده، يزامن التطبيق نسخة من هذا التقدم مع Cloud Firestore تحت معرّف حسابه. لا تُزامَن المحادثة مع المساعد ضمن مخطط تقدم التطبيق.
- **عدادات الاستخدام:** قد ينشئ Firebase Authentication معرّفًا مجهولًا لأغراض عدّ الاستخدام حتى للزائر. يحفظ Firestore عدادات يومية للنصوص والمرفقات، ومعرّف المستخدم المجهول أو المسجّل في مستند الاستخدام الفردي، وعدادات مجمعة يومية في `usage_daily`. لا يحفظ عداد النص محتوى السؤال، ولا توجد حصة يومية نصية مفروضة من التطبيق في إصدار 89 الحالي؛ توجد حصة للمرفقات فقط، وهي best-effort وليست ضمانًا ضد التجاوز.
- **الأسئلة النصية للمساعد:** يُرسل نص السؤال وحده إلى واجهة Pollinations.ai Free API Classic عبر HTTPS باستخدام طلب GET؛ يظهر نص السؤال داخل مسار عنوان URL. لا يرسل التطبيق إلى Pollinations سياق الدرس أو المرفقات أو مقتطفات ACI. يوجد حد نقل تقني يبلغ 7000 بايت للرابط؛ وتُرفض الأسئلة التي تتجاوزه برسالة واضحة دون اقتطاعها. يحاول التطبيق حجب مؤشرات شائعة لبعض البيانات الشخصية في النص، لكن هذا فحص آلي غير كامل ولا يضمن اكتشاف كل اسم أو معلومة حساسة.
- **المرفقات:** الصور وPDF وTXT والملفات الصوتية التي يختارها المستخدم أو يسجلها تُرسل إلى Firebase AI Logic لاستخدام نموذج Gemini. هذا المسار منفصل عن Pollinations؛ لا يمرر التطبيق الملفات أو الصوت المسجل إلى Pollinations. لا يوجد فحص موثوق لمحتوى الملف لاكتشاف البيانات الشخصية؛ لا ترفق مستندات تحتوي بيانات حساسة.
- **الإملاء:** في Android يستخدم التطبيق واجهة التعرف على الكلام في النظام، ويستقبل النص المتعرف عليه فقط ثم يرسله إلى مزود الإجابة عند إرسال المستخدم. قد يعالج تطبيق/مزود التعرف الصوت نفسه وفق شروطه. في بعض المتصفحات قد يُستخدم مزود التعرف المدمج في المتصفح. أما الصوت الذي يسجله المستخدم أو يرفقه عمدًا فيُرسل كملف إلى Firebase AI Logic.
- **الإعلانات:** يثبت تاريخ Git أن تكامل Google Mobile Ads/AdMob وUMP كان موجودًا في إصدار سابق ثم أزيل فعليًا في [commit `a585c4f3e90e2bb3c917ee88cc5fec6ef03eb3be`](https://github.com/abdo112000anad-create/Patente-B-Final/commit/a585c4f3e90e2bb3c917ee88cc5fec6ef03eb3be)، بما في ذلك تغييرات المصدر وManifest والاعتماديات ذات الصلة. في فحص المصدر السابق لـv86 لم يظهر التكامل في المصدر وManifest واعتماديات Release المفحوصة؛ وجميع الدروس الخمسين متاحة دون إعلانات. يظل جمع Firebase Analytics معطّلًا في إعداد Manifest. كانت نتائج بناء AAB موقّعة وفحص سلامة ZIP وبصمة الشهادة تخص v86؛ ولا تثبت أن v89 قد بُني أو وُقّع؛ ولم يُظهر فحص استهدافي لمحتويات AAB مؤشرات AdMob/UMP المحددة في الأرشيف أو Manifest أو DEX. هذا ليس مراجعة شاملة لكل SDK أو التقاطًا لحركة الشبكة على جهاز، لذلك يجب مراجعة بقية الاتصالات والخدمات قبل النشر.
- **بيانات تقنية:** تتلقى الخدمات السحابية عنوان IP وبيانات الطلب اللازمة للاتصال. تذكر سياسة Pollinations تسجيل بيانات مثل وقت الطلب ونقطته وحالته وIP/البلد وبيانات الإحالة/التطبيق. لا يطلب التطبيق موقع GPS ولا إذن الموقع. قد تستنتج بعض الخدمات بلدًا تقريبيًا من IP.

### مع من تُشارك البيانات؟

1. **Pollinations.ai:** نص السؤال النصي عبر `https://text.pollinations.ai/` مع بيانات الاتصال التي ترافق طلب HTTPS. قد تستخدم Pollinations مزودي استدلال خارجيين بممارسات مختلفة، وقد تتم معالجة خارج المنطقة الاقتصادية الأوروبية. في اختباري اتصال غير شخصيين أُجريا في 1 و2 ديسمبر 2026، أعادت الاستجابتان `Cache-Control: public, max-age=31536000, immutable`. يعني ذلك أن الاستجابتين قد تُخزّنان في مخبأ عام حتى سنة؛ لا يثبت أن كل طلب يُخزن، لكنه يجعل إدخال أي سر أو بيانات شخصية خطرًا. راجع [سياسة الخصوصية](https://pollinations.ai/privacy) و[الشروط](https://pollinations.ai/terms) و[وثائق API](https://gen.pollinations.ai/docs). قد تتغير الخدمة أو تتوقف، ولا نضمن مجانية مستمرة أو توفرًا أو صحة المخرجات.
2. **Google/Firebase:** يستخدم Firebase Authentication للحسابات والمعرّفات المجهولة، وCloud Firestore لمزامنة التقدم والعدادات، وFirebase AI Logic/Gemini لتحليل المرفقات. يستخدم App Check على Android للمساعدة في حماية اتصالات Firebase. اطّلع على [خصوصية Firebase](https://firebase.google.com/support/privacy) و[Firebase AI Logic](https://firebase.google.com/docs/ai-logic).
3. **مصدر ACI:** عند تحليل مرفق مع سياق درس، قد يطلب التطبيق نص مواد مرورية محددة من صفحات ACI الرسمية عبر HTTPS. يُرسل رقم المادة فقط لهذا الاسترجاع؛ لا يُرسل نص السؤال أو المرفق إلى ACI من هذا المسار.

لا توجد خدمة Worker أو Groq مهيأة في مسار الأسئلة النصية في هذا الإصدار. لا تستخدم هذه الوثيقة تعبير «لا نجمع بيانات» أو «لا نشارك بيانات»، لأن التطبيق يتصل بالخدمات المذكورة.

### التدقيق النصي الآلي للمصادر القانونية

يقرأ `scripts/legal-audit.mjs` قاعدة المعرفة المضمّنة ويجلب صفحات HTTPS من النطاقات الرسمية المسموح بها، ثم يقارن الكلمات الإيطالية المميزة في `textIt` بالنص المستخرج. تُعرَّف «المطابقة» آليًا بتغطية 80% فأكثر. لا يُرسل هذا الفحص أسئلة المستخدم أو تقدمه أو ملفاته، ولا يثبت صحة المعنى القانوني أو استمرار نفاذ النص أو جودة الترجمة العربية؛ ولا يعادل مراجعة بشرية.

### التخزين والاحتفاظ والحذف

يُعرض سجل المحادثة في واجهة الجلسة ولا تحفظه الشيفرة المفحوصة في Firestore أو في التخزين المحلي الدائم. قد تحتفظ Pollinations أو مزودوها بالسؤال أو يخزنونه مؤقتًا/عامًا وفق سياساتهم ورؤوس التخزين؛ لا يملك التطبيق وسيلة لمسح تلك النسخ. تخضع بيانات Google وFirebase لسياسات وإعدادات تلك الخدمات. في الشيفرة المستهدفة حاليًا لـv89 لا يظهر SDK أو Plugin أو مسار طلب إعلانات. لم يُجر اختبار لحركة الشبكة على جهاز؛ لذلك لا يُدّعى غياب اتصالات التشغيل أو السجلات لدى الخدمات الأخرى. مدد الاحتفاظ لدى الأطراف الأخرى لم تُتحقق كلها.

يمكن طلب حذف الحساب من واجهة الحساب داخل التطبيق، مع اشتراط تسجيل دخول حديث. عند نجاح العملية، يحذف التطبيق مستند التقدم `users/{uid}/progress/state` ومستند الاستخدام الفردي `usage/{uid}` ونسخة التقدم المرتبطة بالحساب على الجهاز الحالي، ويحذف حساب Firebase Authentication. كما يطرح من مجاميع `usage_daily` اليومية مساهمات ذلك المعرّف المسجلة في سجل المساهمات، مع إبقاء المستندات المجمعة والبيانات التي تخص مستخدمين آخرين. إذا كان سجل المساهمات غير متوفر للبيانات القديمة، يحاول التطبيق نسبة عدادات اليوم الحالي فقط؛ ولا يمكن فصل مجاميع الأيام التاريخية غير المنسوبة بأمان، لذلك لا تُعدّل. لا يمسح الحذف بيانات الضيف المنفصلة أو نسخ الأجهزة الأخرى أو سجلات ومخابئ مزودي AI. عند فشل الحذف السحابي أو حذف Auth، تبقى نسخة التقدم المحلية؛ وإذا فشل Auth بعد تنظيف البيانات السحابية، يحظر التطبيق المزامنة ويطلب إعادة المحاولة. وإذا تعذر حذف النسخة المحلية بعد نجاح حذف الحساب، يعرض التطبيق تنبيهًا ويوجه المستخدم إلى مسح بيانات التطبيق من إعدادات الجهاز. أُنشئ ملف `delete-account.html` لإرشاد الطلب عبر البريد، لكنه **غير منشور على عنوان ويب عام**؛ يجب استضافته وإدخال رابطه في Play Console قبل النشر.

لإزالة تقدم محلي، استخدم أدوات الجهاز لمسح بيانات التطبيق/المتصفح أو أزل التطبيق. تصدير نسخة احتياطية JSON ينشئ ملفًا محليًا يختاره المستخدم؛ لا يرفعه التطبيق تلقائيًا، لكن استيراده إلى حساب مسجل قد يؤدي إلى مزامنة التقدم.

### النقل والأمان

تستخدم الاتصالات المباشرة التي فُحصت HTTPS/TLS. يحظر Android النسخ الاحتياطي للنظام في Manifest المصدر، ويقيّد CSP نطاقات الاتصال، ويُستخدم App Check لمسارات Firebase على Android. هذه الإجراءات لا تمنع تسجيل السؤال داخل URL أو التخزين الوسيط لدى مزود خارجي، ولا تثبت إعداد قواعد Firestore أو سياسة الاحتفاظ لدى جميع الأطراف. لم يُجر اختبار على جهاز حقيقي ضمن هذا العمل.

### حقوق المستخدم والاتصال

قد تشمل حقوق المستخدم بموجب قوانين الخصوصية الوصول إلى البيانات وتصحيحها ومحوها وتقييدها والاعتراض عليها ونقلها، وتقديم شكوى إلى جهة حماية البيانات المختصة. تُرسل الطلبات إلى **abdo112000anad@gmail.com**. لا تنشر السياسة قبل التحقق من أن هذا هو المتحكم القانوني وتوفير عنوانه وأي بيانات اتصال قانونية لازمة، وتأكيد الأساس القانوني ومدد الاحتفاظ والمناطق والمتلقين وآلية حذف الحساب الخارجية.

### القاصرون والتحديثات

لم يُتحقق من وجود بوابة عمر أو إعداد استهداف عمري في نسخة التطبيق المفحوصة. يجب على الناشر تحديد الفئة العمرية وتطبيق القواعد المحلية، وتوفير حماية مناسبة للقاصرين. تُحدّث هذه السياسة عند تغير المساعد أو مزودي AI أو إعدادات الحساب؛ لا يظهر في مصدر v89 الحالي تكامل إعلاني. لا تصبح هذه الوثيقة معتمدة من الناشر إلا بعد مراجعته لها.

## English

> **This informational copy has not been published or submitted to Google Play Console and has not received human legal review. It is not legal advice.**

### Who is responsible?

Publisher/data controller: **ABDELRAHMAN AHMED ABDELHAMID EID**. Privacy contact: **abdo112000anad@gmail.com**. The legal name and privacy email in this document were supplied by the publisher and still require verification; any legally required postal address or additional contact details must be added without guessing them. Before publication, determine the lawful basis for each processing activity and review GDPR and store requirements in every country where the app is offered.

This document covers the Android application `Patente B بالعربي`, version 89.0.0, including its question assistant. Other platforms or builds may process data differently.

### What information does the app process?

- **Optional account:** When a person signs in with email/password or Google, Firebase Authentication processes an account identifier and email; Google sign-in may also provide a name and profile information. Passwords are handled by Firebase Authentication and are not written into the app’s assistant chat or progress document.
- **Learning progress:** Progress is stored on-device by default. It can include completed/reviewed lessons, favourites and mistakes, question/topic statistics, quiz-session results, review schedules and daily goals. If a person signs in and verifies their email, the app can sync a progress snapshot to Cloud Firestore under that account. The inspected progress schema does not sync assistant conversations.
- **Usage counters:** Firebase Authentication may create an anonymous identifier for quota accounting, including for a guest. Firestore records daily text and attachment counters, an individual usage document associated with the anonymous or signed-in identifier, and aggregate daily totals in `usage_daily`. The text counter does not store question content; version 89 has no app-imposed daily text quota in the current source, but retains an attachment quota on a best-effort basis.
- **Text questions:** The question text alone is sent over HTTPS to Pollinations.ai Free API Classic using a GET request; the text appears in the URL path. Lesson context, attachments and ACI excerpts are not sent to Pollinations. The app applies a technical 7,000-byte URL ceiling and rejects an overlong question with a visible message instead of silently truncating it. A heuristic blocks common indicators of personal data in typed text, but it cannot reliably detect every name or sensitive detail.
- **Attachments:** Images, PDFs, text files and audio files that a user selects or records are sent to Firebase AI Logic for Gemini processing. This is separate from the text route; files and recorded audio are not forwarded to Pollinations. The app does not reliably scan attachment contents for personal data; do not upload sensitive documents.
- **Dictation:** On Android, the app invokes the operating-system speech-recognition interface and receives recognized text, which is sent to the chosen AI service when submitted. The selected Android/browser recognition provider may process the audio under its own terms. Audio deliberately recorded or attached in the assistant is uploaded as a file to Firebase AI Logic.
- **Advertising:** Git history shows that Google Mobile Ads/AdMob and UMP were integrated in an earlier version and were actually removed in [commit `a585c4f3e90e2bb3c917ee88cc5fec6ef03eb3be`](https://github.com/abdo112000anad-create/Patente-B-Final/commit/a585c4f3e90e2bb3c917ee88cc5fec6ef03eb3be), including the related source, manifest and dependency changes. The integration was not simply absent from all prior versions. In the previous v86 source review, the integration was not found in the inspected source, manifest or release dependency set; all 50 lessons were available without ads. Firebase Analytics collection was disabled in that manifest. The signed-AAB, ZIP-integrity and signer-fingerprint checks and targeted archive scan were for v86 only; they do not prove that v89 has been built or signed. This is not a full SDK review or on-device network capture, so other SDK/service traffic still requires review before release.
- **Technical data:** Cloud services receive IP address and request metadata needed to provide connectivity. Pollinations’ privacy policy describes request logs such as timestamps, endpoints, status, IP/country and referrer/app information. The app does not request GPS or location permission. Some services may infer an approximate country from IP.

### Who receives the information?

1. **Pollinations.ai:** Text questions are sent to `https://text.pollinations.ai/` with network data accompanying an HTTPS request. Pollinations may route prompts to external inference providers with different practices; processing may occur outside the European Economic Area. In two non-personal connectivity tests on 1 and 2 December 2026, both responses included `Cache-Control: public, max-age=31536000, immutable`. That means those tested responses could be stored in a public cache for up to a year; it does not prove that every request is cached, but makes secrets or personal data unsafe to submit. See [Privacy](https://pollinations.ai/privacy), [Terms](https://pollinations.ai/terms) and [API documentation](https://gen.pollinations.ai/docs). The service may change or stop; ongoing free availability, uptime and answer accuracy are not guaranteed.
2. **Google/Firebase:** Firebase Authentication is used for accounts and anonymous identifiers; Cloud Firestore stores synced progress and usage counters; Firebase AI Logic/Gemini analyzes attachments. App Check is used on Android to help protect Firebase requests. See [Firebase Privacy](https://firebase.google.com/support/privacy) and [Firebase AI Logic](https://firebase.google.com/docs/ai-logic).
3. **ACI official source:** When analyzing an attachment with lesson context, the app may retrieve specific traffic-law article text from official ACI pages over HTTPS. Only the article number is used for that retrieval; this path does not send the user’s question or attachment to ACI.

No Worker or Groq service is configured in the text-question path in this build. This policy does not claim that the app collects or shares no data.

### Automated legal-source text check

`scripts/legal-audit.mjs` reads the bundled knowledge base, fetches HTTPS pages from an allowlist of official domains, and compares distinctive Italian `textIt` tokens with extracted page text. “Match” means at least 80% token coverage under that automated rule. The check does not send user questions, progress or attachments, and does not establish legal meaning, current validity or Arabic translation quality; it is not human legal review.

### Storage, retention and deletion

The assistant conversation is rendered in the current UI session; the inspected code does not persist it to Firestore or durable local storage. Pollinations or its providers may retain or cache a question under their own policies and response headers; the app cannot erase those copies. Google and Firebase data is subject to each service’s policies and settings. The current source intended for v89 contains no ad SDK, plugin or ad-request path. No on-device network capture was performed, so this does not rule out operational traffic or logs from other services. Exact retention periods for other services and all live project settings have not been verified.

An account can be deleted from the in-app account interface after a recent sign-in. On successful deletion, the app deletes `users/{uid}/progress/state`, the individual `usage/{uid}` document and the account-scoped local progress copy on the current device, and deletes the Firebase Authentication account. It subtracts recorded contributions for that UID from the corresponding shared `usage_daily` totals while keeping the aggregate documents and other users’ contributions. For legacy data without an attribution ledger, it can attribute only the current day’s counters; historical aggregate totals that cannot safely be linked to a UID are left unchanged. Deletion does not remove separate guest data, copies on other devices, or AI-provider logs/caches. If cloud or Auth deletion fails, local progress is retained; if Auth deletion fails after cloud cleanup, synchronization is blocked and the user is asked to retry. If local removal fails after Auth deletion, the app reports the issue and directs the user to clear app data in device settings. A `delete-account.html` request page has been created but is **not published at a public web address**; it must be hosted and its URL entered in Play Console before release.

To remove local progress, use the device’s app/browser storage controls or uninstall the app. Exporting a JSON backup creates a local file chosen by the user; it is not uploaded automatically, but importing it while signed in may sync the progress.

### Transfers and security

The direct network connections inspected use HTTPS/TLS. Android system backup is disabled in the source manifest, the content security policy restricts connection origins, and App Check is used for Firebase flows on Android. These controls do not prevent a prompt from appearing in a URL or being cached/logged by an external provider, and they do not prove the project’s Firestore rules or every provider’s retention settings. No physical-device test was performed as part of this work.

### User rights and contact

Depending on applicable privacy law, users may have rights to access, correct, erase, restrict, object to or receive a copy of their data, and to complain to a competent data-protection authority. Requests should be sent to **abdo112000anad@gmail.com**. Do not publish this policy until the controller identity has been confirmed and any legally required address/contact details, lawful bases, retention periods, processing regions, recipients and an external account-deletion route have been confirmed.

### Children and updates

The inspected app build does not establish an age gate or store age-targeting configuration. The publisher must confirm the target age group, apply local age rules and provide appropriate protections for minors. This policy must be updated when the assistant, AI providers, account features or service settings change; the current v89 source contains no advertising integration. This document has not been approved by the publisher.

## Sources checked for this document

- [Pollinations Privacy Policy](https://pollinations.ai/privacy), [Terms](https://pollinations.ai/terms), and [API documentation](https://gen.pollinations.ai/docs).
- [Firebase Privacy and Security](https://firebase.google.com/support/privacy) and [Firebase AI Logic documentation](https://firebase.google.com/docs/ai-logic).
- [Google Play Data safety guidance](https://support.google.com/googleplay/android-developer/answer/10787469?hl=en).
- [Google Play account deletion requirements](https://support.google.com/googleplay/android-developer/answer/13327111?hl=en).
- Source files reviewed include `src/legal-assistant.mjs`, `src/legal-assistant-firebase-ai.mjs`, `src/firebase-account.mjs`, `src/cloud-progress.mjs`, `src/app.js`, `android/app/build.gradle`, and `android/app/src/main/AndroidManifest.xml`.
