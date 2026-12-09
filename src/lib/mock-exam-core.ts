import { parseGrade } from "./grades";

/**
 * Pure mock-exam (امتحان محاكاة) helpers: grade-based defaults and the
 * countdown/auto-submit rules. Kept free of DB imports so the client
 * runner, the server grading and the tests all share one definition.
 *
 * A mock exam is on-demand practice: nothing here schedules or notifies,
 * so Fridays stay free exactly like the rest of the app (no reminders).
 */

export interface MockExamDefaults {
  /** Default number of questions for the child's stage. */
  count: number;
  /** Default seconds allowed per question. */
  secondsPerQuestion: number;
  /** Arabic stage label shown next to the defaults ("" when unknown). */
  stageLabel: string;
}

const STAGE_LABELS: Record<string, string> = {
  kg: "رياض الأطفال",
  primary: "ابتدائي",
  prep: "إعدادي",
  secondary: "ثانوي",
  university: "جامعة",
};

/**
 * Sensible defaults by grade: younger children get fewer questions and
 * more time each (4th primary → 10 × 90s = 15 min), preparatory and up
 * get a fuller paper (2nd preparatory → 20 × 60s = 20 min).
 */
export function mockExamDefaultsForGrade(gradeLevel: string | null | undefined): MockExamDefaults {
  const stage = parseGrade(gradeLevel).option?.stage;
  switch (stage) {
    case "kg":
      return { count: 10, secondsPerQuestion: 90, stageLabel: STAGE_LABELS.kg };
    case "primary":
      return { count: 10, secondsPerQuestion: 90, stageLabel: STAGE_LABELS.primary };
    case "prep":
      return { count: 20, secondsPerQuestion: 60, stageLabel: STAGE_LABELS.prep };
    case "secondary":
      return { count: 20, secondsPerQuestion: 60, stageLabel: STAGE_LABELS.secondary };
    case "university":
      return { count: 20, secondsPerQuestion: 60, stageLabel: STAGE_LABELS.university };
    default:
      return { count: 10, secondsPerQuestion: 60, stageLabel: "" };
  }
}

export const MOCK_EXAM_SECONDS_OPTIONS = [45, 60, 90] as const;

/** Clamp a requested per-question budget to a sane exam range. */
export function clampSecondsPerQuestion(value: unknown, fallback = 60): number {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.max(30, Math.min(180, n));
}

/** Whole seconds left on the clock; never negative. */
export function mockExamSecondsLeft(startedAtIso: string, timeLimitSec: number, nowMs = Date.now()): number {
  const started = new Date(startedAtIso).getTime();
  if (!Number.isFinite(started)) return Math.max(0, timeLimitSec);
  const elapsed = Math.round((nowMs - started) / 1000);
  return Math.max(0, timeLimitSec - elapsed);
}

/** True once the countdown has reached zero — the runner auto-submits then. */
export function mockExamExpired(startedAtIso: string, timeLimitSec: number, nowMs = Date.now()): boolean {
  return mockExamSecondsLeft(startedAtIso, timeLimitSec, nowMs) <= 0;
}

/**
 * Client-side auto-submit decision for the countdown tick: submit exactly
 * once, when the remaining time first hits zero and no submit is in flight.
 */
export function shouldAutoSubmitMockExam(secondsLeft: number, alreadySent: boolean): boolean {
  return secondsLeft <= 0 && !alreadySent;
}

// ============================================================================ answer sheet (ورقة الإجابة)

export interface MockExamGrade {
  /** Arabic تقدير: ممتاز / جيد جداً / جيد / مقبول / يحتاج مراجعة. */
  label: string;
  /** Short encouraging line shown under the grade. */
  message: string;
  /** Colour key for the UI (hex, matching the report palette). */
  color: string;
}

/**
 * Final تقدير from the percentage. Bands follow the usual school scale:
 * 90+ ممتاز, 80+ جيد جداً, 70+ جيد, 60+ مقبول, below that يحتاج مراجعة
 * (kinder than ضعيف, and it tells the child what to do next).
 */
