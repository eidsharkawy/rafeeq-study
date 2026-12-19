# رفيق — جرد التكافؤ بين الويب وFlutter (PARITY)

> جرد موثّق من كود الويب نفسه (`src/app` + `src/components` + `src/lib`) ومن ملفات
> `flutter_app/lib`، عند كوميت الويب `547597b` (main).
> الهدف: ولا ميزة صغيرة تتنسى أثناء النقل لـFlutter — «أهم شئ لا تنسى أي شئ حتى لو كان صغير».
>
> **حالات النقل:**
> - **اتنقل** = موجود فعلًا في `flutter_app/lib` (تم التحقق من الملفات).
> - **في الدفعة الحالية** = يخص شاشات الدفعة الجارية: تقدمي، حسابي/سجلي/إعدادات الطالب،
>   تحدي اليوم، خطة المذاكرة، مؤقت التركيز، لوحة الشرف وتحدي العيلة.
> - **لسه** = دفعات جاية.
>
> صفحة «اكتشف» في الويب فيها **62 ميزة** مسجلة في `src/lib/feature-catalog.ts`
> (13 مهام النهارده + 19 أدوات مذاكرة + 11 لعب وتحديات + 9 تقدمي وجوايزي + 10 لولي الأمر)،
> وكل واحدة من الـ62 موجودة كبند في الجداول اللي تحت في قسمها الطبيعي،
> وجنبها بنود إضافية لقيناها في الكود ومش موجودة في كتالوج اكتشف أصلًا.

## ١) الدخول والحسابات والهيكل العام

| البند | مكانه في الويب | الحالة | ملحوظة |
|---|---|---|---|
| دخول الطالب (اسم مستخدم + كلمة مرور) | `src/app/login/page.tsx` + `src/components/StudentLoginGate.tsx` | اتنقل | `flutter_app/lib/screens/login.dart` — دخول طالب فقط |
| هيكل التنقل (رئيسية/مكتبة/مراجعة اليوم/بنك الأخطاء/حسابي) | `src/components/AppShell.tsx` (bottom nav + sidenav) | اتنقل | `HomeShell` في `screens/home.dart` — bottom nav وNavigationRail |
| الرئيسية: شجرة المواد والصفوف | `src/app/page.tsx` | اتنقل | تبويب المواد في `screens/home.dart` + بطاقات المواد |
| بطاقة هدف اليوم (نسبة الهدف/المتبقي/XP/المستوى/سلسلة الأيام) | `src/components/GamificationPanel.tsx` + `src/components/MyStudyHome.tsx` | اتنقل | `_goalHero` في `screens/home.dart` من API gamification |
| شاشة الدرس/المجلد (دروس فرعية + ابدأ الأسئلة) | `src/app/folder/[id]/page.tsx` | اتنقل | `FolderScreen` — جزئي: الأسئلة والدروس الفرعية بس، باقي تبويبات الدرس تحت |
| شاشة السؤال (تصحيح خادمي + شرح بعد الإجابة + اسمع السؤال بصوت Phonon) | `src/app/play/[folderId]/[mode]/page.tsx` + `src/components/learn/*` | اتنقل | `screens/quiz.dart` + `screens/session_parts.dart` (just_audio) |
| الوضع الليلي (تصميم داكن بيتبع نظام الجهاز) | `src/app/styles/dark-mode.css` + زرار الوضع الليلي في `AppShell` | اتنقل | `theme.dart` فيه ثيم فاتح وداكن مصمم، و`ThemeMode.system` في `main.dart` |
| حسابي (أفاتار/الاسم/الصف + نقاطي/مستواي/أيام متتالية + تسجيل الخروج) | تبويب «حسابي» / صفحة الطالب | اتنقل | موجود منه نسخة أساسية في `ProfileTab` (`screens/home.dart`) والدفعة الحالية بتوسّعه |
| دخول ولي الأمر بـGoogle | `src/app/api/auth/google/*` + `StudentLoginGate` | اتنقل (تحقق جزئي) | دفعة ولي الأمر ١ (2026-12-19): زرار في `ParentGateScreen` بيفتح `/api/auth/google/start` اللايف (googleAuthConfigured=true حيًا) — رجوع OAuth بيتم على السيرفر زي الويب؛ التحقق بحساب فعلي لسه (محتاج حساب المالك) |
| دخول ولي الأمر بـPIN (٥ محاولات غلط = قفل ١٥ دقيقة) | `src/components/parent/PinGate.tsx` | اتنقل (تحقق جزئي) | دفعة ولي الأمر ١: `ParentGateScreen` (login + setup أول مرة) على `POST /api/auth/parent` — اتحقق حيًا من شكل الرد ورفض PIN غلط برسالة السيرفر العربية؛ الدخول الناجح بحساب فعلي لسه (PIN المالك مش متاح للفحص الآلي) |
| اختيار/تبديل الطفل (children select + تبديل الطفل من الشل) | `src/app/api/children/select/route.ts` + `AppShell` | اتنقل (تحقق جزئي) | دفعة ولي الأمر ١: شريط أطفال في اللوحة + `POST /api/children/select` وكل تبويب بيتحمّل ببيانات الطفل النشط |
| دخول ولي الأمر المخفي (ضغطة طويلة على اللوجو في شاشة دخول الطالب) | `StudentLoginGate.tsx` (pressTimer → /parent) | اتنقل (تحقق جزئي) | دفعة ولي الأمر ١: ضغطة طويلة على لوجو شاشة دخول الطالب بتفتح بوابة ولي الأمر + زرار ظاهر «دخول ولي الأمر» كمان |
| رابط دخول المعلم من شاشة الدخول (يظهر لما علم المعلمين والفصول يشتغل) | `StudentLoginGate.tsx` + `src/app/teacher/page.tsx` | لسه | مربوط بعلم teacherClasses |
| حذف الحساب (صفحة + API) | `src/app/delete-account/page.tsx` + `src/app/api/auth/delete-account/route.ts` | لسه | مطلوب لسياسات المتاجر كمان |
| صفحات قانونية: الخصوصية والشروط | `src/app/privacy/page.tsx` + `src/app/terms/page.tsx` + `LegalFooter` | لسه | |

