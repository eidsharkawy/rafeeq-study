/**
 * Central registry of newly launched features and their launch dates.
 *
 * To flag a future feature as «جديد»: add ONE line at the END of the
 * registry (`"feature-id": "YYYY-MM-DD"`, the launch day) and drop
 * `<NewBadge featureId="feature-id" />` next to its name wherever it is
 * linked.
 *
 * Anti-clutter policy (UI review 2026-12-10): at most NEW_BADGE_MAX (5)
 * badges show anywhere at once — the five most recently launched
 * features still inside their two-week window (launch day through
 * launch + 14 days). Opening a feature once also retires its badge for
 * that child (seen set in localStorage, see seen-features helpers
 * below). Older features keep their registry line harmlessly; the
 * guided tour, not a wall of «جديد» pills, introduces big releases.
 */
export const NEW_BADGE_DAYS = 14;
/** Never more than this many «جديد» badges at once, app-wide. */
export const NEW_BADGE_MAX = 5;

export const NEW_FEATURES: Record<string, string> = {
  assistant: "2026-12-09", // مساعد رفيق الذكي
  pronunciation: "2026-12-09", // تقييم النطق
  "math-steps": "2026-12-09", // رياضيات خطوة خطوة
  store: "2026-12-09", // متجر رفيق
  season: "2026-12-09", // بطولة الشهر
  journey: "2026-12-09", // خريطة رحلة التعلم
  honor: "2026-12-09", // لوحة شرف العيلة
  duel: "2026-12-09", // تحدي أخ مباشر
  schedule: "2026-12-09", // جدولي
  "girl-character": "2026-12-09", // اختيار شخصية رفيقة
  "saturday-test": "2026-12-09", // اختبار السبت من دفتر الأخطاء
  "arabic-reading": "2026-12-09", // قراءة جهرية بالعربي
  "daily-math": "2026-12-09", // مسألة اليوم من الحياة
  "bedtime-flashcards": "2026-12-09", // بطاقات قبل النوم بصوت رفيق
  "family-monthly-goal": "2026-12-09", // هدف عائلي شهري
  "mastery-map": "2026-12-09", // خريطة إتقان الطالب
  "board-questions": "2026-12-09", // أسئلة من صورة السبورة
  "smart-reminder": "2026-12-09", // تذكير ذكي حسب الجدول
  "word-sprint": "2026-12-09", // تحدي الكلمات في دقيقة
  "weekly-voice-summary": "2026-12-09", // ملخص صوتي أسبوعي للطفل
  "paragraph-writing": "2026-12-09", // وحدة كتابة البرجراف في تأسيس الإنجليزية
  "voice-buddy": "2026-12-09", // رفيق يذاكر معاك بصوتك
  "exam-simulator": "2026-12-09", // امتحان محاكي كامل بالوقت
  adventure: "2026-12-09", // مغامرة رفيق
  "family-live": "2026-12-09", // تحدي العيلة المباشر
  "virtual-lab": "2026-12-09", // معمل تجارب افتراضي
  "smart-bank": "2026-12-09", // بنك أسئلة ذكي من أخطاء الطالب
  "treasure-map": "2026-12-09", // خريطة كنز المراجعة
  "mini-tutor": "2026-12-09", // مدرس خصوصي مصغر
  "bedtime-story": "2026-12-09", // قصص صوتية قبل النوم من كلماته
  "honor-voice": "2026-12-09", // لوحة شرف صوتية للعيلة
  "exam-tomorrow": "2026-12-09", // وضع امتحان الغد
  stories: "2026-12-09", // مكتبة قصص قصيرة عربي وإنجليزي
  "challenge-plus": "2026-12-09", // أسئلة تحدي للأذكياء
  "month-compare": "2026-12-09", // مقارنة شهر بشهر لولي الأمر
  "perf-monitor": "2026-12-09", // مراقبة بطء وأخطاء لولي الأمر
  "auto-backup": "2026-12-09", // حالة النسخة الاحتياطية التلقائية
  battle: "2026-12-09", // معركة رفيق والشرير في مجموعات الأسئلة
  "back-button": "2026-12-09", // زرار رجوع موحّد في كل الشاشات الفرعية
  "cat-mouse-chase": "2026-12-10", // مطاردة القط والفأر بدل المعركة في مجموعات الأسئلة
  "feature-search": "2026-12-10", // صفحة «اكتشف» وبحث الميزات بالاسم
  "parent-summary": "2026-12-10", // ملخص اليوم أول شاشة في لوحة ولي الأمر
  "guided-tour": "2026-12-10", // جولة تعريفية قصيرة قابلة للتخطي
  "simple-mode": "2026-12-10", // وضع بسيط للصغيرين وكامل للكبار
  "points-recovery": "2026-12-14", // استرجاع النقط من دفتر الأخطاء
  "student-history": "2026-12-15", // سجل الطالب: امتحاناته وتحدياته وتدريباته ونقطه
  "my-class": "2026-12-15", // فصلي: فصل المدرس وكويزاته ولوحة شرفه
};

