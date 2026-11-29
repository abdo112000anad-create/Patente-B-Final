# ملاحظات مصدر TLS pinning

## القياس الذي استند إليه الكود

في 29 نوفمبر 2026 أُجري TLS handshake مباشر بـOpenSSL إلى المضيف المرشح:

- المصدر: [https://patente-b-legal-assistant-proxy.abdo112000anad.workers.dev/](https://patente-b-legal-assistant-proxy.abdo112000anad.workers.dev/)
- جرى تحديد SNI إلى المضيف نفسه والتحقق من سلسلة الشهادات التي قدمتها الشبكة. لم يُرسل سؤال أو رمز مصادقة، ولم يُختبر رد HTTP أو Worker منشور.
- اسم موضوع شهادة الطرف `CN=abdo112000anad.workers.dev`، وتتضمن SANs `*.abdo112000anad.workers.dev` و`abdo112000anad.workers.dev`.
- صلاحية الشهادة الطرفية المرصودة: 25 أكتوبر 2026 إلى 23 يناير 2027. جهة إصدارها `Let's Encrypt YE1`.
- سلسلة الشهادات المرصودة تضمنت `Let's Encrypt YE1` ثم شهادة `ISRG Root YE` موقعة من `ISRG Root X2`، مع شهادات الجذر التالية.

حُسبت SPKI SHA-256 من مفاتيح الشهادات في السلسلة نفسها. البصمتان الموضوعتان في `LegalAssistantPinPolicy.java` هما:

- `Let's Encrypt YE1`: `sha256/brzvtCELCIZUo4sD/qPX0ccRtPsd3DY6RfmxpOU9oB4=`
- `ISRG Root YE` (الشهادة المتقاطعة التي ظهرت في السلسلة): `sha256/sCkq5UWXjg+7mKu9lMhhYF5bGLsy7VI/UNW3tccdR7w=`

لم تُستخدم بصمة الشهادة الطرفية لأنها قصيرة العمر. يجب إعادة فحص السلسلة قبل النشر أو توزيع إصدار جديد؛ Cloudflare أو الجهة المصدرة قد تغيّر السلسلة. عند عدم تطابق pin، يرفض OkHttp الاتصال قبل إرسال headers أو السؤال، ما يعني توقف المساعد حتى تحديث pins وإصدار التطبيق. لا توسّع allowlist إلى `*.workers.dev` ولا تحذف التحقق لتعويض فشل الاتصال.

## حدود الحماية

Certificate pinning يقلل قبول شهادات وسيطة غير متوقعة على جهاز Android غير معدل، لكنه لا يمنع مطورًا من تعديل التطبيق أو مستخدمًا يسيطر على جهاز مروّت من تعطيل الفحص. لا يثبت هذا القياس نشر Worker، ولا صلاحية المسار `/ask`، ولا التحقق الفعلي من Firebase App Check أو Auth، ولا نجاح Gemini.