## ٢) صفحة الدرس ومحتوى الدرس

| البند | مكانه في الويب | الحالة | ملحوظة |
|---|---|---|---|
| ملخص الدرس النصي | `src/components/LessonSummaryPanel.tsx` + `src/app/api/folders/[id]/summary/route.ts` | لسه | مش موجود في `FolderScreen` الحالية |
| ملخص الدرس الصوتي (Phonon) + XP الاستماع | `src/components/LessonSummaryPanel.tsx` + `summary/audio` + `summary/audio/listen` | لسه | XP استماع متدرج لحد ٨٥٪ مع heartbeat ضد الغش |
| زرار الصوت العائم المصغّر لتشغيل/إيقاف الملخص (40px) | `src/components/SummaryAudioPlayer.tsx` (summary-audio-floating) | لسه | زرار عائم صغير — من الحاجات الصغيرة المطلوب عدم نسيانها |
| بطاقات الدرس (flashcards) | `src/app/api/cards/*` + وضع البطاقات في صفحة اللعب | لسه | |
| مصادر الدرس الإضافية (other sources) | `src/components/FolderSources.tsx` + `folders/[id]/other-sources` | لسه | |
| فيديوهات يوتيوب الدرس | `src/components/FolderYoutube.tsx` + `src/app/api/youtube/*` | لسه | |
| محاضرات الدرس داخل صفحة المجلد | `src/components/FolderLectures.tsx` | لسه | غير صفحة المحاضرات المستقلة |
| ورقة عمل قابلة للطباعة/PDF للدرس | `src/app/worksheet/[folderId]/page.tsx` | لسه | |
| مثال محلول إضافي للملخص (summary example) | `src/app/api/folders/[id]/summary/example/route.ts` | لسه | |
| توليد ملخصات جماعي (bulk) | `src/app/api/folders/[id]/summary/bulk/route.ts` + `SubjectSummaryBulkCard` | لسه | أداة ولي أمر/إدارة |
| إخفاء كتاب من صفحة الدرس | `src/components/HideBookButton.tsx` | لسه | مربوط بـ«اختيار كتبي» |

## ٣) مهام النهارده (من كتالوج اكتشف)

| البند | مكانه في الويب | الحالة | ملحوظة |
|---|---|---|---|
| مراجعة اليوم (تكرار متباعد) | `/daily-review` + `src/app/api/learn/daily/*` | اتنقل | `screens/review.dart` — جلسة + شاشة إنهاء + صوت |
| دفتر/بنك الأخطاء (تجميع حسب المادة + نقط الاسترداد المعلقة + اللي اتقن) | `/mistakes` + `src/app/api/learn/mistakes/route.ts` | اتنقل | `screens/mistakes.dart` — تدريب تصحيح بتصحيح خادمي |
| حل الواجب (تصوير + حل خطوة خطوة) | `/homework` + `/homework/[id]` + `HomeworkAnnotator` | اتنقل (تحقق جزئي) | دفعة ٢: `screens/homework.dart` — رفع صورة (كاميرا/معرض لحد ٤) واتحقق لايف 201، استخراج، وضع موجّه (محادثة guide + كشف حل + إنهاء 75%) ووضع منفرد (تلميح + حفظ إجابات + تصحيح check بدرجة 100) اتحققوا E2E بحساب فحص مؤقت؛ المُعلّق Annotator (قلم/هايلايتر/نص/ممحاة، إحداثيات مطبّعة + حفظ تلقائي) اتحقق على مستوى الـAPI (حفظ وقراءة راجعة) مش باختبار رسم على جهاز؛ اختيار كتاب الواجب بأرقام صفحات مكتوبة يدويًا مش منتقي بصري زي الويب |
| تصدير/طباعة الواجب | `src/app/api/homework/[id]/export/route.ts` | اتنقل (تحقق جزئي) | دفعة ٢: أزرار تصدير PDF/PNG بتفتح روابط الـexport اللايف نفسها؛ اتحقق إن الـendpoint بيرجع PNG فعلي (200 image/png) من حساب الفحص؛ مفيش طباعة native من جوه Flutter |
| اختبارات من ولي الأمر (قائمة الطالب) | `/quizzes` + `/quizzes/[id]` | اتنقل | دفعة ٢: `screens/parent_quizzes_student.dart` — اتحقق E2E كامل بحساب فحص: قائمة + بدء + فحص فوري + حفظ + تسليم (2/2، 100%، XP) + مراجعة + إعادة محاولة؛ وده نفسه مسار أسئلة صورة الواجب المعتمدة من ولي الأمر (بتتحول لاختبار ولي أمر عادي) |
| طباعة اختبار ولي الأمر | `src/app/quizzes/print/[id]/page.tsx` | اتنقل (تحقق جزئي) | دفعة ٢: شاشة بيانات الطباعة موجودة، والطباعة الفعلية بتفتح صفحة الويب اللايف؛ الـendpoint خاص بجلسة ولي الأمر (`/api/parent-quizzes/[id]/print`) فماتحققش من جلسة طالب — بيظهر شرح للطالب |
| اختبار السبت (أسبوعي من دفتر الأخطاء) | `/saturday-test` | اتنقل | دفعة ٢: `screens/saturday_focus.dart` — اتحقق لايف يوم سبت فعلي: بدء + إجابة + ملخص تحسّن من الخادم |
| مراجعة مركزة على نقاط الضعف | `/focus-review` + `src/app/api/learn/focus-review/route.ts` | اتنقل | دفعة ٢: `screens/saturday_focus.dart` — كلمات/أسئلة/جدول ضرب بتصحيح خادمي لكل إجابة + إنهاء بمفتاح idempotency؛ اتحقق E2E (بنود + إجابة + finish) |
| وضع امتحان الغد | `/exam-tomorrow` + `src/app/api/learn/exam-tomorrow/route.ts` | اتنقل (تحقق جزئي) | دفعة ٢: خطوات الخطة من الخادم (اتحقق: ٦ خطوات) مع تعليم «خلصت» محلي؛ روابط «ابدأ» العميقة لكل خطوة زي الويب مش مربوطة بشاشات Flutter لسه |
| جدولي (مواعيد دروس واختبارات + محرر الجدول) | `/schedule` + `src/components/ScheduleEditor.tsx` | لسه | فيه كارت «جدول النهارده» في الرئيسية |
| مراجعة قبل النوم | `/bedtime-review` + `BedtimeReviewCard` | لسه | |
| بطاقات قبل النوم بصوت رفيق | `/bedtime-flashcards` | لسه | |
| قصة قبل النوم (من كلمات الطالب) | `/bedtime-story` | لسه | |
| مراجعة النهائيات | `/finals-revision` + `FinalsRevisionCard` | لسه | خطة بمواعيد الامتحانات الفعلية |
| خطة إجازة نص السنة | `/midyear-break` + `MidyearBreakCard` | لسه | ليها كارت لولي الأمر كمان |
| خطة المذاكرة (صفحة الطالب) | `/exam-plan` + `src/components/StudyPlanCard.tsx` + `src/app/api/study-plan/*` | اتنقل | غير تبويب «جدول المذاكرة» عند ولي الأمر |
| مؤقت التركيز | `/focus-timer` + `src/app/api/learn/focus-timer/route.ts` | اتنقل | ليه كارت مختصر في الرئيسية (`EightIdeasCards`) |
| كلمات اليوم | `src/components/WordsOfTheDayCard.tsx` + `src/app/api/learn/words-of-the-day/*` | لسه | مش في كتالوج اكتشف — لقيناها في كروت الرئيسية |
| هدايا ولي الأمر للطالب (parent rewards) | `src/app/api/learn/parent-rewards/route.ts` + `ParentRewardCard` | لسه | ولي الأمر يحدد هدية على هدف، وتظهر للطالب في الرئيسية |

