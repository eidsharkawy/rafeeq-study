/**
 * Pure logic for the eight new features (دفتر الأخطاء، خريطة الضعف، قراءة
 * الأسئلة، مؤقت التركيز، مكافآت ولي الأمر، مثال من الحياة، تنبيه الغياب،
 * الوضع الليلي والخط الأكبر). No DB / no browser here — unit-tested.
 */

// ---------------------------------------------------------------- 1. دفتر الأخطاء
export const MISTAKE_MASTERY_STREAK = 2;

export interface MistakeState {
  status: "open" | "mastered";
  wrongCount: number;
  correctStreak: number;
}

/**
 * One answered question -> next notebook state (null = no entry).
 * Wrong: entry opens/reopens, streak resets. Correct while open: streak +1;
 * reaching MISTAKE_MASTERY_STREAK correct answers in a row marks it mastered
 * (it leaves the open list but stays as a mastered record). A correct answer
 * with no entry, or while already mastered, changes nothing.
 */
export function nextMistakeState(
  prev: MistakeState | null,
  correct: boolean
): MistakeState | null {
  if (!correct) {
    return {
      status: "open",
      wrongCount: (prev?.wrongCount ?? 0) + 1,
      correctStreak: 0,
    };
  }
  if (!prev || prev.status === "mastered") return prev;
  const streak = prev.correctStreak + 1;
  return {
    status: streak >= MISTAKE_MASTERY_STREAK ? "mastered" : "open",
    wrongCount: prev.wrongCount,
    correctStreak: streak,
  };
}

// ---------------------------------------------------------------- 2. خريطة الضعف
export type MasteryBand = "weak" | "medium" | "strong" | "none";

export function masteryBand(attempted: number, correctLast: number): MasteryBand {
  if (attempted <= 0) return "none";
  const pct = (correctLast / attempted) * 100;
  if (pct < 50) return "weak";
  if (pct < 75) return "medium";
  return "strong";
}

export const MASTERY_BAND_LABEL: Record<MasteryBand, string> = {
  weak: "محتاج شغل",
  medium: "في الطريق",
  strong: "كويس",
  none: "لسه ما بدأش",
};

// ---------------------------------------------------------------- 3. قراءة الأسئلة صوتياً
export interface SpeechSegment {
  text: string;
  lang: "ar-EG" | "en-US";
}

const ARABIC_RE = /[\u0600-\u06FF]/;
const LATIN_RE = /[A-Za-z]/;

