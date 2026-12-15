# Patente B بالعربي — v94

تطبيق Capacitor لتعلّم منهج رخصة القيادة الإيطالية B بالإيطالية مع شرح وترجمة عربية. إصدار البناء الحالي هو `versionCode 94` و`versionName 2.9.4`، ومعرّف التطبيق `it.patenteb.sideload.v29`. يحتوي المنهج على 50 درسًا، وتُحمّل الدروس والأسئلة من ملفات المحتوى المحلية داخل التطبيق.




تسجيل الدخول الاختياري ومزامنة التقدم ميزتان منفصلتان تستعملان Firebase Authentication وCloud Firestore. يبقى كود الحساب والحذف وقواعد Firestore كما هو؛ لم تُنشر وظائف أو قواعد في هذا العمل.

## الصوت والترجمة


## البناء والاختبارات

المتطلبات: Node.js 22، Java 21، Android SDK مناسب لمشروع Android.

```bash
npm ci
npm test
cd android
./gradlew clean bundleRelease
./gradlew assembleRelease
```

ينتج `bundleRelease` ملف AAB، وينتج `assembleRelease` ملف APK موقّع للاختبار. يتطلب توقيع الإصدار إعداد متغيرات `PATENTE_RELEASE_KEYSTORE` و`PATENTE_RELEASE_KEY_ALIAS` و`PATENTE_RELEASE_STORE_PASSWORD` و`PATENTE_RELEASE_KEY_PASSWORD` في بيئة البناء. لا تضع المفتاح أو كلمة مروره في المستودع أو سجل الأوامر. يجب التحقق من توقيع AAB بـ`jarsigner` ومن توقيع APK بـ`apksigner`، ومقارنة شهادة الرفع مع Play Console قبل الرفع.

راجع [دليل النشر اليدوي](docs/DEPLOYMENT_GUIDE.md)، [مسودة Data Safety](docs/data-safety.md)، و[سياسة الخصوصية](docs/privacy-policy.md). نجاح الاختبارات والبناء محليًا لا يعني أن Cloud Functions نُشرت أو أن بيانات Play Console قُدّمت أو أن الحزمة قُبلت.