## ٤) أدوات المذاكرة (من كتالوج اكتشف)

| البند | مكانه في الويب | الحالة | ملحوظة |
|---|---|---|---|
| المكتبة (كتب بأغلفة + عدد الصفحات + فتح الدروس) | `/library` | اتنقل | `screens/library.dart` |
| اختيار كتبي (إظهار/إخفاء كتب كل مادة) | `/my-books` + `src/lib/book-selection.ts` | اتنقل | شاشة `screens/my_books.dart` — الحفظ فوري وبيأثر على المواد والمكتبة والبحث ومهام اليوم |
| المحاضرات (قائمة + مشغل + علامات مرجعية + تقدم + تفريغ صوتي) | `/lectures` + `/lectures/[id]` + `src/app/api/lectures/*` | لسه | |
| الكلمات الصعبة | `/weak-words` | لسه | بتشتغل أوفلاين في الويب |
| جدول الضرب (تعلم/تدريب/تحدي بوقت) | `/times-tables` + `/times-tables/[mode]` + `src/components/times/*` | لسه | التحدي بوقت ودرجاته محسوبة صح حتى لو الوقت خلص |
| تقرير جدول الضرب لولي الأمر + إعادة تعيين حسب النطاق | `src/components/parent/TimesTablesReport.tsx` + `src/app/api/times-tables/report/route.ts` | لسه | |
| مسألة اليوم من الحياة | `/daily-math` | لسه | |
| رياضيات خطوة خطوة | `/math-steps` + `src/app/api/learn/math-steps/route.ts` | لسه | مسألة نص أو صورة |
| الإملاء | `/dictation` + `DictationCard` + `src/lib/dictation.ts` | لسه | عربي وإنجليزي |
| قراءة جهرية بالعربي (تقييم القراءة) | `/arabic-reading` | لسه | |
| تقييم النطق (إنجليزي) | `/pronunciation` + `src/app/api/pronunciation/score/route.ts` | لسه | النطق الإنجليزي هو الاستثناء الوحيد من صوت Phonon |
| مساعد رفيق الذكي (شات شرح) | `/assistant` + `src/app/api/learn/assistant/route.ts` | لسه | |
| مدرس خصوصي مصغر (خطة يومية ذكية) | `/mini-tutor` | لسه | |
| رفيق يذاكر معاك بصوتك (مذاكرة صوتية) | `/voice-buddy` | لسه | |
| بنك أسئلة ذكي (متولد من أخطاء الطالب) | `/smart-bank` | لسه | |
| معمل التجارب الافتراضي (سحب وإفلات) | `/virtual-lab` + `/lab/[id]` + `src/components/ScienceLab*` | لسه | |
| قصص الكلمات | `/word-stories` + `WordStoryCard` | لسه | |
| مكتبة القصص (عربي/إنجليزي + أسئلة فهم) | `/stories` | لسه | |
| شرح الخطأ (explain my mistake) | `src/app/api/learn/explain-mistake/route.ts` + `MistakeExplanation` | لسه | بيظهر جوه تدريب الأخطاء في الويب؛ شاشة السؤال في Flutter فيها شرح الإجابة بس |
| زر «اسمع السؤال» بصوت Phonon | `src/components/learn/ReadAloudButton.tsx` | اتنقل | موجود في شاشة السؤال ومراجعة اليوم وبنك الأخطاء في Flutter |

## ٥) اللعب والتحديات