export function mockExamGrade(pct: number): MockExamGrade {
  const p = Number.isFinite(pct) ? Math.max(0, Math.min(100, pct)) : 0;
  if (p >= 90) return { label: "ممتاز", message: "ممتاز! إنت جاهز للامتحان 🌟", color: "#146B5E" };
  if (p >= 80) return { label: "جيد جداً", message: "جيد جداً! قربت من الممتاز، راجع الغلطات بس", color: "#146B5E" };
  if (p >= 70) return { label: "جيد", message: "جيد، ركّز على الوحدات الضعيفة وهتوصل للممتاز", color: "#9A6B16" };
  if (p >= 60) return { label: "مقبول", message: "مقبول، بس محتاج مراجعة أكتر قبل الامتحان", color: "#9A6B16" };
  return { label: "يحتاج مراجعة", message: "محتاج مراجعة، ابدأ بالوحدات الضعيفة وجرّب تاني", color: "#C93B3B" };
}

/** One graded question as stored in the exam report review. */
export interface AnswerSheetReviewItem {
  id: string;
  prompt: string;
  given: string;
  correct_answer: string;
  explanation_ar: string;
  unit_name: string;
  correct: boolean;
}

export type AnswerSheetStatus = "correct" | "wrong" | "blank";

export interface AnswerSheetRow extends AnswerSheetReviewItem {
  /** 1-based position in the paper. */
  number: number;
  status: AnswerSheetStatus;
  /** Marks earned for this question (each question is worth 1). */
  earned: number;
  /** Marks available for this question. */
  marks: number;
}

export interface AnswerSheet {
  rows: AnswerSheetRow[];
  /** Final mark: sum of the per-question marks. */
  score: number;
  /** Total marks available. */
  total: number;
  pct: number;
  grade: MockExamGrade;
  counts: { correct: number; wrong: number; blank: number };
  /** Per-unit marks, in first-appearance order. */
  units: Array<{ name: string; earned: number; marks: number; pct: number }>;
}

/**
 * Build the printable answer sheet from a finished exam's review.
 * Every question is worth 1 mark, so the final score is exactly the sum
 * of the per-question marks shown on the sheet — what the parent sees
 * per question always adds up to the headline grade. A blank answer is
 * its own status (ما جاوبتش), distinct from a wrong one.
 */
export function buildAnswerSheet(review: AnswerSheetReviewItem[]): AnswerSheet {
  const rows: AnswerSheetRow[] = (Array.isArray(review) ? review : []).map((item, i) => {
    const given = typeof item.given === "string" ? item.given : "";
    const status: AnswerSheetStatus = item.correct ? "correct" : given.trim() ? "wrong" : "blank";
    return {
      ...item,
      given,
      number: i + 1,
      status,
      earned: status === "correct" ? 1 : 0,
      marks: 1,
    };
  });
  const score = rows.reduce((s, r) => s + r.earned, 0);
  const total = rows.length;
  const pct = total ? Math.round((score / total) * 100) : 0;
  const unitMap = new Map<string, { name: string; earned: number; marks: number }>();
  for (const r of rows) {
    const name = r.unit_name || "عام";
    const u = unitMap.get(name) || { name, earned: 0, marks: 0 };
    u.earned += r.earned;
    u.marks += r.marks;
    unitMap.set(name, u);
  }
  return {
    rows,
    score,
    total,
    pct,
    grade: mockExamGrade(pct),
    counts: {
      correct: rows.filter((r) => r.status === "correct").length,
      wrong: rows.filter((r) => r.status === "wrong").length,
      blank: rows.filter((r) => r.status === "blank").length,
    },
    units: [...unitMap.values()].map((u) => ({
      ...u,
      pct: u.marks ? Math.round((u.earned / u.marks) * 100) : 0,
    })),
  };
}
