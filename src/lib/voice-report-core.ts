import crypto from "node:crypto";
import type { ChildWeeklyReport } from "./weekly-parent-report";

/**
 * Voice parent report (تقرير صوتي لولي الأمر) — pure parts.
 *
 * Builds a concise spoken Arabic script (~1-2 minutes) from the real weekly
 * report + smart-dashboard weak points + finals-plan progress, derives the
 * cache key, and runs TTS providers in order with graceful fallback. No DB,
 * no network of its own: providers are injected, so every branch is testable.
 */

export const VOICE_REPORT_VERSION = 3; // v3: Phonon-only fingerprint, old fallback clips never replay
/** Edge neural voice already proven in production (summary-audio + /api/tts). */
export const VOICE_REPORT_EDGE_VOICE = "ar-EG-SalmaNeural";
export const VOICE_REPORT_EDGE_RATE = "-5%";
/** A real MP3 clip is never this small; anything below is a failed synth. */
export const MIN_AUDIO_BYTES = 400;

export interface VoiceReportExtras {
  /** Weak/forgotten words from the smart dashboard (word only, top first). */
  weakWords?: string[];
  /** Weakest multiplication tables, e.g. [7, 8]. */
  weakTables?: number[];
  /** Mock exams finished in the last 7 days (smart dashboard). */
  mockExams?: number;
  /** XP earned in the last 7 days (smart dashboard). */
  xp?: number;
  /** Finals revision plan progress; null/absent when the child has no plan. */
  finals?: { enabled: boolean; doneDays: number; totalDays: number; nextSubject?: string | null } | null;
}

function firstName(full: string): string {
  return (full || "").trim().split(/\s+/)[0] || "ابنك";
}

function joinAr(items: string[]): string {
  if (items.length <= 1) return items[0] || "";
  return `${items.slice(0, -1).join("، ")} و${items[items.length - 1]}`;
}

/**
 * Spoken script for one child's week. Digits stay as digits in the transcript;
 * the server converts it to simple Fusha (spoken-fusha layer) before synthesis
 * so numbers are pronounced as Fusha words. Empty weeks get an honest short script, never
 * invented activity.
 */
