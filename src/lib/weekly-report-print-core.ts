/**
 * تقرير ولي أمر أسبوعي في صفحة واحدة (idea 8) — pure core, no DB.
 *
 * Condenses the existing weekly report (weekly-parent-report.ts) plus the
 * mistake notebook into a one-page A4 model: progress totals, weakest
 * subjects/units, top open mistakes, what was mastered, and next review.
 * Lists are capped here so the printed sheet stays one page per child.
 *
 * PDF method (explicit): a clean HTML print page — the parent prints or
 * "Save as PDF" from the browser. pdf-lib is NOT used: it has no Arabic
 * shaping/bidi and no embedded Arabic font in this repo, so server-made
 * PDFs would render disconnected/reversed Arabic. Browser print keeps
 * RTL shaping with the app fonts, same as certificates/worksheets.
 */

export const PRINT_SUBJECTS_MAX = 6;
export const PRINT_WEAK_UNITS_MAX = 3;
export const PRINT_MISTAKES_MAX = 5;
export const PRINT_REVIEW_MAX = 3;

export interface WeeklyReportLike {
  child: { id: string; name: string; avatar: string; gradeLevel: string };
  week: { from: string; to: string; label: string; isCurrent: boolean };
  totals: {
    minutes: number;
    sessions: number;
    activeDays: number;
    accuracy: number | null;
    previousMinutes: number;
    previousAccuracy: number | null;
  };
  daily: Array<{ day: string; weekday: string; minutes: number; sessions: number; future: boolean }>;
  subjects: Array<{
    key: string;
    name: string;
    minutes: number;
    sessions: number;
    accuracy: number | null;
    activeDays: number;
  }>;
  weakestUnits: Array<{ unit: string; subject: string; accuracy: number; questions: number }>;
  mastered: { words: number; cards: number; timesTables: number[] };
  recommendedReview: Array<{ text: string }>;
  digest: string;
}

export interface PrintMistake {
  subject: string;
  prompt: string;
  correctAnswer: string;
  wrongCount: number;
}

export interface OnePageReport {
  child: WeeklyReportLike["child"];
  weekLabel: string;
  isCurrentWeek: boolean;
  totals: WeeklyReportLike["totals"] & { minutesDelta: number; accuracyDelta: number | null };
  daily: WeeklyReportLike["daily"];
  /** Weakest first (accuracy asc, no-data last) so weakness is visible. */
  subjects: WeeklyReportLike["subjects"];
  weakestSubjects: Array<{ name: string; accuracy: number }>;
  weakestUnits: WeeklyReportLike["weakestUnits"];
  mistakes: PrintMistake[];
  mastered: WeeklyReportLike["mastered"];
  review: string[];
  digest: string;
  fileName: string;
}

function clip(text: string, max: number): string {
  const t = String(text || "").trim().replace(/\s+/g, " ");
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

export function buildOnePageReport(
  report: WeeklyReportLike,
  mistakes: PrintMistake[]
): OnePageReport {
  const subjects = [...report.subjects]
    .sort(
      (a, b) =>
        (a.accuracy ?? 101) - (b.accuracy ?? 101) || b.minutes - a.minutes
    )
    .slice(0, PRINT_SUBJECTS_MAX);
  const weakestSubjects = subjects
    .filter((s): s is typeof s & { accuracy: number } => s.accuracy !== null)
    .slice(0, 3)
    .map((s) => ({ name: s.name, accuracy: s.accuracy }));
  return {
    child: report.child,
    weekLabel: report.week.label,
    isCurrentWeek: report.week.isCurrent,
    totals: {
      ...report.totals,
      minutesDelta: report.totals.minutes - report.totals.previousMinutes,
      accuracyDelta:
        report.totals.accuracy === null || report.totals.previousAccuracy === null
          ? null
          : report.totals.accuracy - report.totals.previousAccuracy,
    },
    daily: report.daily,
    subjects,
    weakestSubjects,
    weakestUnits: report.weakestUnits.slice(0, PRINT_WEAK_UNITS_MAX),
    mistakes: [...mistakes]
      .sort((a, b) => b.wrongCount - a.wrongCount)
      .slice(0, PRINT_MISTAKES_MAX)
      .map((m) => ({
        subject: clip(m.subject, 40),
        prompt: clip(m.prompt, 110),
        correctAnswer: clip(m.correctAnswer, 80),
        wrongCount: m.wrongCount,
      })),
    mastered: report.mastered,
    review: report.recommendedReview.slice(0, PRINT_REVIEW_MAX).map((r) => clip(r.text, 160)),
    digest: report.digest,
    fileName: `تقرير-${report.child.name}-${report.week.from}`,
  };
}
