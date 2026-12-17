/**
 * Feature catalog («اكتشف»): every feature in one registry so a child or
 * parent can find anything by name instead of hunting through cards.
 * Search is Arabic-friendly (diacritics/ة/ى/إ variants all match).
 * `core` features are the ones shown first in «الوضع البسيط» for younger
 * children; the rest stay one tap away behind «كل الميزات».
 */

export type FeatureAudience = "kid" | "parent";
export type FeatureGroup = "today" | "study" | "play" | "progress" | "parent";

export interface FeatureEntry {
  id: string;
  title: string;
  desc: string;
  href: string;
  group: FeatureGroup;
  audience: FeatureAudience;
  /** Extra search words (synonyms a child/parent might type). */
  keywords: string;
  /** Shown in the simple (young-child) density without expanding. */
  core?: boolean;
  /** Registry id in new-features.ts when it differs from `id`. */
  newId?: string;
  /** Only listed while this feature flag is on. */
  flag?: "teacherClasses";
  /** Only listed for KG1/KG2 students. */
  kgOnly?: boolean;
}

export const FEATURE_GROUPS: Array<{ id: FeatureGroup; label: string }> = [
  { id: "today", label: "مهام النهارده" },
  { id: "study", label: "أدوات المذاكرة" },
  { id: "play", label: "لعب وتحديات" },
  { id: "progress", label: "تقدمي وجوايزي" },
  { id: "parent", label: "لولي الأمر" },
];