| البند | مكانه في الويب | الحالة | ملحوظة |
|---|---|---|---|
| تحدي اليوم (تحديات يومية + نقط أسبوعية وتراكمية) | `/challenges` + `/challenges/[id]` + `src/app/api/learn/challenges/*` | اتنقل | فيه استئناف واضح للتحدي المتوقف وعدّاد وقت نشط بس، والجمعة إجازة |
| صالة الألعاب والشخصيات (اختيار شخصية المعركة) | `/games` + `src/lib/game-characters.ts` | لسه | الألعاب: صياد الكلمات، الذاكرة، سباق البطل، اسمع واختار، توصيل الكلمات، رتّب الحروف، تحدي الكلمات في دقيقة |
| ألعاب المواد التفاعلية (13 لعبة) | `src/components/games/*` (ConceptCards, Dictation, Flashcards, ListenPick, MatchPairs, MemoryFlip, Pronunciation, SentenceHero, SpellBuilder, SubjectQuiz, VocabMcq, WordCatch + شاشة إتمام) | لسه | بتتلعب من صفحة اللعب `/play/[folderId]/[mode]` |
| معركة رفيق (Battle Arena بشخصيات وثيمات معركة) | `src/components/learn/BattleArena.tsx` + `BattleCharacters` | لسه | جزء من جلسات التدريب في الويب |
| أسئلة تحدي للأذكياء | `/challenge-plus` + `src/app/api/learn/challenge-plus/route.ts` | لسه | |
| تحدي أخ مباشر (غرفة + كود) | `/duel` + `src/app/api/learn/duel/route.ts` | لسه | |
| تحدي العيلة المباشر | `/family-live` | لسه | لعب جماعي مباشر — غير «تحدي العيلة» الشهري اللي تحت |
| مغامرة رفيق | `/adventure` | لسه | |
| بطولة الشهر (مهام + شارة موسمية) | `/season` + `src/app/api/learn/season/route.ts` | لسه | |
| تحدي الكلمات في دقيقة (Word Sprint) | `/word-sprint` | لسه | إنجليزي بس للأكبر، KG مستثنى |
| خريطة كنز المراجعة | `/treasure-map` | لسه | |
| امتحان تجريبي بوقت | `/exam` + `/exam/[id]` | اتنقل | دفعة ٢: `screens/exams.dart` — إعداد (مادة/وحدات/عدد/ثواني) + مؤقّت وتسليم تلقائي + فحص وحفظ لكل سؤال + تقرير (نسبة/تقدير/وحدات ضعيفة/XP)؛ اتحقق E2E: إنشاء 201 + تسليم done + إعادة إرسال بنفس `exam-submit-<id>` بترجع نفس النتيجة بدون XP مكرر. الإرسال أوفلاين: طابور محلي بنفس مفاتيح الـidempotency وإعادة يدوية من شاشة الإعداد — التزامن التلقائي عند رجوع النت في دفعة ٦ |
| امتحان محاكي كامل (ورقة + تصحيح + شهادة) | `/exam-simulator` | اتنقل (تحقق جزئي) | دفعة ٢: نفس محرك الامتحان التجريبي المتحقق E2E — ورقة كاملة على شاشة واحدة بمؤقّت واحد + تصحيح + شهادة نتيجة؛ طباعة الشهادة/الورقة بتفتح صفحة الويب اللايف، وجلسة محاكاة كاملة منفصلة ما اتعملتلهاش E2E لوحدها |
| ورقة إجابة الامتحان التجريبي للطباعة | `src/components/MockExamAnswerSheet.tsx` + `exam/[id]/answer-sheet` | اتنقل | دفعة ٢: شاشة ورقة الإجابة من `/api/learn/exam/<id>/answer-sheet` (اتحقق لايف: ١٠ صفوف بنفس الدرجة) مع إظهار/إخفاء الشرح؛ زر الطباعة بيفتح صفحة الامتحان اللايف |
| اللعبة 3D (Godot) وربطها من الواجهة | رابط «اللعبة 3D» في الـsidenav (`AppShell`) → `/game3d/` + مشروع `game3d/` + `src/app/api/game3d/*` | لسه | حسب الخطة المعتمدة: اللعبة هتفضل Godot ويب وتتفتح من جوه التطبيق |
| اللعبة 3D — النسخة الذهبية | `/game3d-golden/` + `src/app/api/game3d/golden/*` | لسه | نسخة موازية موجودة لايف وممنوع تتلخبط مع الأصلية |

## ٦) تقدمي وجوايزي

| البند | مكانه في الويب | الحالة | ملحوظة |
|---|---|---|---|
| خريطة المستويات (تقدمي) | `/levels` + `LevelsMapCard` + `src/lib/levels-map.ts` | اتنقل | |
| سجلي (امتحانات/تحديات/تدريب/واجب/درجات + ملخص يوم/أسبوع + فلاتر) | `/my-history` + `src/app/api/student-history/route.ts` | اتنقل | |
| إعدادات الطالب: البيانات (النوع/تاريخ الميلاد) | `src/components/StudentProfileSettings.tsx` في `/levels#student-settings` | اتنقل | بتتعبّى مرة واحدة، وولي الأمر يقدر يعبّيها من لوحته |
| إعدادات الطالب: محرر «شخصيتي في الساحة» (بشرة/شعر/عيون/نضارة/لبس) | `src/components/StudentAppearanceEditor.tsx` + `StudentAppearanceAvatar` | اتنقل | بيأثر على شخصية الطالب في ساحة اللعبة 3D |
| ثيمات الطالب (ريترو/كرتوني/أنمي) + الوضع الليلي | `src/components/StudentThemePicker.tsx` + `src/lib/student-themes.ts` | اتنقل | صفحات ولي الأمر والعامة بتفضل ريترو في الويب |
| رابطا «اختيار كتبي» و«سجلي» من الإعدادات | `/levels#student-settings` (my-books-link-settings / my-history-link-settings) | اتنقل | روابط صغيرة جوه قسم الإعدادات |
| لوحة شرف العيلة (ترتيب بنتيجة الأسبوع من ١٠٠) | `/honor` + `src/app/api/learn/honor/route.ts` | اتنقل | مصدر الترتيب موحّد مع مصدر المنافسات |
| تحدي العيلة (هدف شهري جماعي + تقدم العيلة) | `src/components/FamilyChallengeCard.tsx` + `src/app/api/family-challenge/route.ts` | اتنقل | غير تحدي العيلة المباشر (لعب) وغير مسابقة الإخوات |
| مسابقة الإخوات (متوسط أسبوعي على الأيام اللي عدّت + نقط النهارده) | `src/components/SiblingCompetitionCard.tsx` + `src/app/api/learn/sibling-competition/route.ts` | لسه | ليها نسخة عند ولي الأمر كمان |
| لوحة الشرف الصوتية (إعلان Phonon ببطل الأسبوع) | `/honor-voice` + `src/app/api/learn/honor-voice/route.ts` | اتنقل | زر تشغيل جوه شاشة لوحة الشرف في Flutter مع حالة pending (مفيش صوت روبوت) |
| متجر رفيق (ملابس/قبعة/نضارة/ثيم — شراء وتجهيز بالنجوم + معاينة على رفيق قبل الشراء) | `/store` + `src/app/api/learn/store/route.ts` + `RafiqAvatar` | لسه | اللبس الأصلي مجاني ودائم |
| شهاداتي (عرض وطباعة) | `/certificates` + `/certificates/[id]` | لسه | |
| الشهادات التلقائية (بتتولد لوحدها + صفحة شهادة عامة برابط) | `src/components/AutoCertificatesCard.tsx` + `/auto-certificates/[id]` + `src/lib/auto-certificates.ts` | لسه | |
| خريطة رحلة التعلم | `/journey` + `src/app/api/learn/journey/route.ts` | لسه | |
| تقريري (تقرير تقدم الطالب لنفسه) | `/report` | لسه | |
| الشارات/الأوسمة والإنجازات (قائمة أوسمة + احتفال عند كسب شارة) | `GamificationPanel` (BadgesList) + `src/components/NewBadge.tsx` + `RewardsCelebration` | لسه | شارة «جديد» على الميزات الجديدة جزء من نفس المنظومة |
| فصلي (انضمام بكود ٦ أرقام + كويزات الفصل + لوحة شرف الفصل) | `/my-class` + `src/app/api/my-class/route.ts` | لسه | ورا علم teacherClasses (مقفول حاليًا) |

