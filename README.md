# رفيق المذاكرة

تطبيق مذاكرة للأطفال (من KG حتى الجامعة): كويزات اختيار من متعدد، مفردات
إنجليزية، معمل علوم تفاعلي، واجبات، مراجعة يومية، امتحانات تجريبية، وتقارير
لولي الأمر — مع صوت عربي مصري (ElevenLabs مع بديل Gemini TTS).

## التقنيات

- Next.js 15 + React 19 + TypeScript + Tailwind CSS 4
- SQLite عبر `node:sqlite` (البيانات في `data/rafeeq.db`)
- Gemini (توليد الأسئلة والملخصات) و ElevenLabs (الصوت)
- Docker للنشر على سيرفر Contabo

## التشغيل

```bash
cp .env.example .env   # وعدّل القيم (GEMINI_API_KEY و SESSION_SECRET على الأقل)
npm install
npm run dev            # http://localhost:3000
npm run build
npm start
```

## الأوامر

| الأمر | الوظيفة |
| --- | --- |
| `npm run dev` | تشغيل التطوير (Turbopack) |
| `npm run build` | بناء نسخة الإنتاج |
| `npm start` | تشغيل نسخة الإنتاج |
| `npm run lint` | فحص ESLint |
| `npm test` | تشغيل الاختبارات (Vitest) |

## الاختبارات

الاختبارات في `src/lib/__tests__/` وتغطي المنطق الخالص ومنطق النقاط:

- `quiz-builder` — بناء الكويز الذكي (توليد الأسئلة من الكلمات والبطاقات، تدوير الأنواع، إزالة التكرار)
- `quiz-choice-helper` — تحويل الأسئلة لاختيار من متعدد وتوليد البدائل
- `learn-shared` — تطبيع الإجابات العربية/الإنجليزية والتحقق منها
- `learning` — أدوات المساعدة + جدولة الإعادة SM-2
- `gamification` — نقاط XP والسقوف اليومية والشارات والهدف اليومي

اختبارات قواعد البيانات تستخدم ملف SQLite مؤقت (`DATABASE_PATH` في مجلد
مؤقت) ولا تمس بيانات التطبيق.

## النشر

التفاصيل الكاملة في [DEPLOY_CONTABO.md](./DEPLOY_CONTABO.md). باختصار:

```bash
mkdir -p data
docker compose up -d --build
```

كل البيانات في `./data/rafeeq.db` — خذ نسخة احتياطية منه بانتظام، أو من زر
"تنزيل نسخة احتياطية (JSON)" داخل لوحة ولي الأمر.

## بنية المشروع

- `src/app/` — الصفحات والـ API routes
- `src/lib/` — منطق التطبيق (الكويزات، النقاط، المراجعة، الصوت)
- `src/components/` — مكونات الواجهة
- `data-seed/` — بيانات أولية
- `scripts/` — سكربتات مساعدة