export const FEATURE_CATALOG: FeatureEntry[] = [
  // ---- مهام النهارده
  { id: "daily-review", title: "مراجعة اليوم", desc: "أسئلة قصيرة على اللي ذاكرته قبل ما تنساه", href: "/daily-review", group: "today", audience: "kid", keywords: "مراجعة يومية تكرار أسئلة اليوم", core: true },
  { id: "homework", title: "حل الواجب", desc: "صوّر الواجب ورفيق يساعدك تحله خطوة خطوة", href: "/homework", group: "today", audience: "kid", keywords: "واجب homework صورة حل", core: true },
  { id: "quizzes", title: "اختبارات من ولي الأمر", desc: "اختبارات بابا وماما عملوها ليك", href: "/quizzes", group: "today", audience: "kid", keywords: "اختبار امتحان ولي الأمر", core: true },
  { id: "mistakes", title: "دفتر الأخطاء", desc: "أخطاءك متجمعة، صلحها وارجع النقط اللي خسرتها", href: "/mistakes", group: "today", audience: "kid", keywords: "أخطاء غلطات دفتر تصحيح استرجاع نقط", core: true },
  { id: "saturday-test", title: "اختبار السبت", desc: "اختبار أسبوعي من دفتر أخطاءك", href: "/saturday-test", group: "today", audience: "kid", keywords: "سبت أسبوعي أخطاء", newId: "saturday-test" },
  { id: "focus-review", title: "مراجعة مركزة على نقاط ضعفي", desc: "جلسة واحدة على أضعف حاجات عندك بس", href: "/focus-review", group: "today", audience: "kid", keywords: "ضعف نقاط تركيز مراجعة" },
  { id: "exam-tomorrow", title: "وضع امتحان الغد", desc: "ليلة الامتحان؟ خطة مركزة من أضعف نقاطك", href: "/exam-tomorrow", group: "today", audience: "kid", keywords: "امتحان بكرة غد ليلة مراجعة سريعة", newId: "exam-tomorrow" },
  { id: "schedule", title: "جدولي", desc: "مواعيد دروسك واختباراتك في مكان واحد", href: "/schedule", group: "today", audience: "kid", keywords: "جدول مواعيد دروس اختبارات", newId: "schedule" },
  { id: "bedtime-review", title: "مراجعة قبل النوم", desc: "مراجعة خفيفة قبل ما تنام", href: "/bedtime-review", group: "today", audience: "kid", keywords: "نوم ليل مراجعة خفيفة" },
  { id: "bedtime-flashcards", title: "بطاقات قبل النوم", desc: "بطاقات بصوت رفيق قبل النوم", href: "/bedtime-flashcards", group: "today", audience: "kid", keywords: "بطاقات صوت نوم", newId: "bedtime-flashcards" },
  { id: "bedtime-story", title: "قصة قبل النوم", desc: "قصة صوتية من كلماتك اللي بتتعلمها", href: "/bedtime-story", group: "today", audience: "kid", keywords: "قصة صوتية نوم حكاية", core: true, newId: "bedtime-story" },
  { id: "finals-revision", title: "مراجعة النهائيات", desc: "خطة مراجعة لامتحانات آخر الترم", href: "/finals-revision", group: "today", audience: "kid", keywords: "نهائيات امتحانات ترم مراجعة" },
  { id: "midyear-break", title: "خطة إجازة نص السنة", desc: "مذاكرة خفيفة في الإجازة من غير ضغط", href: "/midyear-break", group: "today", audience: "kid", keywords: "إجازة نص السنة خطة" },
  // ---- أدوات المذاكرة
  { id: "library", title: "المكتبة", desc: "كتبك وموادك كلها في مكان واحد", href: "/library", group: "study", audience: "kid", keywords: "كتب مواد مكتبة دروس", core: true },
  { id: "my-books", title: "اختيار كتبي", desc: "علّم على الكتب اللي تظهر عندك في كل مادة وشيل اللي مش بتذاكر منه", href: "/my-books", group: "study", audience: "kid", keywords: "اختيار كتبي كتب إخفاء إظهار الأضواء الامتحان selection", core: true },
  { id: "lectures", title: "المحاضرات", desc: "اسمع محاضراتك وذاكر منها", href: "/lectures", group: "study", audience: "kid", keywords: "محاضرة صوت درس" },
  { id: "weak-words", title: "الكلمات الصعبة", desc: "الكلمات اللي بتغلط فيها لحد ما تتقنها", href: "/weak-words", group: "study", audience: "kid", keywords: "كلمات إنجليزي صعبة حفظ مفردات", core: true },
  { id: "times-tables", title: "جدول الضرب", desc: "تدريب جدول الضرب لحد الإتقان", href: "/times-tables", group: "study", audience: "kid", keywords: "ضرب حساب رياضيات جداول", core: true },
  { id: "daily-math", title: "مسألة اليوم من الحياة", desc: "مسألة رياضيات من موقف حقيقي كل يوم", href: "/daily-math", group: "study", audience: "kid", keywords: "رياضيات مسألة حياة حساب", newId: "daily-math" },
  { id: "math-steps", title: "رياضيات خطوة خطوة", desc: "حل المسائل خطوة خطوة مع رفيق", href: "/math-steps", group: "study", audience: "kid", keywords: "رياضيات حل خطوات مسألة", newId: "math-steps" },
  { id: "dictation", title: "الإملاء", desc: "اسمع واكتب وصحح إملاءك", href: "/dictation", group: "study", audience: "kid", keywords: "إملاء كتابة عربي إنجليزي" },
  { id: "arabic-reading", title: "قراءة جهرية بالعربي", desc: "اقرأ بصوت عالي ورفيق يقيّم قراءتك", href: "/arabic-reading", group: "study", audience: "kid", keywords: "قراءة عربي صوت جهرية", newId: "arabic-reading" },
  { id: "pronunciation", title: "تقييم النطق", desc: "انطق الكلمات الإنجليزية واعرف نطقك صح ولا لأ", href: "/pronunciation", group: "study", audience: "kid", keywords: "نطق إنجليزي صوت كلام", newId: "pronunciation" },
  { id: "assistant", title: "مساعد رفيق الذكي", desc: "اسأل رفيق أي سؤال في دروسك", href: "/assistant", group: "study", audience: "kid", keywords: "مساعد ذكي سؤال شرح شات", newId: "assistant" },
  { id: "mini-tutor", title: "مدرس خصوصي مصغر", desc: "خطة مذاكرة ذكية يومية تتظبط تلقائياً حسب أدائك وأخطائك", href: "/mini-tutor", group: "study", audience: "kid", keywords: "مدرس شرح درس صعب", newId: "mini-tutor" },
  { id: "voice-buddy", title: "رفيق يذاكر معاك بصوتك", desc: "ذاكر بالكلام مع رفيق", href: "/voice-buddy", group: "study", audience: "kid", keywords: "صوت كلام مذاكرة صوتية", newId: "voice-buddy" },
  { id: "smart-bank", title: "بنك أسئلة ذكي", desc: "أسئلة متولدة من أخطاءك أنت", href: "/smart-bank", group: "study", audience: "kid", keywords: "بنك أسئلة أخطاء تدريب", newId: "smart-bank" },
  { id: "virtual-lab", title: "معمل التجارب الافتراضي", desc: "تجارب علوم تفاعلية بالسحب والإفلات مرتبطة بدروسك", href: "/virtual-lab", group: "study", audience: "kid", keywords: "معمل علوم تجارب فيزياء كيمياء", newId: "virtual-lab" },
  { id: "word-stories", title: "قصص الكلمات", desc: "احفظ الكلمة بقصة صغيرة عنها", href: "/word-stories", group: "study", audience: "kid", keywords: "كلمات قصة حفظ إنجليزي" },
  { id: "stories", title: "مكتبة القصص", desc: "قصص قصيرة عربي وإنجليزي للقراءة", href: "/stories", group: "study", audience: "kid", keywords: "قصص قراءة حكايات عربي إنجليزي", core: true, newId: "stories" },
  { id: "kg", title: "عالم ألعاب الصغيرين", desc: "ألعاب حروف وأرقام وكتابة للصغيرين", href: "/kg", group: "study", audience: "kid", keywords: "أطفال صغيرين حروف أرقام ألعاب kg", core: true, kgOnly: true },
  { id: "focus-timer", title: "مؤقت التركيز", desc: "ذاكر بتركيز على فترات قصيرة", href: "/focus-timer", group: "study", audience: "kid", keywords: "تركيز مؤقت وقت مذاكرة" },
  // ---- لعب وتحديات
  { id: "games-arcade", title: "صالة الألعاب والشخصيات", desc: "ألعاب إنجليزية تفاعلية واختار شخصيتك للمعارك والألعاب", href: "/games", group: "play", audience: "kid", keywords: "ألعاب شخصيات إنجليزي صياد الكلمات الذاكرة سباق", core: true },
  { id: "challenges", title: "التحديات اليومية", desc: "تحدي جديد كل يوم ونجوم زيادة", href: "/challenges", group: "play", audience: "kid", keywords: "تحدي يومي نجوم", core: true },
  { id: "challenge-plus", title: "أسئلة تحدي للأذكياء", desc: "أسئلة أصعب للي عايز يتحدى نفسه", href: "/challenge-plus", group: "play", audience: "kid", keywords: "تحدي أذكياء أسئلة صعبة", newId: "challenge-plus" },
  { id: "duel", title: "تحدي أخ مباشر", desc: "العب ضد أخوك في نفس الوقت", href: "/duel", group: "play", audience: "kid", keywords: "أخ منافسة مباشر لعب", newId: "duel" },
  { id: "family-live", title: "تحدي العيلة المباشر", desc: "العيلة كلها تلعب مع بعض", href: "/family-live", group: "play", audience: "kid", keywords: "عيلة تحدي جماعي لعب", newId: "family-live" },
  { id: "adventure", title: "مغامرة رفيق", desc: "مغامرة بأسئلة ومراحل وجوائز", href: "/adventure", group: "play", audience: "kid", keywords: "مغامرة لعبة مراحل", newId: "adventure" },
  { id: "season", title: "بطولة الشهر", desc: "نافس على لقب بطل الشهر", href: "/season", group: "play", audience: "kid", keywords: "بطولة شهر منافسة لقب", newId: "season" },
  { id: "word-sprint", title: "تحدي الكلمات في دقيقة", desc: "كام كلمة تقدر تجاوبها في دقيقة؟", href: "/word-sprint", group: "play", audience: "kid", keywords: "كلمات سرعة دقيقة تحدي", newId: "word-sprint" },
  { id: "treasure-map", title: "خريطة كنز المراجعة", desc: "راجع وامشِ على الخريطة لحد الكنز", href: "/treasure-map", group: "play", audience: "kid", keywords: "خريطة كنز مراجعة لعبة", newId: "treasure-map" },
  { id: "exam", title: "امتحان تجريبي", desc: "امتحان كامل بوقت زي الحقيقي", href: "/exam", group: "play", audience: "kid", keywords: "امتحان تجريبي وقت اختبار" },
  { id: "exam-simulator", title: "امتحان محاكي كامل", desc: "محاكاة امتحان كاملة بالوقت والتصحيح", href: "/exam-simulator", group: "play", audience: "kid", keywords: "محاكي امتحان كامل وقت", newId: "exam-simulator" },
  // ---- تقدمي وجوايزي
  { id: "levels", title: "خريطة المستويات", desc: "شوف مستواك وطريقك للمستوى الجاي", href: "/levels", group: "progress", audience: "kid", keywords: "مستويات خريطة تقدم نقاط", core: true },
  { id: "student-settings", title: "إعداداتي ومظهر رفيق", desc: "غيّر الثيم: ريترو أو كرتوني أو أنمي، وظبّط الصوت وشكل التطبيق", href: "/levels#student-settings", group: "progress", audience: "kid", keywords: "إعدادات مظهر رفيق ثيم ريترو كرتوني أنمي شكل ألوان شخصية صوت", core: true },
  { id: "journey", title: "خريطة رحلة التعلم", desc: "رحلتك في التعلم محطة محطة", href: "/journey", group: "progress", audience: "kid", keywords: "رحلة خريطة تعلم محطات", newId: "journey" },
  { id: "store", title: "متجر رفيق", desc: "لبّس رفيق واشتري إكسسوارات بنجومك", href: "/store", group: "progress", audience: "kid", keywords: "متجر لبس إكسسوارات نجوم شراء", core: true, newId: "store" },
  { id: "honor", title: "لوحة شرف العيلة", desc: "أبطال العيلة في المذاكرة", href: "/honor", group: "progress", audience: "kid", keywords: "شرف لوحة أبطال عيلة", newId: "honor" },
  { id: "certificates", title: "شهاداتي", desc: "شهادات التفوق اللي كسبتها", href: "/certificates", group: "progress", audience: "kid", keywords: "شهادات تفوق جوائز", core: true },
  { id: "student-history", title: "سجلي", desc: "كل امتحاناتي وتحدياتي وتدريباتي ودرجاتي ونقطي", href: "/my-history", group: "progress", audience: "kid", keywords: "سجل تاريخ نتائج درجات امتحانات تحديات تدريب نقاط history", core: true, newId: "student-history" },
  { id: "my-class", title: "فصلي", desc: "فصل مدرسك: انضم بالكود وشوف كويزات الفصل ولوحة الشرف", href: "/my-class", group: "progress", audience: "kid", keywords: "فصل مدرس مدرسة انضمام كود كويز فصل لوحة شرف", newId: "my-class", flag: "teacherClasses" },
  { id: "report", title: "تقريري", desc: "تقرير تقدمك ودرجاتك", href: "/report", group: "progress", audience: "kid", keywords: "تقرير تقدم درجات" },
  // ---- لولي الأمر
  { id: "parent-summary", title: "ملخص اليوم لولي الأمر", desc: "عمل إيه النهارده، ضعيف في إيه، ومحتاج منك إيه", href: "/parent", group: "parent", audience: "parent", keywords: "ملخص ولي الأمر اليوم متابعة", newId: "parent-summary" },
  { id: "parent-weekly", title: "تقرير الأسبوع", desc: "تقارير ومتابعة أسبوعية مفصلة", href: "/parent?tab=weekly", group: "parent", audience: "parent", keywords: "تقرير أسبوع متابعة تقارير" },
  { id: "parent-report", title: "تقرير تقدم الطفل", desc: "تقدم كل طفل بالتفصيل", href: "/parent?tab=report", group: "parent", audience: "parent", keywords: "تقرير تقدم طفل" },
  { id: "parent-folders", title: "المجلدات والمحتوى", desc: "إدارة المواد والدروس والكتب", href: "/parent?tab=folders", group: "parent", audience: "parent", keywords: "مجلدات محتوى مواد كتب إدارة" },
  { id: "parent-ai", title: "استيراد ذكي (PDF / صور)", desc: "ارفع كتاب أو صور وطلّع منها دروس وأسئلة", href: "/parent?tab=ai", group: "parent", audience: "parent", keywords: "استيراد pdf صور رفع ذكي" },
  { id: "parent-homework", title: "الواجبات (ولي الأمر)", desc: "متابعة واجبات الأولاد واعتمادها", href: "/parent?tab=homework", group: "parent", audience: "parent", keywords: "واجبات اعتماد متابعة" },
  { id: "parent-plan", title: "جدول المذاكرة", desc: "خطة مذاكرة يومية لكل طفل", href: "/parent?tab=plan", group: "parent", audience: "parent", keywords: "جدول خطة مذاكرة" },
  { id: "parent-quizzes", title: "اختبارات الأولاد", desc: "اعمل اختبارات لأولادك وتابع نتائجها", href: "/parent?tab=quizzes", group: "parent", audience: "parent", keywords: "اختبارات إنشاء نتائج" },
  { id: "parent-children", title: "إدارة الأطفال", desc: "ملفات الأطفال وصفوفهم وشخصياتهم", href: "/parent?tab=children", group: "parent", audience: "parent", keywords: "أطفال إدارة ملفات صف" },
  { id: "parent-settings", title: "الإعدادات والنسخ الاحتياطي", desc: "إعدادات البرنامج والنسخ الاحتياطية", href: "/parent?tab=settings", group: "parent", audience: "parent", keywords: "إعدادات نسخ احتياطي ضبط" },
];