## ٧) عالم KG (الصغيرين)

| البند | مكانه في الويب | الحالة | ملحوظة |
|---|---|---|---|
| كارت KG في الرئيسية + وضع الصغيرين (kids mode) | `src/components/KgHomeCard.tsx` + `src/lib/kids-mode.ts` + زرار «وضع الصغيرين» في الشل | لسه | |
| صفحة KG: ١٠ مسارات (كتاب عربي/رياضيات/إنجليزي، حروف عربي/إنجليزي، أرقام، كلمات عربي/إنجليزي، ألوان، أشكال) + اختيار KG1/KG2 + نجوم الوحدات | `/kg` + `src/lib/kg.ts` | لسه | |
| زرار «جمع وطرح بالصور» الكبير أول حاجة في KG | `/kg` (kg door) | لسه | اتحط مخصوص عشان مصعب يلاقيه فورًا |
| أنشطة وحدة KG (عدّ/رياضيات بالصور/أسئلة صور/اسمع ودوس/توصيل/ذاكرة/تتبع/بناء كلمة) | `src/components/kg/Kg*Activity.tsx` + `KgUnitRunner` | لسه | |
| سبورة الكتابة (تعلم الكتابة بخط اليد + تتبع الحروف) | `/kg/write` + `KgHandwritingStudio` + `KgTraceActivity` | لسه | ليها مدخل «سبورة الكتابة» في تنقل KG |
| ألعاب أركيد KG (مطاردة الشرير وغيرها) | `src/components/kg/KgArcadeGames.tsx` | لسه | |
| صوت KG (نطق فصحى مبسطة + إصلاح نطق «كم») | `src/lib/kg-audio.ts` + `spoken-fusha.ts` | لسه | |

## ٨) اكتشف والبحث والعناصر العائمة والصغيرة

| البند | مكانه في الويب | الحالة | ملحوظة |
|---|---|---|---|
| صفحة اكتشف (شبكة أيقونات ٦٢ ميزة في ٥ مجموعات) | `/discover` + `src/lib/feature-catalog.ts` | لسه | |
| بحث الميزات العربي (بيفهم ة/ى/إ وبدائلها + مرادفات) | `searchFeatures` في `feature-catalog.ts` | لسه | البحث بيوصل لكل حاجة حتى في الوضع البسيط |
| الوضع البسيط للصغيرين (ميزات أساسية بس + زرار «شوف كل الميزات») | `/discover` (density=simple) | لسه | |
| بحث عام في الرئيسية (كلمات وبطاقات كل المواد) | `src/app/page.tsx` (GlobalCardHit) | لسه | غير بحث اكتشف |
| الرفيق العائم (Floating Companion: تشجيع + اختصار للمتجر + إظهار/إخفاء) | `src/components/FloatingCompanion.tsx` في `layout.tsx` | لسه | زرار عائم — مطلوب صراحة في الجرد |
| جولة تعريفية موجهة (للطالب ولولي الأمر) | `src/components/GuidedTour.tsx` + `src/lib/guided-tour.ts` | لسه | بتتخزن لكل طفل/جمهور |
| شارة «جديد» على الميزات (NewBadge + تعليم الميزة كمقروءة عند فتحها) | `src/components/NewBadge.tsx` + `src/lib/new-features.ts` | لسه | |
| زرار كتم/تشغيل الصوت في الشل | `AppShell` (soundMuted) | لسه | |
| زرار حجم الخط في الشل | `AppShell` (aria-label «حجم الخط») | لسه | |
| زرار الوضع الليلي اليدوي في الشل | `AppShell` | لسه | Flutter بيتبع النظام بس دلوقتي |
| سحب للتحديث (Pull to Refresh) | `src/components/PullToRefresh.tsx` | لسه | |
| زر الرجوع الموحد وسلوك الرجوع | `src/components/BackButton.tsx` + `src/lib/back-nav.ts` | لسه | |
| زر الإبلاغ عن محتوى (بلاغات المحتوى بأنواعها) | `src/components/ReportButton.tsx` + `src/app/api/content-reports/*` | لسه | البلاغ بيتابع من تبويب بلاغات الأخطاء عند المالك |
| حالات فارغة/خطأ مرسومة بشخصية رفيق | `src/components/RafiqState.tsx` + `RetryCard` | لسه | Flutter فيها حالات بسيطة بس مش نفس المنظومة |

## ٩) الإشعارات والأوفلاين وPWA

