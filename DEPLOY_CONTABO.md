# دليل رفع وتشغيل تطبيق "رفيق المذاكرة" على سيرفر Contabo

> ## ⚠️ قرار النشر المحسوم (B7 — ديسمبر 2026)
> **المسار الحي فعليًا هو PM2** على `/var/www/study-app` (بورت 3020، دومين study.claimer.cc):
> النشر يتم ببناء منفصل + نسخة احتياطية للقاعدة والتطبيق + تحديث `.deployed-commit` + `pm2 restart` + فحص `/api/health`.
> **Docker الموضّح في بقية هذا الدليل مسار بديل غير مستخدم في الإنتاج** — لا تنشر به على نفس السيرفر.
> لو استُخدم Docker يومًا ما، انتبه: صورة الإنتاج **لا تحتوي ffmpeg** (معالجة/ضغط الصوت في media-storage تتدهور بصمت بدونه)
> وملفات `scripts/` (ومنها النسخ الاحتياطي) **غير منسوخة للصورة**، فيجب معالجة الاثنين أولًا.
> وتصحيح لوثيقة قديمة: **لا يوجد رقم سري افتراضي مزروع في الكود** — أي ذكر لـ«افتراضي 1234» في النسخ القديمة من هذا الدليل غير صحيح.

## 1. المتطلبات على سيرفر Contabo (Ubuntu 22.04 / 24.04) — مسار Docker البديل فقط
اتصل بالسيرفر عبر SSH وثبّت Docker و Docker Compose:

```bash
sudo apt update && sudo apt install -y ca-certificates curl
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER
```
(أغلق جلسة SSH وافتحها مجدداً لتفعيل صلاحيات Docker).

## 2. رفع ملفات المشروع إلى السيرفر
يمكنك رفع مجلد المشروع إلى `/opt/rafeeq` عبر Git أو `scp` (تأكد من عدم رفع ملفات PDF الكبيرة غير اللازمة).

```bash
mkdir -p /opt/rafeeq
cd /opt/rafeeq
```

## 3. إعداد ملف البيئة `.env`
انسخ ملف الإعدادات النموذجي وعدّل القيم:

```bash
cp .env.example .env
nano .env
```
أهم القيم:
- `GEMINI_API_KEY`: مفتاح Gemini API الخاص بك (من Google AI Studio).
- `SESSION_SECRET`: أي نص عشوائي طويل.
- `COOKIE_SECURE`: اتركها `false` إذا كنت ستفتح التطبيق عبر `http://IP:3000`، واجعلها `true` إذا ربطت دومين بشهادة SSL.

## 4. تشغيل التطبيق عبر Docker Compose
```bash
mkdir -p data
docker compose up -d --build
```
تحقق من أن الحاوية تعمل:
```bash
docker compose ps
curl http://127.0.0.1:3000/api/health
```

افتح المتصفح على:
- `http://YOUR_CONTABO_IP:3000`
- للدخول للوحة ولي الأمر: افتح "ولي الأمر" بالرقم السري الذي ضبطه المالك من شاشة الإعداد (لا يوجد افتراضي مزروع في الكود).

## 5. ربط دومين مع HTTPS تلقائي (اختياري)
1. وجّه سجل `A` للدومين نحو IP سيرفر Contabo.
2. أنشئ ملف `Caddyfile`:
   ```
   study.yourdomain.com {
     reverse_proxy rafeeq:3000
   }
   ```
3. أزل التعليق عن خدمة `caddy` في `docker-compose.yml`، واجعل `COOKIE_SECURE=true` في `.env`، ثم نفّذ:
   ```bash
   docker compose up -d
   ```

## 6. تفعيل تسجيل الدخول بحساب Google (Google OAuth)
1. افتح Google Cloud Console ← `APIs & Services` ← `Credentials` ← `Create Credentials` ← `OAuth client ID` (نوع `Web application`).
2. أضف رابط التحويل (`Authorized redirect URIs`):
   - للإنتاج: `https://study.yourdomain.com/api/auth/google/callback`
   - للتجربة المحلية: `http://localhost:3000/api/auth/google/callback`
3. أضف في ملف `.env`:
   - `GOOGLE_CLIENT_ID=...`
   - `GOOGLE_CLIENT_SECRET=...`
   - `NEXT_PUBLIC_APP_URL=https://study.yourdomain.com`
   - `OWNER_EMAIL=your-google-email@gmail.com` (إيميلك الشخصي ليتم ربطه تلقائياً بحساب المالك وصلاحيات الأدمن)

## 7. النسخ الاحتياطي لقاعدة البيانات
كل بيانات الطفل والمجلدات والكلمات محفوظة في مجلد `./data/rafeeq.db`. لأخذ نسخة احتياطية:
```bash
cp /opt/rafeeq/data/rafeeq.db /opt/rafeeq/rafeeq-backup-$(date +%F).db
```
أو عبر زر **"تنزيل نسخة احتياطية (JSON)"** داخل لوحة ولي الأمر.