/** Arabic-friendly normalization: «مراجعه» finds «مراجعة», «انجليزي» finds «إنجليزي». */
export function normalizeSearchText(raw: string): string {
  return String(raw || "")
    .toLowerCase()
    .replace(/[ً-ٰٟ]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/\s+/g, " ")
    .trim();
}

function scoreEntry(entry: FeatureEntry, q: string, words: string[]): number {
  const title = normalizeSearchText(entry.title);
  const hay = normalizeSearchText(`${entry.title} ${entry.desc} ${entry.keywords}`);
  if (title === q) return 100;
  if (title.startsWith(q)) return 80;
  if (title.includes(q)) return 60;
  if (words.every((w) => hay.includes(w))) return 40;
  if (words.some((w) => w.length > 1 && hay.includes(w))) return 10;
  return 0;
}

/**
 * Search the catalog. Empty query returns everything (grouped by the UI).
 * `simple` (young-child density) keeps only core kid features unless the
 * child actually typed a search — searching always reaches everything.
 */
export function searchFeatures(
  query: string,
  opts: { audience?: FeatureAudience | "all"; simple?: boolean; isKg?: boolean } = {}
): FeatureEntry[] {
  const audience = opts.audience ?? "all";
  const pool = FEATURE_CATALOG.filter(
    (f) => (audience === "all" || f.audience === audience) && (!f.kgOnly || opts.isKg)
  );
  const q = normalizeSearchText(query);
  if (!q) {
    return opts.simple ? pool.filter((f) => f.audience !== "kid" || f.core) : pool;
  }
  const words = q.split(" ").filter(Boolean);
  return pool
    .map((f) => ({ f, s: scoreEntry(f, q, words) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.f.title.localeCompare(b.f.title, "ar"))
    .map((x) => x.f);
}

/** Feature whose page this pathname is (for «seen» marking), if any. */
export function featureForPathname(pathname: string | null | undefined): FeatureEntry | null {
  if (!pathname) return null;
  const clean = pathname.replace(/\/+$/, "") || "/";
  return (
    FEATURE_CATALOG.find((f) => !f.href.includes("?") && f.href === clean) ||
    FEATURE_CATALOG.find(
      (f) => !f.href.includes("?") && f.href !== "/" && clean.startsWith(`${f.href}/`)
    ) ||
    null
  );
}