| البند | مكانه في الويب | الحالة | ملحوظة |
|---|---|---|---|
| إشعارات Push (اشتراك أجهزة ولي الأمر والطفل) | `src/app/api/push/route.ts` + `src/lib/push-server.ts` + كارت Push في الرئيسية | لسه | |
| إشعارات ذكية (smart push) | `src/app/api/push/smart/route.ts` + `push/send` | لسه | |
| تذكير يومي محلي (من غير سيرفر) | `src/components/DailyReminderCard.tsx` + `src/lib/reminder.ts` | لسه | |
| تذكير ذكي في الرئيسية | `SmartReminderCard` في `TenMoreCards` | لسه | |
| PWA: manifest + أيقونات + اختصارات (مراجعة اليوم/خريطة المستويات) | `public/manifest.webmanifest` | لسه | Flutter native مش محتاج manifest، بس الاختصارات سلوك لازم يتنقل |
| Service Worker v8: كاش شل وصفحات وصوت TTS لكل مستخدم | `public/sw.js` + `PwaRegister` | لسه | الكاش بيتمسح عند تبديل المستخدم أو الخروج |
| أوفلاين: دروس وكروت وكلمات اتفتحت قبل كده + جدول الضرب + مراجعة اليوم | `public/sw.js` + `src/lib/offline-sync-core.ts` | لسه | الإجابات بتتزامن لوحدها لما النت يرجع (outbox) |
| أوفلاين: طابور إرسال الامتحانات وإنهاء المراجعة بمفاتيح idempotency | `public/sw.js` (v7) | لسه | النتائج المستنية بتفضل ٧ أيام كحد أقصى على الجهاز — دفعة ٢: اتعمل طابور محلي لإرسال الامتحان التجريبي بنفس مفاتيح الـidempotency وإعادة يدوية، ولسه التزامن التلقائي عند رجوع النت وحفظ ٧ أيام (دفعة ٦) |
| صفحة «مفيش إنترنت» التوضيحية | `/offline` | لسه | بتوضح إيه بيشتغل أوفلاين وإيه محتاج نت |
| موجه تثبيت التطبيق (Install Prompt) | `src/components/InstallPrompt.tsx` في `layout.tsx` | لسه | |
| حارس تحديث البناء (BuildUpdateGuard — بيخلي الأجهزة تلقط النسخ الجديدة) | `src/components/BuildUpdateGuard.tsx` | لسه | درس متعلم: تبويبات قديمة كانت بتفضل على الشكل القديم |

## ١٠) لوحة ولي الأمر (صفحة واحدة بتبويبات — `/parent`)

