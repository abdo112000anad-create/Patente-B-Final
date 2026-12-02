# مسودة سياسة الخصوصية — Patente B بالعربي (Android v86)

> **مسودة للمراجعة فقط — ليست منشورة أو نهائية.** أُعدّت وفق الشيفرة والإعدادات التي فُحصت لإصدار `86.0.0` بتاريخ 2 ديسمبر 2026. لا تُنشر قبل ملء بيانات الناشر والاتصال، والتحقق من مزودي الخدمات والمنطقة والاحتفاظ والحذف. لا تمثل هذه المسودة استشارة قانونية.

## العربية

### من المسؤول؟

الناشر/المتحكم بالبيانات: **[أدخل الاسم القانوني للناشر]**. بريد الخصوصية: **[أدخل بريدًا مخصصًا لطلبات الخصوصية]**. قبل النشر يجب إدخال الاسم والعنوان ووسيلة الاتصال القانونية، وتحديد الأساس القانوني لكل معالجة، ومراجعة متطلبات GDPR وقواعد المتاجر في البلدان التي يتوفر فيها التطبيق. هذه البيانات غير موجودة في الشيفرة التي فُحصت، لذلك لا يجوز استبدال الحقول بعناوين مفترضة.

تخص هذه المسودة تطبيق Android `Patente B بالعربي` الإصدار 86.0.0، بما في ذلك مساعد الأسئلة. قد تختلف معالجة الموقع أو النسخ الأخرى من التطبيق.

### ما البيانات التي يعالجها التطبيق؟

- **الحساب الاختياري:** عند تسجيل الدخول بالبريد وكلمة المرور أو Google، يعالج Firebase Authentication معرّف المستخدم والبريد، وقد يعالج الاسم وصورة/بيانات الملف التي يوفرها Google. كلمات المرور تُرسل إلى Firebase Authentication للتحقق ولا تظهر في سجل المحادثة أو مستند تقدم التطبيق.
- **التقدم الدراسي:** يبقى التقدم على الجهاز افتراضيًا. يشمل ذلك الدروس المكتملة والمراجعة، المفضلة والأخطاء، إحصاءات الأسئلة والموضوعات، نتائج الجلسات، مواعيد المراجعة والهدف اليومي. إذا سجّل المستخدم الدخول ووثّق بريده، يزامن التطبيق نسخة من هذا التقدم مع Cloud Firestore تحت معرّف حسابه. لا تُزامَن المحادثة مع المساعد ضمن مخطط تقدم التطبيق.
- **عدادات الاستخدام:** قد ينشئ Firebase Authentication معرّفًا مجهولًا لأغراض عدّ الاستخدام حتى للزائر. يحفظ Firestore عدادات يومية للنصوص والمرفقات، ومعرّف المستخدم المجهول أو المسجّل في مستند الاستخدام الفردي، وعدادات مجمعة يومية في `usage_daily`. لا يحفظ عداد النص محتوى السؤال، ولا توجد حصة يومية نصية في الإصدار 86؛ توجد حصة للمرفقات فقط، وهي best-effort وليست ضمانًا ضد التجاوز.
- **الأسئلة النصية للمساعد:** يُرسل نص السؤال وحده إلى واجهة Pollinations.ai Free API Classic عبر HTTPS باستخدام طلب GET؛ يظهر نص السؤال داخل مسار عنوان URL. لا يرسل التطبيق إلى Pollinations سياق الدرس أو المرفقات أو مقتطفات ACI. يوجد حد نقل تقني يبلغ 7000 بايت للرابط؛ وتُرفض الأسئلة التي تتجاوزه برسالة واضحة دون اقتطاعها. يحاول التطبيق حجب مؤشرات شائعة لبعض البيانات الشخصية في النص، لكن هذا فحص آلي غير كامل ولا يضمن اكتشاف كل اسم أو معلومة حساسة.
- **المرفقات:** الصور وPDF وTXT والملفات الصوتية التي يختارها المستخدم أو يسجلها تُرسل إلى Firebase AI Logic لاستخدام نموذج Gemini. هذا المسار منفصل عن Pollinations؛ لا يمرر التطبيق الملفات أو الصوت المسجل إلى Pollinations. لا يوجد فحص موثوق لمحتوى الملف لاكتشاف البيانات الشخصية؛ لا ترفق مستندات تحتوي بيانات حساسة.
- **الإملاء:** في Android يستخدم التطبيق واجهة التعرف على الكلام في النظام، ويستقبل النص المتعرف عليه فقط ثم يرسله إلى مزود الإجابة عند إرسال المستخدم. قد يعالج تطبيق/مزود التعرف الصوت نفسه وفق شروطه. في بعض المتصفحات قد يُستخدم مزود التعرف المدمج في المتصفح. أما الصوت الذي يسجله المستخدم أو يرفقه عمدًا فيُرسل كملف إلى Firebase AI Logic.
- **الإعلانات:** تكامل Google Mobile Ads/AdMob وUMP وPlugin ومعرّفات الاختبار باقية في المشروع والبناء لإصدار مستقبلي، لكن v86 يعطّلها: لا يهيّئ التطبيق SDK أو UMP ولا يطلب إعلانًا أو يحمّله أو يعرضه. فُحص Manifest المدمج لبناء release وتأكد غياب `MobileAdsInitProvider` وأذونات Android الخاصة بـAdvertising ID وPrivacy Sandbox الإعلاني. لم يُجر اختبار لحركة الشبكة على جهاز، لذلك لا يُدّعى انعدام أي اتصال تلقائي من SDK. Firebase Analytics معطّل ولا توجد مكالمات Analytics معروفة في الشيفرة المفحوصة.
- **بيانات تقنية:** تتلقى الخدمات السحابية عنوان IP وبيانات الطلب اللازمة للاتصال. تذكر سياسة Pollinations تسجيل بيانات مثل وقت الطلب ونقطته وحالته وIP/البلد وبيانات الإحالة/التطبيق. لا يطلب التطبيق موقع GPS ولا إذن الموقع. قد تستنتج بعض الخدمات بلدًا تقريبيًا من IP.

