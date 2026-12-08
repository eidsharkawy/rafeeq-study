/** Pure daily-goal logic (phase 5): a parent picks XP points or a question count per child. */

export type DailyGoalType = "xp" | "questions";

export const DEFAULT_DAILY_GOAL_QUESTIONS = 20;

export function normalizeDailyGoalType(value: unknown): DailyGoalType {
  return value === "questions" ? "questions" : "xp";
}

/** XP goals: 10..300. Question goals: 5..200. Non-finite input falls back to the default. */
export function clampDailyGoal(type: DailyGoalType, value: number): number {
  const fallback = type === "questions" ? DEFAULT_DAILY_GOAL_QUESTIONS : 40;
  const n = Number.isFinite(value) ? Math.round(value) : fallback;
  return type === "questions" ? Math.min(200, Math.max(5, n)) : Math.min(300, Math.max(10, n));
}

export interface DailyGoalProgress {
  type: DailyGoalType;
  current: number;
  target: number;
  pct: number;
  remaining: number;
  reached: boolean;
  unitLabel: string;
}

export function dailyGoalProgress(input: {
  type: DailyGoalType;
  xpToday: number;
  questionsToday: number;
  xpGoal: number;
  questionsGoal: number;
}): DailyGoalProgress {
  const target = clampDailyGoal(
    input.type,
    input.type === "questions" ? input.questionsGoal : input.xpGoal
  );
  const current = Math.max(
    0,
    Math.floor(input.type === "questions" ? input.questionsToday : input.xpToday) || 0
  );
  return {
    type: input.type,
    current,
    target,
    pct: Math.min(100, Math.round((current / target) * 100)),
    remaining: Math.max(0, target - current),
    reached: current >= target,
    unitLabel: input.type === "questions" ? "سؤال" : "نقطة XP",
  };
}