| البند | مكانه في الويب | الحالة | ملحوظة |
|---|---|---|---|
| ملخص اليوم (عمل إيه/ضعيف في إيه/محتاج إيه + لوحة ذكية) | تبويب summary: `ParentSummaryTab` + `SmartDashboard` | اتنقل (تحقق جزئي) | أول شاشة ولي الأمر — تبويب summary في `screens/parent.dart`: smart-dashboard + gamification — أرقام الأسبوع /١٠٠ منفصلة التسمية عن نقاط التحدي وXP |
| هدف اليوم القابل للتعديل لكل طفل | `DailyGoalEditor` + `src/lib/daily-goal.ts` | اتنقل (تحقق جزئي) | — `DailyGoalEditor` مكافئ في تبويب summary: نوع (XP/أسئلة) + قيمة + حفظ `POST /api/gamification {action:goal}` |
| رؤى الأداء (insights + perf insights) | `ParentInsightsCards` + `PerfInsightsCard` + `src/app/api/parent/insights/*` | اتنقل (تحقق جزئي) | — كروت في summary من `/api/parent/insights` و`/api/parent/perf-insights` |
| التقرير الصوتي الأسبوعي لولي الأمر | `VoiceReportPlayer` + `src/app/api/parent/voice-report/*` | اتنقل (تحقق جزئي) | صوت Phonon — تشغيل من summary: `/api/parent/voice-report` + audio بصوت Phonon (ready/pending زي الويب) |
| كروت Wow لولي الأمر (مكافآت/مفاجآت) | `WowParentCard` + `src/app/api/parent/wow/route.ts` | اتنقل (تحقق جزئي) | — كارت في summary من `/api/parent/wow` |
| المجلدات والمحتوى (إدارة المواد والدروس والكتب + فاصل الكتب BookSplitter) | تبويب folders: `FoldersManagerTab` + `BookSplitterPanel` | اتنقل (تحقق جزئي) | — تبويب folders: مواد وكتب + تعيين ترم مجلد/كتاب — **BookSplitter نفسه لسه**: تقسيم كتاب مرفوع محتاج رافع ملفات Flutter ومتحققش منه |
| إدارة الترمات والأرشفة (ترم ١/٢ + زرار بدء الترم الثاني + أرشفة من غير حذف) | `TermsManagerCard` + تبويب folders + `src/app/api/parent/terms/route.ts` | اتنقل (تحقق جزئي) | الأرشفة بتخفي من المواد والمكتبة والبحث والمهام وبنك الأخطاء واللعبة — تبويب folders: start-second-term + show-first-term + revert-term على `/api/parent/terms` — أرشفة من غير حذف |
| استيراد ذكي AI Studio (PDF/صور → دروس وأسئلة + رفع كتاب + تقسيمه) | تبويب ai: `AiStudioTab` + `SourceImporter` + `src/app/api/ai/*` | لسه | فيه توليد أسئلة وصوت وفيديو — **فضلت لسه (دفعة ولي الأمر ١)**: محتاجة file_picker/camera plugins في Flutter ومتحققش منها بحساب فعلي؛ الـAPIs جاهزة من غير باك إند جديد، وتبويب AI في اللوحة بيشرح ده وبيفتح استوديو الويب |
| مسح بالكاميرا (Camera scan/upload) | `src/components/CameraPagesUpload.tsx` + `src/app/api/camera/scan/route.ts` | لسه | **فضلت لسه (دفعة ولي الأمر ١)**: محتاجة camera/image_picker plugins ومتحققش منها على جهاز فعلي؛ الـAPI جاهز من غير باك إند جديد |
| تقرير تقدم الطفل | تبويب report: `ProgressReportTab` | اتنقل (تحقق جزئي) | — تبويب report من `/api/reports/weekly` + `weekly-subjects` |
| تقرير الأسبوع + صفحة طباعة التقرير الأسبوعي | تبويب weekly: `WeeklyParentReport` + `/parent/weekly-report-print` | اتنقل (تحقق جزئي) | — تبويب weekly + زرار بيفتح صفحة الطباعة اللايف `/parent/weekly-report-print` |
| الواجبات (متابعة واعتماد) | تبويب homework: `HomeworkTab` | اتنقل (تحقق جزئي) | — تبويب homework: قائمة `/api/homework` + اعتماد/فحص `POST /api/homework/{id}/check` |
| أسئلة من صورة الواجب باعتماد ولي الأمر قبل ما توصل للطفل | `HomeworkPhotoQuestions` + `parent-quizzes/homework-photo/approve` | اتنقل (تحقق جزئي) | الصورة مش بتتخزن — قسم في تبويب homework: `/api/parent-quizzes/homework-photo` + اعتماد من `homework-photo/approve` |
| جدول المذاكرة (خطة ولي الأمر) | تبويب plan: `StudyPlanTab` (ورا علم studyPlan) | اتنقل (تحقق جزئي) | — تبويب plan ورا علم studyPlanEnabled زي الويب — عرض `/api/study-plan?childId` (إضافة/تعديل بنود الخطة التفصيلي لسه) |
| اختبارات الأولاد (إنشاء + نتائج + طباعة) | تبويب quizzes: `ParentQuizzesTab` (ورا علم parentQuizzes) | اتنقل (تحقق جزئي) | — تبويب quizzes ورا علم parentQuizzesEnabled: قائمة + إنشاء بسيط (سؤال نصي) + طباعة من صفحة الويب اللايف — محرر الأسئلة الكامل لسه |
| إدارة الأطفال (إضافة/تعديل: الصف، النوع/تاريخ الميلاد، الشخصية) | تبويب children: `ChildrenManagerTab` + `ChildProfileFields` | اتنقل (تحقق جزئي) | — تبويب children: إضافة وتعديل (اسم/صف/نوع/تاريخ ميلاد) على `/api/children` و`PATCH /api/children/{id}` — محرر الشخصية عند الطفل نفسه (اتنقل قبل كده) |
| الإعدادات والنسخ الاحتياطي (نسخ احتياطي + أجهزة Push + لكنة نطق الإنجليزية + حسابات) | تبويب settings: `SettingsTab` + `src/app/api/backup/route.ts` | اتنقل (تحقق جزئي) | — تبويب settings: لكنة `PATCH /api/settings` + تنزيل `/api/backup` + عرض أجهزة `/api/push` |
| فصلي عند ولي الأمر (إشعار انضمام/سحب/حظر إعادة انضمام) | `ParentClassesCard` + `src/app/api/parent/classes/route.ts` | اتنقل (تحقق جزئي) | الإشعار جوه اللوحة بس (مفيش push لسه) — كارت في تبويب «المزيد» من `/api/parent/classes` (عرض — إجراءات الإشعارات التفصيلية لسه) |
| شهادات الأولاد عند ولي الأمر | `CertificatesParentCard` + `src/app/api/parent/certificates/route.ts` | اتنقل (تحقق جزئي) | — كارت في «المزيد» من `/api/parent/certificates` |
| اختبارات تجريبية عند ولي الأمر (Mock Exams) | `MockExamsCard` + `src/app/api/parent/mock-exams/route.ts` | اتنقل (تحقق جزئي) | — كارت في «المزيد» من `/api/parent/mock-exams` |
| كروت Next Ten / Ten More لولي الأمر (مؤشرات إضافية) | `NextTenParentCard` + `TenMoreParentCard` | اتنقل (تحقق جزئي) | — كروت في «المزيد» من `/api/parent/next-ten` و`/api/parent/ten-more` |
| خطة إجازة نص السنة عند ولي الأمر | `MidyearBreakParentCard` | اتنقل (تحقق جزئي) | — كارت في «المزيد» من `/api/parent/midyear-break` |
| كلمات اليوم عند ولي الأمر | `WordsOfTheDayParentCard` | اتنقل (تحقق جزئي) | — كارت في «المزيد» من `/api/parent/words-of-the-day` |
| مسابقة الإخوات عند ولي الأمر | `src/app/api/parent/sibling-competition/route.ts` | اتنقل (تحقق جزئي) | — كارت في «المزيد» من `/api/parent/sibling-competition` |
| بلاغات الأخطاء/المحتوى (للمالك بس) | تبويب reports: `ReportsTab` + `VerifyReport` | اتنقل (تحقق جزئي) | يشمل تقرير التحقق من المحتوى — تبويب reports للمالك بس: `/api/content-reports` + تقرير التحقق `/api/verify/report` (عرض — إجراءات الحل/الرفض لسه) |
| إدارة المستخدمين/أولياء الأمور (للمالك بس) | تبويب admin: `AdminParentsTab` + `src/app/api/admin/parents/*` | اتنقل (تحقق جزئي) | — تبويب admin للمالك بس: عرض `/api/admin/parents` (إجراءات التفعيل/التعطيل لسه) |
| تقرير المالك الأسبوعي | `src/app/api/owner/weekly-report/route.ts` | اتنقل (تحقق جزئي) | API من غير شاشة طالب — قسم في تبويب admin من `/api/owner/weekly-report` |

## ١١) المعلم والفصول والمدارس (كله ورا علم teacherClasses — مقفول حاليًا)

