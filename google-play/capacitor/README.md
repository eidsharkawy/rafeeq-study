# رفيق المذاكرة — Capacitor Android

غلاف Android أصلي (Capacitor WebView) يفتح https://study.claimer.cc، بديلاً عن غلاف Bubblewrap/TWA السابق لأن Testers Community أوقفت قبول تطبيقات TWA.

- الحزمة: `cc.claimer.study`، الإصدار 1.0.2 (versionCode 3)، targetSdk 36
- التوقيع: نفس مفتاح الرفع السابق. ضع `android/keystore.properties` محلياً (غير مرفوع على Git) فيه storeFile/storePassword/keyAlias/keyPassword.
- البناء: `npm install` ثم `npx cap sync android` ثم من `android/`: `./gradlew bundleRelease`
- زر الرجوع يتنقل داخل WebView ثم يخرج من الجذر، وصفحة `www/offline.html` تظهر عند انقطاع النت.