export function buildVoiceReportScript(report: ChildWeeklyReport, extras: VoiceReportExtras = {}): string {
  const name = firstName(report.child.name);
  const t = report.totals;
  const lines: string[] = [];
  lines.push(
    report.week.isCurrent
      ? `أهلاً بيك. ده التقرير الصوتي الأسبوعي عن ${name}.`
      : `أهلاً بيك. ده التقرير الصوتي عن ${name} في أسبوع سابق.`
  );

  const hasActivity = t.sessions > 0 || t.minutes > 0;
  if (!hasActivity) {
    lines.push(`الأسبوع ده مفيش مذاكرة مسجلة لـ${name} على رفيق.`);
    if (t.previousSessions > 0) {
      lines.push(`الأسبوع اللي قبله كان فيه ${t.previousSessions} جلسة مذاكرة، فالفرق واضح.`);
    }
    lines.push("جلسة قصيرة كل يوم، حتى لو عشر دقايق، هتفرق جداً في الاستمرارية.");
  } else {
    const acc = t.accuracy === null ? "" : `، ودقة إجاباته ${t.accuracy} في المية`;
    lines.push(
      `الأسبوع ده ${name} ذاكر ${t.minutes} دقيقة في ${t.sessions} جلسة، على ${t.activeDays} أيام${acc}.`
    );
    if (t.previousMinutes > 0) {
      const diff = t.minutes - t.previousMinutes;
      if (diff > 0) lines.push(`ده أكتر من الأسبوع اللي فات بـ${diff} دقيقة، استمرار كويس.`);
      else if (diff < 0) lines.push(`ده أقل من الأسبوع اللي فات بـ${Math.abs(diff)} دقيقة.`);
      else lines.push("ده نفس وقت مذاكرة الأسبوع اللي فات بالظبط.");
    }
    if (extras.xp && extras.xp > 0) lines.push(`وجمع ${extras.xp} نقطة خبرة الأسبوع ده.`);
    if (extras.mockExams && extras.mockExams > 0) {
      lines.push(`وخلّص ${extras.mockExams} امتحان محاكاة في آخر سبع أيام.`);
    }

    // Strengths: best-accuracy subjects with real volume.
    const strong = report.subjects
      .filter((s) => s.accuracy !== null && s.accuracy >= 80 && (s.total >= 4 || s.wordAttempts >= 4))
      .sort((a, b) => (b.accuracy ?? 0) - (a.accuracy ?? 0))
      .slice(0, 2);
    if (strong.length > 0) {
      lines.push(
        `أقوى حاجة عنده دلوقتي: ${strong.map((s) => `${s.name} بدقة ${s.accuracy} في المية`).join("، و")}.`
      );
    }
    const mastered: string[] = [];
    if (report.mastered.words > 0) mastered.push(`${report.mastered.words} كلمة`);
    if (report.mastered.cards > 0) mastered.push(`${report.mastered.cards} بطاقة`);
    if (report.mastered.timesTables.length > 0)
      mastered.push(`جدول ضرب ${joinAr(report.mastered.timesTables.map(String))}`);
    if (mastered.length > 0) lines.push(`وأتقن الأسبوع ده: ${joinAr(mastered)}.`);

    // Weak spots: weakest units first, then weak words / tables.
    const weakUnits = report.weakestUnits.filter((u) => u.weak).slice(0, 2);
    if (weakUnits.length > 0) {
      lines.push(
        `النقط اللي محتاجة تركيز: ${weakUnits
          .map((u) => `وحدة ${u.unit}${u.subject ? ` في ${u.subject}` : ""} ونتيجتها ${u.accuracy} في المية`)
          .join("، و")}.`
      );
    }
    const weakWords = (extras.weakWords || []).filter(Boolean).slice(0, 3);
    if (weakWords.length > 0) {
      lines.push(`وفيه كلمات بيغلط فيها وبتتنسي بسرعة، أهمها: ${joinAr(weakWords)}.`);
    }
    const weakTables = (extras.weakTables || []).filter((n) => Number.isFinite(n)).slice(0, 2);
    if (weakTables.length > 0) {
      lines.push(`وفي جدول الضرب، أضعف حاجة عنده جدول ${joinAr(weakTables.map(String))}.`);
    }
    if (report.studyPlan && report.studyPlan.planned > 0) {
      const sp = report.studyPlan;
      lines.push(
        `جدول المذاكرة: خلّص ${sp.done} من ${sp.planned} درس${sp.pct === null ? "" : `، يعني ${sp.pct} في المية`}.`
      );
    }
    if (report.parentQuizzes.length > 0) {
      const best = [...report.parentQuizzes].sort((a, b) => b.pct - a.pct)[0];
      lines.push(
        `وفي اختبارات ولي الأمر خلّص ${report.parentQuizzes.length} اختبار، وأحسن نتيجة ${best.pct} في المية في ${best.title}.`
      );
    }
  }

  if (extras.finals && extras.finals.enabled && extras.finals.totalDays > 0) {
    const f = extras.finals;
    const next = f.nextSubject ? `، والجاي في الخطة: ${f.nextSubject}` : "";
    lines.push(`خطة مراجعة النهائي: خلّص ${f.doneDays} من ${f.totalDays} يوم${next}.`);
  }

  const review = report.recommendedReview.slice(0, 2).map((r) => r.text.replace(/٪/g, " في المية"));
  if (review.length > 0 && hasActivity) {
    lines.push(`الخطوة الجاية المقترحة: ${review.join(" ")}`);
  }
  lines.push(`ده ملخص أسبوع ${name}. بالتوفيق إن شاء الله.`);
  return lines.join(" ");
}

/**
 * Cache identity: same child + same week + same script text (data hash) +
 * same voice version => same audio file, replayed for free. Any data change
 * that changes the script produces a new key; stale keys stay harmless.
 */
export function voiceReportCacheKey(childId: string, weekFrom: string, script: string): string {
  return crypto
    .createHash("sha256")
    .update(`voice-report:v${VOICE_REPORT_VERSION}:phonon:${childId}:${weekFrom}:${script}`)
    .digest("hex")
    .slice(0, 40);
}

/** Ownership decision, pure: a parent may hear only their own child's report. */
export function parentMayHearChildReport(
  parentId: string | null | undefined,
  childOwnerParentId: string | null | undefined
): boolean {
  return Boolean(parentId && childOwnerParentId && parentId === childOwnerParentId);
}

export interface TtsProvider {
  name: string;
  synthesize: (speechText: string) => Promise<Buffer | null>;
}

/**
 * Try providers in order; a throw, null, or too-small buffer moves to the
 * next. Returns null when every provider fails — caller must surface an
 * honest error, never fake audio.
 */
export async function synthesizeWithFallback(
  speechText: string,
  providers: TtsProvider[]
): Promise<{ buffer: Buffer; provider: string } | null> {
  for (const p of providers) {
    try {
      const buffer = await p.synthesize(speechText);
      if (buffer && buffer.length >= MIN_AUDIO_BYTES) return { buffer, provider: p.name };
    } catch {
      // fall through to the next provider
    }
  }
  return null;
}
