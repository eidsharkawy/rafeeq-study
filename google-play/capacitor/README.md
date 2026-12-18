# رفيق المذاكرة — Capacitor Android

غلاف Android أصلي (Capacitor WebView) يفتح https://study.claimer.cc، بديلاً عن غلاف Bubblewrap/TWA السابق لأن Testers Community أوقفت قبول تطبيقات TWA.

- الحزمة: `cc.claimer.study`، الإصدار الحالي المنشور **1.0.3 (versionCode 4)**، targetSdk 36
- حالة النشر (آخر تحديث 2026-12-18): 1.0.3 منشورة وActive على مسارَي الاختبار المغلق **Alpha** (مجموعة Testers Community) و**Family** (قائمة العائلة) منذ 2026-12-14. الإنتاج غير مفعّل، ولا يُقدَّم طلب الوصول للإنتاج إلا بموافقة صريحة من أبو حازم بعد اكتمال 14 يوم اختبار مغلق بـ12 مختبِرًا مشتركًا على الأقل باستمرار.
- خطة تحديثات الاختبار المغلق محفوظة خارج الريبو: `~/workspace/rafeeq-study/google-play/closed-test-update-plan.md` (تحديث ثانٍ حول اليوم 7–9 من ملاحظات المختبِرين، وثالث اختياري حول اليوم 11–12، بنفس التوقيع والحزمة وبملاحظات إصدار عربية).
- التوقيع: نفس مفتاح الرفع السابق. ضع `android/keystore.properties` محلياً (غير مرفوع على Git) فيه storeFile/storePassword/keyAlias/keyPassword.
- البناء: `npm install` ثم `npx cap sync android` ثم من `android/`: `./gradlew bundleRelease`
- زر الرجوع يتنقل داخل WebView ثم يخرج من الجذر، وصفحة `www/offline.html` تظهر عند انقطاع النت.
- عند كل رفع جديد: حدّث versionCode/versionName هنا وفي `android/app/build.gradle` و`package.json` في نفس الكوميت.