### مع من تُشارك البيانات؟

1. **Pollinations.ai:** نص السؤال النصي عبر `https://text.pollinations.ai/` مع بيانات الاتصال التي ترافق طلب HTTPS. قد تستخدم Pollinations مزودي استدلال خارجيين بممارسات مختلفة، وقد تتم معالجة خارج المنطقة الاقتصادية الأوروبية. في اختباري اتصال غير شخصيين أُجريا في 1 و2 ديسمبر 2026، أعادت الاستجابتان `Cache-Control: public, max-age=31536000, immutable`. يعني ذلك أن الاستجابتين قد تُخزّنان في مخبأ عام حتى سنة؛ لا يثبت أن كل طلب يُخزن، لكنه يجعل إدخال أي سر أو بيانات شخصية خطرًا. راجع [سياسة الخصوصية](https://pollinations.ai/privacy) و[الشروط](https://pollinations.ai/terms) و[وثائق API](https://gen.pollinations.ai/docs). قد تتغير الخدمة أو تتوقف، ولا نضمن مجانية مستمرة أو توفرًا أو صحة المخرجات.
2. **Google/Firebase:** يستخدم Firebase Authentication للحسابات والمعرّفات المجهولة، وCloud Firestore لمزامنة التقدم والعدادات، وFirebase AI Logic/Gemini لتحليل المرفقات. يستخدم App Check على Android للمساعدة في حماية اتصالات Firebase. اطّلع على [خصوصية Firebase](https://firebase.google.com/support/privacy) و[Firebase AI Logic](https://firebase.google.com/docs/ai-logic).
3. **Google Mobile Ads وUMP:** ملفات SDK وPlugin وإعدادات الاختبار محفوظة لإصدار مستقبلي، لكن v86 لا يستدعي تهيئة UMP أو AdMob ولا يرسل طلبات إعلانية مقصودة أو يعرض إعلانات. فُحص Manifest المدمج لبناء release وتأكد غياب `MobileAdsInitProvider` وأذونات Advertising ID وPrivacy Sandbox الإعلاني. لم يُختبر اتصال SDK على جهاز؛ أعد الفحص إذا تغير البناء أو قبل النشر. عند إعادة التفعيل مستقبلًا، تُراجع بيانات SDK وفق [إفصاح Google Mobile Ads عن بيانات Play](https://developers.google.com/admob/android/privacy/play-data-disclosure).
4. **مصدر ACI:** عند تحليل مرفق مع سياق درس، قد يطلب التطبيق نص مواد مرورية محددة من صفحات ACI الرسمية عبر HTTPS. يُرسل رقم المادة فقط لهذا الاسترجاع؛ لا يُرسل نص السؤال أو المرفق إلى ACI من هذا المسار.

لا توجد خدمة Worker أو Groq مهيأة في مسار الأسئلة النصية في هذا الإصدار. لا تستخدم هذه المسودة تعبير «لا نجمع بيانات» أو «لا نشارك بيانات»، لأن التطبيق يتصل بالخدمات المذكورة.

### التخزين والاحتفاظ والحذف

يُعرض سجل المحادثة في واجهة الجلسة ولا تحفظه الشيفرة المفحوصة في Firestore أو في التخزين المحلي الدائم. قد تحتفظ Pollinations أو مزودوها بالسؤال أو يخزنونه مؤقتًا/عامًا وفق سياساتهم ورؤوس التخزين؛ لا يملك التطبيق وسيلة لمسح تلك النسخ. تخضع بيانات Google وFirebase لسياسات وإعدادات تلك الخدمات. الإعلانات غير مفعّلة في v86؛ وManifest release المدمج الذي فُحص لا يحتوي مُهيّئ AdMob التلقائي أو أذونات معرّفات الإعلانات، لكن لم يُجر اختبار لحركة الشبكة على جهاز، فلا يُدّعى انعدام اتصال SDK. مدد الاحتفاظ لدى الأطراف الأخرى لم تُتحقق كلها.

يمكن حذف بيانات الحساب من واجهة الحساب داخل التطبيق، مع اشتراط تسجيل دخول حديث. عند نجاح الحذف، يحذف التطبيق مستند التقدم السحابي `users/{uid}/progress/state` ومستند الاستخدام الفردي `usage/{uid}`، ويحذف نسخة الحساب المحلية من الجهاز الحالي. **الحذف غير شامل حاليًا:** لا يحذف التطبيق مستندات العدادات المجمعة `usage_daily`، ولا يزيل معرّفات Firebase Auth المجهولة التي أُنشئت للزوار، ولا يمسح بيانات زائر منفصلة أو نسخًا محلية على أجهزة أخرى، ولا يستطيع حذف سجل/مخابئ مزودي AI أو الإعلانات. لا توجد حاليًا صفحة ويب عامة موثقة لطلب حذف الحساب خارج التطبيق. يجب إصلاح هذه الفجوات وتحديد آلية الطلب الخارجي قبل نشر التطبيق أو تقديم Data Safety نهائي.

لإزالة تقدم محلي، استخدم أدوات الجهاز لمسح بيانات التطبيق/المتصفح أو أزل التطبيق. تصدير نسخة احتياطية JSON ينشئ ملفًا محليًا يختاره المستخدم؛ لا يرفعه التطبيق تلقائيًا، لكن استيراده إلى حساب مسجل قد يؤدي إلى مزامنة التقدم.

### النقل والأمان

تستخدم الاتصالات المباشرة التي فُحصت HTTPS/TLS. يحظر Android النسخ الاحتياطي للنظام في Manifest المصدر، ويقيّد CSP نطاقات الاتصال، ويُستخدم App Check لمسارات Firebase على Android. هذه الإجراءات لا تمنع تسجيل السؤال داخل URL أو التخزين الوسيط لدى مزود خارجي، ولا تثبت إعداد قواعد Firestore أو سياسة الاحتفاظ لدى جميع الأطراف. لم يُجر اختبار على جهاز حقيقي ضمن هذا العمل.

### حقوق المستخدم والاتصال

قد تشمل حقوق المستخدم بموجب قوانين الخصوصية الوصول إلى البيانات وتصحيحها ومحوها وتقييدها والاعتراض عليها ونقلها، وتقديم شكوى إلى جهة حماية البيانات المختصة. تُرسل الطلبات إلى **[بريد الخصوصية الذي يحدده الناشر]**. لا تنشر السياسة قبل تعيين المتحكم وبيانات الاتصال، وتأكيد الأساس القانوني ومدد الاحتفاظ والمناطق والمتلقين وآلية حذف الحساب الخارجية.

### القاصرون والتحديثات

لم يُتحقق من وجود بوابة عمر أو إعداد استهداف عمري في نسخة التطبيق المفحوصة. يجب على الناشر تحديد الفئة العمرية وتطبيق القواعد المحلية، وتوفير حماية مناسبة للقاصرين. تُحدّث هذه السياسة عند تغير المساعد أو مزودي AI أو SDK الإعلانات أو إعدادات الحساب. لا تُعد هذه المسودة نهائية إلى أن يراجعها الناشر.

## English

### Who is responsible?

Publisher/data controller: **[insert the publisher’s legal name]**. Privacy contact: **[insert a dedicated privacy-request email]**. Before publication, the publisher must provide its legal identity and contact details, determine the lawful basis for each processing activity, and review GDPR and store requirements in every country where the app is offered. These details are not present in the inspected source, so they must not be guessed.

This draft covers the Android application `Patente B بالعربي`, version 86.0.0, including its question assistant. Other platforms or builds may process data differently.

### What information does the app process?

- **Optional account:** When a person signs in with email/password or Google, Firebase Authentication processes an account identifier and email; Google sign-in may also provide a name and profile information. Passwords are handled by Firebase Authentication and are not written into the app’s assistant chat or progress document.
- **Learning progress:** Progress is stored on-device by default. It can include completed/reviewed lessons, favourites and mistakes, question/topic statistics, quiz-session results, review schedules and daily goals. If a person signs in and verifies their email, the app can sync a progress snapshot to Cloud Firestore under that account. The inspected progress schema does not sync assistant conversations.
- **Usage counters:** Firebase Authentication may create an anonymous identifier for quota accounting, including for a guest. Firestore records daily text and attachment counters, an individual usage document associated with the anonymous or signed-in identifier, and aggregate daily totals in `usage_daily`. The text counter does not store question content; version 86 has no app-imposed daily text quota, but retains an attachment quota on a best-effort basis.
- **Text questions:** The question text alone is sent over HTTPS to Pollinations.ai Free API Classic using a GET request; the text appears in the URL path. Lesson context, attachments and ACI excerpts are not sent to Pollinations. The app applies a technical 7,000-byte URL ceiling and rejects an overlong question with a visible message instead of silently truncating it. A heuristic blocks common indicators of personal data in typed text, but it cannot reliably detect every name or sensitive detail.
- **Attachments:** Images, PDFs, text files and audio files that a user selects or records are sent to Firebase AI Logic for Gemini processing. This is separate from the text route; files and recorded audio are not forwarded to Pollinations. The app does not reliably scan attachment contents for personal data; do not upload sensitive documents.
- **Dictation:** On Android, the app invokes the operating-system speech-recognition interface and receives recognized text, which is sent to the chosen AI service when submitted. The selected Android/browser recognition provider may process the audio under its own terms. Audio deliberately recorded or attached in the assistant is uploaded as a file to Firebase AI Logic.
- **Advertising:** The Google Mobile Ads/AdMob SDK, UMP, native plugin and test IDs remain in the project/build for a future release, but v86 disables them: the app does not initialize AdMob or UMP and does not request, load or show ads. The merged release manifest was inspected and contains neither `MobileAdsInitProvider` nor Android Advertising ID/Privacy Sandbox ad permissions. No on-device network-traffic test was performed, so this does not establish that the packaged SDK makes no automatic connection. Firebase Analytics is disabled and no Firebase Analytics calls were found in the inspected source.
- **Technical data:** Cloud services receive IP address and request metadata needed to provide connectivity. Pollinations’ privacy policy describes request logs such as timestamps, endpoints, status, IP/country and referrer/app information. The app does not request GPS or location permission. Some services may infer an approximate country from IP.

### Who receives the information?

1. **Pollinations.ai:** Text questions are sent to `https://text.pollinations.ai/` with network data accompanying an HTTPS request. Pollinations may route prompts to external inference providers with different practices; processing may occur outside the European Economic Area. In two non-personal connectivity tests on 1 and 2 December 2026, both responses included `Cache-Control: public, max-age=31536000, immutable`. That means those tested responses could be stored in a public cache for up to a year; it does not prove that every request is cached, but makes secrets or personal data unsafe to submit. See [Privacy](https://pollinations.ai/privacy), [Terms](https://pollinations.ai/terms) and [API documentation](https://gen.pollinations.ai/docs). The service may change or stop; ongoing free availability, uptime and answer accuracy are not guaranteed.
2. **Google/Firebase:** Firebase Authentication is used for accounts and anonymous identifiers; Cloud Firestore stores synced progress and usage counters; Firebase AI Logic/Gemini analyzes attachments. App Check is used on Android to help protect Firebase requests. See [Firebase Privacy](https://firebase.google.com/support/privacy) and [Firebase AI Logic](https://firebase.google.com/docs/ai-logic).
3. **Google Mobile Ads and UMP:** The SDK, plugin and test configuration remain in the project/build for a future release, but v86 does not invoke UMP or AdMob initialization and does not intentionally request or display ads. The merged release manifest was checked and omits `MobileAdsInitProvider` and Android Advertising ID/Privacy Sandbox ad permissions. Runtime network traffic was not tested on a device; re-check if the build changes or before publication. If ads are enabled in a later release, review the SDK data against Google’s [Mobile Ads Play data disclosure](https://developers.google.com/admob/android/privacy/play-data-disclosure).
4. **ACI official source:** When analyzing an attachment with lesson context, the app may retrieve specific traffic-law article text from official ACI pages over HTTPS. Only the article number is used for that retrieval; this path does not send the user’s question or attachment to ACI.

No Worker or Groq service is configured in the text-question path in this build. This policy does not claim that the app collects or shares no data.

### Storage, retention and deletion

The assistant conversation is rendered in the current UI session; the inspected code does not persist it to Firestore or durable local storage. Pollinations or its providers may retain or cache a question under their own policies and response headers; the app cannot erase those copies. Google and Firebase data is subject to each service’s policies and settings. Ads are disabled in v86; the inspected merged release manifest omits the automatic AdMob initializer and ad-ID permissions, but no on-device network test was performed, so zero SDK traffic is not claimed. Exact retention periods for other services and all live project settings have not been verified.

An account can be deleted from the in-app account interface, subject to a recent sign-in. On success, the app deletes the cloud progress document `users/{uid}/progress/state` and individual usage document `usage/{uid}`, and removes the account-scoped local copy from the current device. **Deletion is not complete in the current implementation:** aggregate `usage_daily` documents are not deleted; Firebase anonymous Auth identifiers created for guests are not removed; separate guest data and local copies on other devices remain; and the app cannot delete AI/ad-provider logs or caches. There is currently no verified public web page for requesting account deletion outside the app. These gaps and an external request route must be addressed before release or final Data Safety submission.

To remove local progress, use the device’s app/browser storage controls or uninstall the app. Exporting a JSON backup creates a local file chosen by the user; it is not uploaded automatically, but importing it while signed in may sync the progress.

### Transfers and security

The direct network connections inspected use HTTPS/TLS. Android system backup is disabled in the source manifest, the content security policy restricts connection origins, and App Check is used for Firebase flows on Android. These controls do not prevent a prompt from appearing in a URL or being cached/logged by an external provider, and they do not prove the project’s Firestore rules or every provider’s retention settings. No physical-device test was performed as part of this work.

### User rights and contact

Depending on applicable privacy law, users may have rights to access, correct, erase, restrict, object to or receive a copy of their data, and to complain to a competent data-protection authority. Requests should be sent to **[publisher’s designated privacy contact]**. Do not publish this policy until the controller and contact details, lawful bases, retention periods, processing regions, recipients and an external account-deletion route have been confirmed.

### Children and updates

The inspected app build does not establish an age gate or store age-targeting configuration. The publisher must confirm the target age group, apply local age rules and provide appropriate protections for minors. This policy must be updated when the assistant, AI providers, advertising SDKs, account features or service settings change. This draft is not final until reviewed by the publisher.

## Sources checked for this draft

- [Pollinations Privacy Policy](https://pollinations.ai/privacy), [Terms](https://pollinations.ai/terms), and [API documentation](https://gen.pollinations.ai/docs).
- [Firebase Privacy and Security](https://firebase.google.com/support/privacy) and [Firebase AI Logic documentation](https://firebase.google.com/docs/ai-logic).
- [Google Mobile Ads Android Play data disclosure](https://developers.google.com/admob/android/privacy/play-data-disclosure).
- [Google Play Data safety guidance](https://support.google.com/googleplay/android-developer/answer/10787469?hl=en).
- Source files reviewed include `src/legal-assistant.mjs`, `src/legal-assistant-firebase-ai.mjs`, `src/firebase-account.mjs`, `src/cloud-progress.mjs`, `src/app.js`, `android/app/build.gradle`, and `android/app/src/main/AndroidManifest.xml`.