| البند | مكانه في الويب | الحالة | ملحوظة |
|---|---|---|---|
| دخول/تسجيل المعلم والانضمام لمدرسة بكود | `/teacher` + `src/app/api/teacher/school/route.ts` | لسه | المعلم لازم موافقة المدرسة قبل أي شغل |
| إنشاء فصل + كود انضمام ٦ أرقام قابل للإلغاء | `/teacher` + `src/app/api/teacher/class/route.ts` | لسه | لحد ١٠ فصول للمعلم |
| طلبات انضمام الطلاب وموافقة/رفض المعلم | `src/app/api/teacher/members/[id]/route.ts` | لسه | المعلم يشوف الاسم الأول والأفاتار والصف بس |
| كويز فصل بتصحيح تلقائي (من البنك أو مكتوب يدوي + موعد + وقت) | `/teacher` + `src/app/api/teacher/quiz/*` | لسه | الكويز بيمنح XP البيت من غير ما المعلم يشوفه |
| اختبارات مجدولة أسبوعية/شهرية + مسابقات موقوتة | `src/app/api/teacher/schedules/route.ts` + `competitions` | لسه | Phase2Sections |
| شهادات فصل قابلة للطباعة | `src/app/api/teacher/certificates/route.ts` | لسه | |
| تقرير المعلم الأسبوعي + تصدير CSV عربي (أسماء أولى بس) | `src/app/api/teacher/report/*` | لسه | |
| المدرسة: منسق + لوحة مجمعة بس + لوحة شرف المدرسة ومقارنة فصول | `Phase3Sections` + `src/app/api/admin/schools/route.ts` | لسه | إنشاء المدارس وتعيين المنسقين عند المالك بس من تبويب الإدارة |
| تخصص المدرسة: معلم = مدرسة واحدة، خروج/إبعاد بيقطع الوصول فورًا وبيأرشف الفصول | `src/lib/teacher-classes.ts` | لسه | نقل المنسق مش منفذ في الويب نفسه |

## ١٢) بنود غامضة أو تبدو ميتة في الويب (للمراجعة قبل النقل — متتنقلش تلقائيًا)

| البند | مكانه في الويب | الحالة | ملحوظة |
|---|---|---|---|
| مكتبة `school-world.ts` | `src/lib/school-world.ts` (لسه مستخدمة من `AppProvider` و`game3d.ts`) | لسه | صفحة `/school-world` اتمسحت بالكامل بأمر أبو حازم، بس المكتبة لسه مربوطة في الكود — غامض: بقايا ولا استخدام فعلي للعبة 3D؟ |
| مكتبات صوت قديمة: edge-tts / elevenlabs / openai-tts | `src/lib/edge-tts.ts` + `elevenlabs*.ts` + `openai-tts*.ts` | لسه | سياسة البرنامج Phonon بس للعربي، و`edge-tts` ملقيناش ليه استخدام في بحث سطحي على `src` — تبدو ميتة أو بقايا fallback |
| مكتبة `golden-slice.ts` | `src/lib/golden-slice.ts` | لسه | البحث السطحي لقاها بتذكر نفسها بس، رغم إن API الذهبية (`api/game3d/golden`) لسه موجود — يحتاج تدقيق قبل أي حذف/نقل |
| مكتبات فيديو: video-overview / video-slides | `src/lib/video-overview.ts` + `video-slides.ts` | لسه | ملقيناش استخدام سطحي ليها؛ فيديو الدروس بييجي من مسارات تانية (generate-video) |
| صفحة `/review` | `src/app/review/page.tsx` | لسه | الـAppShell بيعامل `/review` كأنها مراجعة اليوم في التمييز النشط — غالبًا مسار قديم موازي لـ`/daily-review`، يحتاج تأكيد إنه مقصود |
| عدّاد أداء PerfMonitor | `src/components/PerfMonitor.tsx` في `layout.tsx` | لسه | أداة داخلية، مش ميزة مستخدم — متتنقلش إلا لو اتطلبت |

---

**إجمالي البنود الموثقة: 172 بند** — التوزيع: **30 اتنقل (متحقق كامل)، 34 اتنقل (تحقق جزئي)، 108 لسه** (بعد دفعة ٢: +5 كامل: امتحان تجريبي، ورقة الإجابة، اختبارات ولي الأمر للطالب، اختبار السبت، مراجعة مركزة — +5 جزئي: حل الواجب، تصدير الواجب، طباعة اختبار ولي الأمر، امتحان الغد، المحاكي الكامل)
(دفعة ولي الأمر ١ — 2026-12-19: ٤ بنود من قسم ١ «دخول PIN/Google/اختيار الطفل/الدخول المخفي» و٢٥ بند من قسم ١٠ اتنقلت كودًا في `flutter_app/lib/screens/parent.dart` مع اختبارات وحدة وتحليل نضيف ومعاينة لايف، لكن التحقق بحساب ولي أمر فعلي (دخول ناجح + تعديل هدف وحفظه) لسه معلّق على PIN/Google المالك — عشان كده حالتها «اتنقل (تحقق جزئي)» مش «اتنقل» الكاملة. بندا AI Studio ومسح الكاميرا فضلوا «لسه» بأسباب صريحة جنبهم.)
(تحديث الدفعة الثالثة 2026-12-19: بنود الدفعة الـ12 كلها اتنقلت — تقدمي/خريطة المستويات،
سجلي، إعدادات الطالب والبيانات ومحرر الشخصية، الثيمات والوضع الليلي، روابط سجلي/اختيار كتبي،
خطة المذاكرة، مؤقت التركيز، تحدي اليوم، لوحة الشرف وتحدي العيلة — وانضم ليهم بندا
لوحة الشرف الصوتية واختيار كتبي نفسها.)
(منهم ٦٢ ميزة كتالوج «اكتشف» موزعة على الأقسام،
والباقي صفحات وسلوكيات وعناصر صغيرة لقيناها في الكود بره الكتالوج).

**ملحوظة منهجية:** حالات «اتنقل» اتأكدت من ملفات `flutter_app/lib` فعليًا
(`main.dart`, `api.dart`, `theme.dart`, `widgets.dart`, `subject_names.dart`,
`screens/login.dart`, `screens/home.dart`, `screens/library.dart`,
`screens/review.dart`, `screens/mistakes.dart`, `screens/quiz.dart`,
`screens/session_parts.dart`) — وأي شاشة Flutter مش مذكورة هناك اتعاملت كـ«لسه»
حتى لو الـAPI بتاعها جاهز في الويب.