export type NewFeatureId = keyof typeof NEW_FEATURES;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Local calendar-day number, so time-of-day and DST never shift the window. */
function dayNumber(d: Date): number {
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY_MS);
}

/**
 * True while `featureId` is within its first two weeks:
 * launch day (2026-12-09) through launch + 14 days (2026-12-23) inclusive.
 * Unknown/unregistered features and dates before launch are never new.
 */
export function isFeatureNew(featureId: string, now: Date = new Date()): boolean {
  const launch = NEW_FEATURES[featureId];
  if (!launch) return false;
  const [y, m, d] = launch.split("-").map(Number);
  if (!y || !m || !d) return false;
  const diff = dayNumber(now) - Math.floor(Date.UTC(y, m - 1, d) / DAY_MS);
  return diff >= 0 && diff <= NEW_BADGE_DAYS;
}

/**
 * The features allowed to wear «جديد» right now: inside the two-week
 * window, newest launch first (same-day launches: later registry line
 * first), capped at NEW_BADGE_MAX.
 */
export function latestNewFeatureIds(now: Date = new Date(), max: number = NEW_BADGE_MAX): string[] {
  return Object.entries(NEW_FEATURES)
    .map(([id, launch], index) => ({ id, launch, index }))
    .filter(({ id }) => isFeatureNew(id, now))
    .sort((a, b) => b.launch.localeCompare(a.launch) || b.index - a.index)
    .slice(0, Math.max(0, max))
    .map(({ id }) => id);
}

/** Badge visibility: in the latest-5 window AND not opened yet by this child. */
export function shouldShowNewBadge(
  featureId: string,
  opts: { now?: Date; seen?: ReadonlySet<string> | readonly string[] } = {}
): boolean {
  if (opts.seen && (opts.seen as ReadonlySet<string>).has?.(featureId)) return false;
  if (Array.isArray(opts.seen) && opts.seen.includes(featureId)) return false;
  return latestNewFeatureIds(opts.now).includes(featureId);
}

// ---- «seen» set: opening a feature once retires its badge (per child) ----

export function seenFeaturesStorageKey(childId: string | null | undefined): string {
  return `rafeeq-seen-features:${childId || "default"}`;
}

export function parseSeenFeatures(raw: string | null | undefined): Set<string> {
  try {
    const arr = JSON.parse(String(raw || "[]")) as unknown;
    return new Set(Array.isArray(arr) ? arr.filter((x): x is string => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}

export function serializeSeenFeatures(seen: ReadonlySet<string>): string {
  return JSON.stringify([...seen].slice(-200));
}

/** Window event fired when a feature is marked seen, so badges update live. */
export const FEATURE_SEEN_EVENT = "rafeeq:feature-seen";

export function markFeatureSeen(childId: string | null | undefined, featureId: string): void {
  if (typeof window === "undefined" || !featureId) return;
  try {
    const key = seenFeaturesStorageKey(childId);
    const seen = parseSeenFeatures(window.localStorage.getItem(key));
    if (!seen.has(featureId)) {
      seen.add(featureId);
      window.localStorage.setItem(key, serializeSeenFeatures(seen));
    }
    window.dispatchEvent(new CustomEvent(FEATURE_SEEN_EVENT, { detail: { featureId } }));
  } catch {
    // storage unavailable: badge simply stays until its window ends
  }
}

export function readSeenFeatures(childId: string | null | undefined): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    return parseSeenFeatures(window.localStorage.getItem(seenFeaturesStorageKey(childId)));
  } catch {
    return new Set();
  }
}
