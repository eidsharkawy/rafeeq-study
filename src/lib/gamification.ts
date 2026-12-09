import { computeStreak, getChildById, getDb } from "./db";
import { isTimesTablesGrade } from "./grades";
import { dayKey, dayKeyDaysAgo } from "./dates";
import {
  clampDailyGoal,
  dailyGoalProgress,
  normalizeDailyGoalType,
  type DailyGoalType,
} from "./daily-goal";

export const DEFAULT_DAILY_GOAL_XP = 40;
const WORD_XP_DAILY_CAP = 300;
const SESSION_XP_DAILY_CAP = 300;

export interface BadgeDef {
  code: string;
  title: string;
  desc: string;
  emoji: string;
}

export const BADGES: BadgeDef[] = [
  { code: "first_steps", title: "أول خطوة", desc: "أول نشاط في التطبيق", emoji: "👣" },
  { code: "words_10", title: "١٠ كلمات", desc: "أتقنت ١٠ كلمات", emoji: "📗" },
  { code: "words_50", title: "٥٠ كلمة", desc: "أتقنت ٥٠ كلمة", emoji: "📚" },
  { code: "streak_3", title: "٣ أيام ورا بعض", desc: "ذاكرت ٣ أيام متتالية", emoji: "🔥" },
  { code: "streak_7", title: "أسبوع كامل", desc: "ذاكرت ٧ أيام متتالية", emoji: "🏆" },
  { code: "perfect_quiz", title: "العلامة الكاملة", desc: "كل الإجابات صح في تدريب (٥ أسئلة أو أكثر)", emoji: "💯" },
  { code: "speaker", title: "المتحدث", desc: "نطقت ١٠ كلمات صح", emoji: "🎤" },
  { code: "dictation_star", title: "نجم الإملاء", desc: "كتبت ٢٠ كلمة صح في الإملاء", emoji: "✍️" },
  { code: "xp_500", title: "٥٠٠ نقطة", desc: "جمعت ٥٠٠ نقطة خبرة", emoji: "⭐" },
  { code: "daily_review_7", title: "مراجع منتظم", desc: "خلصت مراجعة اليوم ٧ مرات", emoji: "🗓️" },
  { code: "exam_ace", title: "نجم الامتحانات", desc: "جبت ٩٠٪ أو أكثر في امتحان تجريبي (١٠ أسئلة أو أكثر)", emoji: "📝" },
  { code: "challenger", title: "المتحدي", desc: "شاركت في أول تحدي بين الإخوات", emoji: "⚔️" },
  { code: "challenge_winner", title: "بطل التحدي", desc: "كسبت تحدي اليوم في العيلة", emoji: "👑" },
  { code: "times_master", title: "حافظ جدول الضرب", desc: "أتقنت كل جداول الضرب من ٢ لـ ١٢ ونجحت في الاختبار الشامل", emoji: "✖️" },
];

export interface RewardRow {
  id: number;
  kind: "badge" | "goal";
  code: string;
  day: string;
  earned_at: string;
}

function sumXp(childId: string, where = "", ...args: (string | number)[]): number {
  const row = getDb()
    .prepare(`SELECT COALESCE(SUM(xp), 0) AS n FROM xp_events WHERE child_id = ? ${where}`)
    .get(childId, ...args) as { n: number };
  return Number(row.n || 0);
}

export function getDailyGoal(childId: string): number {
  const row = getDb().prepare("SELECT daily_goal_xp FROM children WHERE id = ?").get(childId) as
    | { daily_goal_xp: number }
    | undefined;
  return Math.max(10, Number(row?.daily_goal_xp || DEFAULT_DAILY_GOAL_XP));
}

export function setDailyGoal(childId: string, goal: number): number {
  const value = Math.min(300, Math.max(10, Math.round(goal)));
  getDb().prepare("UPDATE children SET daily_goal_xp = ? WHERE id = ?").run(value, childId);
  return value;
}

export interface DailyGoalConfig {
  type: DailyGoalType;
  xpGoal: number;
  questionsGoal: number;
}

export function getDailyGoalConfig(childId: string): DailyGoalConfig {
  const row = getDb()
    .prepare("SELECT daily_goal_xp, daily_goal_type, daily_goal_questions FROM children WHERE id = ?")
    .get(childId) as
    | { daily_goal_xp: number; daily_goal_type: string; daily_goal_questions: number }
    | undefined;
  return {
    type: normalizeDailyGoalType(row?.daily_goal_type),
    xpGoal: clampDailyGoal("xp", Number(row?.daily_goal_xp || DEFAULT_DAILY_GOAL_XP)),
    questionsGoal: clampDailyGoal("questions", Number(row?.daily_goal_questions || 20)),
  };
}

