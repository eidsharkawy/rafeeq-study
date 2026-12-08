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
