/**
 * شهادة إنجاز تلقائية (idea 4) — pure core, no DB.
 *
 * The existing certificates (unit / times table / final / badge) already
 * issue themselves lazily when listed; what was missing is (a) discovery —
 * the child/parent is told "a NEW certificate just appeared" without anyone
 * creating it by hand — and (b) goal certificates: a parent reward reached,
 * the weekly family-challenge win, and a week of daily goals. This core
 * defines those goal achievements and the new/seen decision.
 */

/** Certificates earned longer ago than this are baseline, not "new". */
export const NEW_CERT_WINDOW_DAYS = 14;
/** Daily-goal days (Sat..Thu) needed for the weekly-goal certificate. */
export const WEEKLY_GOAL_MIN_DAYS = 5;

export type AutoCertificateSource =
  | "unit"
  | "times_table"
  | "times_final"
  | "badge"
  | "parent_reward"
  | "family_week"
  | "weekly_goal";

export interface AutoAchievement {
  key: string;
  source: AutoCertificateSource;
  title: string;
  detail: string;
  emoji: string;
  earnedAt: string;
}

export function parentRewardAchievement(input: {
  rewardId: string;
  rewardTitle: string;
  earnedAt: string;
}): AutoAchievement {
  return {
    key: `parent-reward:${input.rewardId}`,
    source: "parent_reward",
    title: `تحقيق هدف «${input.rewardTitle.trim()}»`,
    detail: "وصل للهدف اللي ولي الأمر حدده وكسب المكافأة. 🎉",
    emoji: "🎁",
    earnedAt: input.earnedAt,
  };
}

export function familyWeekAchievement(input: {
  weekKey: string;
  score: number;
  earnedAt: string;
}): AutoAchievement {
  return {
    key: `family-week:${input.weekKey}`,
    source: "family_week",
    title: "بطل تحدي العيلة الأسبوعي",
    detail: `كسب تحدي العيلة بنتيجة ${input.score} من ١٠٠ بنقاط عادلة حسب سنه وصفه.`,
    emoji: "👑",
    earnedAt: input.earnedAt,
  };
}

export function weeklyGoalAchievement(input: {
  weekKey: string;
  goalDays: number;
  earnedAt: string;
}): AutoAchievement {
  return {
    key: `weekly-goal:${input.weekKey}`,
    source: "weekly_goal",
    title: "بطل الهدف اليومي",
    detail: `حقق هدفه اليومي في ${input.goalDays} أيام من أسبوع المذاكرة (السبت للخميس).`,
    emoji: "🎯",
    earnedAt: input.earnedAt,
  };
}

/**
 * Is a freshly discovered certificate "new" (worth celebrating) or baseline
 * history from before this feature existed? Recent earns celebrate; old
 * ones are recorded as already seen so the first sync never floods the
 * child with a dozen stale celebrations.
 */
export function isNewDiscovery(earnedAt: string, nowMs = Date.now()): boolean {
  const t = Date.parse(earnedAt || "");
  if (!Number.isFinite(t)) return false;
  return nowMs - t <= NEW_CERT_WINDOW_DAYS * 24 * 60 * 60 * 1000;
}

/** Share text for a certificate (Web Share / clipboard fallback). */
export function certificateShareText(childName: string, title: string): string {
  return `🏆 ${childName} كسب شهادة «${title}» في رفيق المذاكرة!`;
}
