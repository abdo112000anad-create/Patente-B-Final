# مراجعات قاموس v79 وتصحيح Q19550

تضيف هذه النسخة خمسة مداخل إلى مراجعات السياق الخمس السابقة. الأعداد أدناه أُعيد احتسابها من بيانات `main` التي راجعها الفرع (بنك الأسئلة الإيطالي وبيانات الدروس). هذه مراجعة لغوية للمحتوى الحالي، لا موافقة من المالك، ولا اعتماد قانوني لمصطلح عربي. لم تُغيّر الترجمات الإيطالية أو إجابات الأسئلة.

## قرارات القاموس

| المدخل | المقابل في التطبيق | النطاق الحالي والتحفظ |
|---|---|---|
| `aumenta` | يزيد / تزداد (بحسب الفاعل والسياق) | يظهر في 43 سؤالًا وسياقين دراسيين؛ هو فعل لا الاسم «زيادة»، وتتبدل المطابقة والتركيب بحسب الجملة. راجع [Treccani: aumentare](https://www.treccani.it/vocabolario/aumentare/) و[Cambridge: increase](https://dictionary.cambridge.org/dictionary/english-arabic/increase). |
| `principali` | رئيسية | 80 سؤالًا و14 سياقًا دراسيًا؛ مناسبة وصفية للسياقات المؤنثة المجموعة في التطبيق. [ACI، المادة 2](https://aci.gov.it/codice-della-strada/art-2/) يثبت أن *strade extraurbane principali* فئة طرق قانونية B، لكنه لا يثبت مقابلاً عربيًا رسميًا. عند شرح الفئة يفضّل: «الطرق خارج المدن من الفئة الرئيسية (B)». راجع [Treccani: principale](https://www.treccani.it/vocabolario/principale/). |
| `lavori` | أعمال / أشغال | 37 سؤالًا و3 سياقات دراسية؛ في *lavori stradali* و*lavori in corso* المقصود أعمال طرق/أشغال جارية، لا الوظائف. راجع [ACI، المادة 21](https://www.aci.it/fileadmin/cds/art-21.php)، [قواعد القيادة من ACI](https://aci.gov.it/attivita-e-progetti/educazione-e-sicurezza-stradale/guida-sicura-su-strada/regole-alla-guida/) و[Treccani: lavoro](https://www.treccani.it/vocabolario/lavoro/). |
| `titolare` | حامل رخصة القيادة | جميع الأسئلة الـ37 في البيانات الحالية تتعلق بحامل رخصة أو فئتها؛ لذلك لا تصلح ترجمة «الميّال». الكلمة متعددة المعاني خارج هذا السياق. راجع [Treccani: titolare](https://www.treccani.it/vocabolario/titolare1/)، [Reverso](https://dizionario.reverso.net/italiano-arabo/titolare) و[ACI، المادة 116](https://aci.gov.it/codice-della-strada/art-116/). |
| `simbolo` | رمز | أُبقيت كما هي بعد مراجعة 70 سؤالًا وسياقين دراسيين عن الرموز على مفاتيح التشغيل ولمبات البيان. قد تلائم «علامة» أو «مؤشر» معنى آخر؛ المراجعة لا تعمم خارج هذه الأمثلة. راجع [Treccani: simbolo](https://www.treccani.it/vocabolario/simbolo/) و[Reverso Context](https://context.reverso.net/traduzione/italiano-arabo/simbolo/). |

تظل المداخل الخمسة السابقة (`danni`, `ridurre`, `provenienti`, `giungendo`, `pressione`) محفوظة في سجل v79 مع مصادرها وملاحظاتها. المصدر القابل لإعادة البناء هو `data/dictionary_context_reviews_v79.json`؛ ومنه يُعاد توليد قاموس JSON وSQLite، بدل تعديل نسخة قاعدة قديمة يدويًا.

## السؤال Q19550

كان النص العربي السابق يقول إن الإشارة «تسمح» بالتجاوز، بينما الإيطالية تقول *vieta il sorpasso* (تحظر التجاوز). تؤكد صورة السؤال علامة منع التجاوز، كما تتسق الإجابة `VERO` مع [ACI، المادة 148](https://aci.gov.it/codice-della-strada/art-148/) وصفحة السؤال ضمن [موضوع حظر التجاوز](https://www.quizpatenteapp.com/manuale-patente/argomento-teoria/domanda/92224). صُحح حقل العربية وحده في `data/questions.json` و`data/questions.it.json` إلى:

> الإشارة الموضَّحة تحظر تجاوز المركبات بعضها بعضًا، حتى لو أمكن إتمام المناورة داخل نصف الطريق المخصَّص لاتجاه سير واحد.

لم تتغير صياغة السؤال الإيطالية أو مفتاح الإجابة أو الموضوع أو الصفحة أو مرجع الصورة.

## ما لم يُحسم

- لا تدّعي «رئيسية» أنها مصطلح عربي قانوني رسمي للفئة B؛ هي مقابلة وصفية للنص التعليمي.
- مدخل `titolare` صالح لمجموعة الأسئلة الحالية فقط، لا لكل استعمالات الكلمة الإيطالية.
- بقية التصحيحات اللغوية والقانونية الواردة في دفعات فرع التدقيق لم تُنقل بلا تحقق مستقل. يظل القاموس الآلي والمداخل غير المراجعة موسومة بأنها تحتاج مراجعة.
- الاختبارات الآلية تثبت اتساق بيانات الأسئلة والقاموس وSQLite ونطاقات أمثلة الكلمات؛ لا تستبدل مراجعة مترجم لكل استعمال ولا تثبت تشغيل التطبيق على جهاز.
