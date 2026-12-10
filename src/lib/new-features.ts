/**
 * Central registry of newly launched features and their launch dates.
 *
 * To flag a future feature as «جديد»: add ONE line here
 * (`"feature-id": "YYYY-MM-DD"`, the launch day) and drop
 * `<NewBadge featureId="feature-id" />` next to its name wherever it is
 * linked. The badge shows from the launch day through 14 days after it
 * (two weeks, launch day included in the count as day 0) and then
 * disappears on its own — no cleanup needed.
 */
export const NEW_BADGE_DAYS = 14;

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
  "cat-mouse-chase": "2026-12-10", // مطاردة القط والفأر بدل المعركة في مجموعات الأسئلة
  "back-button": "2026-12-09", // زرار رجوع موحّد في كل الشاشات الفرعية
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