/** Parent sets the goal kind (XP or questions) and its value; the other value is kept. */
export function setDailyGoalConfig(
  childId: string,
  type: DailyGoalType,
  value: number
): DailyGoalConfig {
  const clamped = clampDailyGoal(type, value);
  if (type === "questions") {
    getDb()
      .prepare("UPDATE children SET daily_goal_type = 'questions', daily_goal_questions = ? WHERE id = ?")
      .run(clamped, childId);
  } else {
    getDb()
      .prepare("UPDATE children SET daily_goal_type = 'xp', daily_goal_xp = ? WHERE id = ?")
      .run(clamped, childId);
  }
  return getDailyGoalConfig(childId);
}

/**
 * Questions finished today (Riyadh day): the totals of today's practice
 * sessions — quizzes, exams, reviews and word games all record a session,
 * so this is real finished activity without double-counting word attempts.
 */
export function questionsToday(childId: string): number {
  const startIso = new Date(`${dayKey()}T00:00:00+03:00`).toISOString();
  const row = getDb()
    .prepare(
      "SELECT COALESCE(SUM(total), 0) AS n FROM practice_sessions WHERE child_id = ? AND created_at >= ?"
    )
    .get(childId, startIso) as { n: number };
  return Number(row.n || 0);
}

function insertXp(childId: string, kind: string, xp: number, ref: string) {
  if (xp <= 0) return;
  const now = Date.now();
  getDb()
    .prepare("INSERT INTO xp_events (child_id, kind, xp, ref, day, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(childId, kind, xp, ref.slice(0, 80), dayKey(now), new Date(now).toISOString());
}

/** XP for a single word answer. Daily-capped so repeated tapping can't farm points. */
export function awardWordXp(childId: string, wordId: string, correct: boolean, mode: string) {
  const today = dayKey();
  const earned = sumXp(childId, "AND day = ? AND kind = 'word'", today);
  if (earned >= WORD_XP_DAILY_CAP) return;
  const strongMode = mode === "dictation" || mode === "pronunciation";
  const xp = correct ? (strongMode ? 3 : 2) : 0;
  insertXp(childId, "word", Math.min(xp, WORD_XP_DAILY_CAP - earned), wordId);
  evaluateRewards(childId);
}

/** XP for finishing a practice session; returns how much was granted. */
export function awardSessionXp(childId: string, sessionId: string, score: number, total: number): number {
  const today = dayKey();
  const earned = sumXp(childId, "AND day = ? AND kind = 'session'", today);
  let xp = total > 0 ? 10 : 0;
  if (total > 0 && score / total >= 0.9) xp += 5;
  xp = Math.min(xp, Math.max(0, SESSION_XP_DAILY_CAP - earned));
  insertXp(childId, "session", xp, sessionId);
  if (total >= 5 && score >= total) grant(childId, "badge", "perfect_quiz", "");
  evaluateRewards(childId);
  return xp;
}

/**
 * مكافأة هزيمة الشرير في «معركة رفيق والشرير»: مرة واحدة لكل مجموعة
 * أسئلة في اليوم (نفس setKey لا تتكرر حتى مع إعادة التحميل)،
 * وبسقف يومي حتى لا تُستغل بتكرار مجموعات كتير.
 */
export function awardBattleXp(
  childId: string,
  setKey: string,
  xp: number
): { xp: number; already: boolean } {
  const ref = setKey.slice(0, 80);
  const existing = getDb()
    .prepare("SELECT id FROM xp_events WHERE child_id = ? AND kind = 'battle' AND ref = ? AND day = ?")
    .get(childId, ref, dayKey()) as { id: number } | undefined;
  if (existing) return { xp: 0, already: true };
  const granted = awardActivityXp(childId, "battle", xp, ref, 90);
  return { xp: granted, already: granted === 0 };
}

/** XP for a learning activity (review, exam, challenge), capped per kind per day. Returns granted XP. */
export function awardActivityXp(childId: string, kind: string, xp: number, ref: string, dailyCap = 150): number {
  const earned = sumXp(childId, "AND day = ? AND kind = ?", dayKey(), kind);
  const granted = Math.max(0, Math.min(Math.round(xp), dailyCap - earned));
  insertXp(childId, kind, granted, ref);
  evaluateRewards(childId);
  return granted;
}

function grant(childId: string, kind: "badge" | "goal", code: string, day: string) {
  getDb()
    .prepare(
      "INSERT OR IGNORE INTO child_rewards (child_id, kind, code, day, earned_at) VALUES (?, ?, ?, ?, ?)"
    )
    .run(childId, kind, code, day, new Date().toISOString());
}

export function grantBadge(childId: string, code: string) {
  grant(childId, "badge", code, "");
}

function countCorrectAttempts(childId: string, mode: string): number {
  const row = getDb()
    .prepare("SELECT COUNT(*) AS n FROM word_attempts WHERE child_id = ? AND mode = ? AND correct = 1")
    .get(childId, mode) as { n: number };
  return Number(row.n || 0);
}

function countMasteredWords(childId: string): number {
  const row = getDb()
    .prepare(
      "SELECT COUNT(*) AS n FROM word_progress WHERE child_id = ? AND mastery_level >= 3"
    )
    .get(childId) as { n: number };
  return Number(row.n || 0);
}

export function evaluateRewards(childId: string) {
  const total = sumXp(childId);
  if (total > 0) grant(childId, "badge", "first_steps", "");
  if (total >= 500) grant(childId, "badge", "xp_500", "");
  const mastered = countMasteredWords(childId);
  if (mastered >= 10) grant(childId, "badge", "words_10", "");
  if (mastered >= 50) grant(childId, "badge", "words_50", "");
  const streak = computeStreak(childId).current;
  if (streak >= 3) grant(childId, "badge", "streak_3", "");
  if (streak >= 7) grant(childId, "badge", "streak_7", "");
  if (countCorrectAttempts(childId, "pronunciation") >= 10) grant(childId, "badge", "speaker", "");
  if (countCorrectAttempts(childId, "dictation") >= 20) grant(childId, "badge", "dictation_star", "");
  const today = dayKey();
  const cfg = getDailyGoalConfig(childId);
  const progress = dailyGoalProgress({
    type: cfg.type,
    xpToday: sumXp(childId, "AND day = ?", today),
    questionsToday: cfg.type === "questions" ? questionsToday(childId) : 0,
    xpGoal: cfg.xpGoal,
    questionsGoal: cfg.questionsGoal,
  });
  if (progress.reached) grant(childId, "goal", "daily_goal", today);
}

export function getUnseenRewards(childId: string): RewardRow[] {
  return getDb()
    .prepare(
      "SELECT id, kind, code, day, earned_at FROM child_rewards WHERE child_id = ? AND seen = 0 ORDER BY id ASC LIMIT 10"
    )
    .all(childId) as unknown as RewardRow[];
}

export function markRewardsSeen(childId: string) {
  getDb().prepare("UPDATE child_rewards SET seen = 1 WHERE child_id = ? AND seen = 0").run(childId);
}

export function getGamificationSummary(childId: string) {
  const db = getDb();
  const today = dayKey();
  const xpTotal = sumXp(childId);
  const xpToday = sumXp(childId, "AND day = ?", today);
  const goal = getDailyGoal(childId);
  const goalCfg = getDailyGoalConfig(childId);
  const qToday = questionsToday(childId);
  const goalProgress = dailyGoalProgress({
    type: goalCfg.type,
    xpToday,
    questionsToday: qToday,
    xpGoal: goalCfg.xpGoal,
    questionsGoal: goalCfg.questionsGoal,
  });
  const streak = computeStreak(childId);
  const earned = db
    .prepare("SELECT code, MIN(earned_at) AS earned_at FROM child_rewards WHERE child_id = ? AND kind = 'badge' GROUP BY code")
    .all(childId) as Array<{ code: string; earned_at: string }>;
  const earnedMap = new Map(earned.map((e) => [e.code, e.earned_at]));
  const goalDays = db
    .prepare("SELECT COUNT(*) AS n FROM child_rewards WHERE child_id = ? AND kind = 'goal' AND day >= ?")
    .get(childId, dayKeyDaysAgo(6)) as { n: number };
  const last7 = db
    .prepare("SELECT day, SUM(xp) AS xp FROM xp_events WHERE child_id = ? AND day >= ? GROUP BY day ORDER BY day")
    .all(childId, dayKeyDaysAgo(6)) as Array<{ day: string; xp: number }>;
  const level = Math.floor(xpTotal / 100) + 1;

  return {
    xpTotal,
    xpToday,
    level,
    levelProgress: xpTotal % 100,
    dailyGoal: goal,
    dailyGoalType: goalCfg.type,
    dailyGoalQuestions: goalCfg.questionsGoal,
    questionsToday: qToday,
    goalCurrent: goalProgress.current,
    goalTarget: goalProgress.target,
    goalPct: goalProgress.pct,
    goalRemaining: goalProgress.remaining,
    goalUnitLabel: goalProgress.unitLabel,
    goalReachedToday: goalProgress.reached,
    goalDaysLast7: Number(goalDays.n || 0),
    streak: streak.current,
    bestStreak: streak.best,
    activeToday: streak.activeToday,
    last7: last7.map((r) => ({ day: r.day, xp: Number(r.xp || 0) })),
    badges: BADGES.filter(
      (b) => b.code !== "times_master" || earnedMap.has(b.code) || isTimesTablesGrade(getChildById(childId)?.grade_level)
    ).map((b) => ({ ...b, earned: earnedMap.has(b.code), earned_at: earnedMap.get(b.code) || null })),
  };
}

export type GamificationSummary = ReturnType<typeof getGamificationSummary>;