/** Split mixed text into Arabic / English runs so each is spoken with its own voice. */
export function speechSegments(text: string): SpeechSegment[] {
  const clean = text.replace(/[*_`#]/g, " ").replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const parts = clean.split(/([\u0600-\u06FF][\u0600-\u06FF\s،؛؟.!0-9٠-٩]*)/g).filter(Boolean);
  const out: SpeechSegment[] = [];
  for (const part of parts) {
    const t = part.trim();
    if (!t) continue;
    const lang: SpeechSegment["lang"] = ARABIC_RE.test(t) ? "ar-EG" : "en-US";
    const last = out[out.length - 1];
    if (last && last.lang === lang) last.text += ` ${t}`;
    else out.push({ text: t, lang });
  }
  return out;
}

const OPTION_LETTERS_AR = ["أ", "ب", "ج", "د", "هـ", "و"];

/** Full spoken script for a question: prompt, then each option with its letter. */
export function questionSpeechSegments(
  prompt: string,
  options: string[],
  questionType?: string
): SpeechSegment[] {
  const segments = speechSegments(prompt);
  const opts = questionType === "true_false" && options.length === 0 ? ["صح", "خطأ"] : options;
  opts.forEach((opt, i) => {
    const letter = OPTION_LETTERS_AR[i] || String(i + 1);
    const optSegments = speechSegments(opt);
    if (optSegments.length === 0) return;
    // Arabic letter prefix merges with an Arabic option; before an English
    // option it is its own short Arabic segment.
    if (optSegments[0].lang === "ar-EG") {
      optSegments[0] = { ...optSegments[0], text: `الاختيار ${letter}: ${optSegments[0].text}` };
    } else {
      optSegments.unshift({ text: `الاختيار ${letter}`, lang: "ar-EG" });
    }
    segments.push(...optSegments);
  });
  return segments;
}

export function hasLatin(text: string): boolean {
  return LATIN_RE.test(text);
}

// ---------------------------------------------------------------- 4. مؤقت التركيز
export const FOCUS_MINUTES = [15, 25] as const;
export const FOCUS_BREAK_MINUTES = 5;

export function isFocusMinutes(v: unknown): v is (typeof FOCUS_MINUTES)[number] {
  return v === 15 || v === 25;
}

/** A session counts as completed only if (almost) the full time really passed. */
export function focusCompletionOk(plannedMin: number, elapsedSec: number): boolean {
  return elapsedSec >= plannedMin * 60 - 30;
}

export function formatCountdown(totalSec: number): string {
  const s = Math.max(0, Math.ceil(totalSec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

// ---------------------------------------------------------------- 5. مكافآت ولي الأمر
export type ParentRewardKind = "stars" | "study_days";

export function rewardProgress(
  kind: ParentRewardKind,
  target: number,
  baseline: number,
  current: number
): { done: number; target: number; pct: number; achieved: boolean } {
  const safeTarget = Math.max(1, Math.floor(target) || 1);
  const done = Math.max(0, Math.floor(current) - Math.floor(baseline));
  return {
    done: Math.min(done, safeTarget),
    target: safeTarget,
    pct: Math.min(100, Math.round((done / safeTarget) * 100)),
    achieved: done >= safeTarget,
  };
}

export function validateRewardInput(input: {
  title?: unknown;
  kind?: unknown;
  target?: unknown;
}): { ok: true; title: string; kind: ParentRewardKind; target: number } | { ok: false; error: string } {
  const title = String(input.title || "").trim().slice(0, 80);
  if (!title) return { ok: false, error: "اكتب اسم الهدية" };
  const kind = input.kind === "study_days" ? "study_days" : input.kind === "stars" ? "stars" : null;
  if (!kind) return { ok: false, error: "اختار نوع الهدف: نجوم أو أيام التزام" };
  const target = Math.floor(Number(input.target));
  if (!Number.isFinite(target) || target < 1 || target > 1000) {
    return { ok: false, error: "الهدف لازم يكون رقم من 1 لـ 1000" };
  }
  return { ok: true, title, kind, target };
}

// ---------------------------------------------------------------- 7. تنبيه الغياب
/** Study days are Saturday..Thursday; Friday (5) is the family day off. */
export function isStudyDayKey(day: string): boolean {
  const d = new Date(`${day}T12:00:00Z`);
  return d.getUTCDay() !== 5;
}

export function addDayKey(day: string, delta: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

/**
 * Completed study days with no activity, counting back from yesterday
 * (today is not over yet, Friday never counts). Alert at >= 2.
 * `activeDays` = set of day keys with any activity. Stops at the first
 * active study day; capped lookback so a brand-new child is not flagged
 * forever — callers pass the child's creation day as `notBefore`.
 */
export function missedStudyDays(
  today: string,
  activeDays: ReadonlySet<string>,
  notBefore?: string | null
): number {
  let missed = 0;
  let day = addDayKey(today, -1);
  for (let i = 0; i < 60; i++) {
    if (notBefore && day < notBefore) break;
    if (isStudyDayKey(day)) {
      if (activeDays.has(day)) break;
      missed += 1;
    }
    day = addDayKey(day, -1);
  }
  return missed;
}

export const INACTIVITY_ALERT_DAYS = 2;

// ---------------------------------------------------------------- 8. العرض: ليلي + خط
export type ThemePref = "light" | "dark";
export type FontScalePref = "normal" | "large" | "xlarge";

export function parseThemePref(v: unknown): ThemePref {
  return v === "dark" ? "dark" : "light";
}
export function parseFontScalePref(v: unknown): FontScalePref {
  return v === "large" || v === "xlarge" ? v : "normal";
}
export function nextFontScale(v: FontScalePref): FontScalePref {
  return v === "normal" ? "large" : v === "large" ? "xlarge" : "normal";
}
export const FONT_SCALE_LABEL: Record<FontScalePref, string> = {
  normal: "خط عادي",
  large: "خط أكبر",
  xlarge: "خط كبير جداً",
};

// ---------------------------------------------------------------- 6. مثال من الحياة
export type ExampleLevel = 1 | 2;

/** Deterministic fallback built ONLY from the stored summary (no invention). */
export function fallbackLifeExample(
  content: {
    idea?: string;
    examples?: Array<{ problem?: string; steps?: string[]; answer?: string }>;
  } | null | undefined,
  level: ExampleLevel
): string {
  const ex = content?.examples?.find((e) => (e.problem || "").trim());
  if (ex) {
    const steps = (ex.steps || []).filter((s) => s.trim()).slice(0, level === 2 ? 2 : 4);
    const lines = [
      level === 2 ? "خلّينا ناخدها واحدة واحدة من مثال الدرس نفسه:" : "بص على مثال الدرس ده وتخيّله بيحصل قدامك في البيت أو الشارع:",
      (ex.problem || "").trim(),
      ...steps,
      ex.answer ? `وفي الآخر النتيجة: ${ex.answer.trim()}` : "",
    ].filter(Boolean);
    return lines.join("\n");
  }
  const idea = (content?.idea || "").trim();
  if (idea) {
    return level === 2
      ? `الفكرة كلها في جملة واحدة:\n${idea}`
      : `تخيّل الفكرة دي في يومك العادي:\n${idea}`;
  }
  return "";
}

export function buildLifeExamplePrompt(params: {
  lessonName: string;
  summaryText: string;
  level: ExampleLevel;
}): string {
  const simpler =
    params.level === 2
      ? "الطفل لسه مش فاهم، فبسّط أكتر بكتير: جمل قصيرة جداً وكلمات من كلام البيت اليومي، ومثال واحد بس."
      : "اشرح بمثال واحد من الحياة اليومية (البيت، السوق، اللعب، المدرسة).";
  return [
    "إنت رفيق، مساعد مذاكرة لطفل مصري. اكتب بالعربية باللهجة المصرية البسيطة.",
    `الدرس: ${params.lessonName}`,
    "ده ملخص الدرس المعتمد، وهو مصدرك الوحيد:",
    params.summaryText.slice(0, 6000),
    simpler,
    "قواعد صارمة: ما تخترعش أي معلومة أو رقم أو قاعدة مش موجودة في الملخص. المثال اليومي مجرد تشبيه لنفس فكرة الدرس. لو الملخص مفيهوش ما يكفي، اكتب بس إعادة صياغة أبسط للفكرة.",
    "الناتج: من 3 لـ 6 جمل قصيرة، من غير عناوين ولا قوائم ولا رموز.",
  ].join("\n");
}

export const MISTAKE_NOTEBOOK_DDL = `
  CREATE TABLE IF NOT EXISTS mistake_notebook (
    child_id TEXT NOT NULL,
    question_id TEXT NOT NULL,
    folder_id TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'open',
    wrong_count INTEGER NOT NULL DEFAULT 0,
    correct_streak INTEGER NOT NULL DEFAULT 0,
    last_wrong_at TEXT,
    last_correct_at TEXT,
    mastered_at TEXT,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (child_id, question_id)
  );
  CREATE INDEX IF NOT EXISTS idx_mistakes_child_status ON mistake_notebook(child_id, status);
`;
