import { computeStreak, getDb, getRecentMistakes, getWeakWords } from "./db";
import { dayKey, dayKeyDaysAgo } from "./dates";
import { BADGES } from "./gamification";
import { getKgWeeklyStats } from "./kg";
import { getScienceLabWeeklyStats } from "./science-lab";

interface PeriodStats {
  from: string;
  to: string;
  studyMinutes: number;
  sessions: number;
  quizScore: number;
  quizTotal: number;
  quizAccuracy: number | null;
  wordAttempts: number;
  wordCorrect: number;
  wordAccuracy: number | null;
  wordsPracticed: number;
  wordsLearned: number;
  xp: number;
  activeDays: number;
}

/** Riyadh day "YYYY-MM-DD" -> ISO instant of that day's start (UTC+3, no DST). */
function dayStartIso(day: string): string {
  return new Date(`${day}T00:00:00+03:00`).toISOString();
}

function nextDay(day: string): string {
  return dayKey(Date.parse(`${day}T12:00:00+03:00`) + 24 * 60 * 60 * 1000);
}

function periodStats(childId: string, from: string, to: string): PeriodStats {
  const db = getDb();
  const startIso = dayStartIso(from);
  const endIso = dayStartIso(nextDay(to));

  const s = db
    .prepare(
      `SELECT COUNT(*) AS sessions, COALESCE(SUM(duration_sec), 0) AS secs,
              COALESCE(SUM(score), 0) AS score, COALESCE(SUM(total), 0) AS total
       FROM practice_sessions WHERE child_id = ? AND created_at >= ? AND created_at < ?`
    )
    .get(childId, startIso, endIso) as { sessions: number; secs: number; score: number; total: number };

  const a = db
    .prepare(
      `SELECT COUNT(*) AS attempts, COALESCE(SUM(correct), 0) AS correct, COUNT(DISTINCT word_id) AS words,
              COUNT(DISTINCT CASE WHEN mastery_before < 3 AND mastery_after >= 3 THEN word_id END) AS learned
       FROM word_attempts WHERE child_id = ? AND day >= ? AND day <= ?`
    )
    .get(childId, from, to) as { attempts: number; correct: number; words: number; learned: number };

  const x = db
    .prepare("SELECT COALESCE(SUM(xp), 0) AS xp FROM xp_events WHERE child_id = ? AND day >= ? AND day <= ?")
    .get(childId, from, to) as { xp: number };

  const days = new Set<string>();
  for (const r of db
    .prepare("SELECT DISTINCT day FROM word_attempts WHERE child_id = ? AND day >= ? AND day <= ?")
    .all(childId, from, to) as Array<{ day: string }>)
    days.add(r.day);
  for (const r of db
    .prepare("SELECT created_at FROM practice_sessions WHERE child_id = ? AND created_at >= ? AND created_at < ?")
    .all(childId, startIso, endIso) as Array<{ created_at: string }>)
    days.add(dayKey(Date.parse(r.created_at)));

  const quizTotal = Number(s.total || 0);
  const wordAttempts = Number(a.attempts || 0);
  return {
    from,
    to,
    studyMinutes: Math.round(Number(s.secs || 0) / 60),
    sessions: Number(s.sessions || 0),
    quizScore: Number(s.score || 0),
    quizTotal,
    quizAccuracy: quizTotal > 0 ? Math.round((Number(s.score) / quizTotal) * 100) : null,
    wordAttempts,
    wordCorrect: Number(a.correct || 0),
    wordAccuracy: wordAttempts > 0 ? Math.round((Number(a.correct) / wordAttempts) * 100) : null,
    wordsPracticed: Number(a.words || 0),
    wordsLearned: Number(a.learned || 0),
    xp: Number(x.xp || 0),
    activeDays: days.size,
  };
}

export function getWeeklyReport(childId: string) {
  const db = getDb();
  const thisFrom = dayKeyDaysAgo(6);
  const thisTo = dayKey();
  const prevFrom = dayKeyDaysAgo(13);
  const prevTo = dayKeyDaysAgo(7);

  const daily: Array<{ day: string; minutes: number; attempts: number; xp: number }> = [];
  for (let i = 6; i >= 0; i--) {
    const d = dayKeyDaysAgo(i);
    const p = periodStats(childId, d, d);
    daily.push({ day: d, minutes: p.studyMinutes, attempts: p.wordAttempts, xp: p.xp });
  }

  const modes = db
    .prepare(
      `SELECT mode, COUNT(*) AS sessions, COALESCE(SUM(score), 0) AS score, COALESCE(SUM(total), 0) AS total,
              COALESCE(SUM(duration_sec), 0) AS secs
       FROM practice_sessions WHERE child_id = ? AND created_at >= ? AND created_at < ?
       GROUP BY mode ORDER BY sessions DESC`
    )
    .all(childId, dayStartIso(thisFrom), dayStartIso(nextDay(thisTo))) as Array<{
    mode: string;
    sessions: number;
    score: number;
    total: number;
    secs: number;
  }>;

  const badgeRows = db
    .prepare(
      "SELECT code, earned_at FROM child_rewards WHERE child_id = ? AND kind = 'badge' AND earned_at >= ? ORDER BY earned_at"
    )
    .all(childId, dayStartIso(thisFrom)) as Array<{ code: string; earned_at: string }>;
  const goalDays = db
    .prepare("SELECT COUNT(*) AS n FROM child_rewards WHERE child_id = ? AND kind = 'goal' AND day >= ?")
    .get(childId, thisFrom) as { n: number };

  const streak = computeStreak(childId);
  const mistakes = getRecentMistakes(childId, 7, 12).map((w) => ({
    word: w.word,
    meaning_ar: w.meaning_ar,
    emoji: w.emoji,
    wrong: Number(w.recent_wrong || 0),
    attempts: Number(w.recent_attempts || 0),
  }));
  const weak = getWeakWords(12, childId).map((w) => ({
    word: w.word,
    meaning_ar: w.meaning_ar,
    emoji: w.emoji,
    mastery_level: w.mastery_level,
    wrong_count: w.wrong_count,
  }));

  const startIso = dayStartIso(thisFrom);
  const endIso = dayStartIso(nextDay(thisTo));

  return {
    generatedAt: new Date().toISOString(),
    current: periodStats(childId, thisFrom, thisTo),
    previous: periodStats(childId, prevFrom, prevTo),
    daily,
    modes: modes.map((m) => ({
      mode: m.mode,
      sessions: Number(m.sessions),
      accuracy: Number(m.total) > 0 ? Math.round((Number(m.score) / Number(m.total)) * 100) : null,
      minutes: Math.round(Number(m.secs) / 60),
    })),
    streak: streak.current,
    bestStreak: streak.best,
    goalDays: Number(goalDays.n || 0),
    newBadges: badgeRows
      .map((b) => BADGES.find((d) => d.code === b.code))
      .filter((b): b is (typeof BADGES)[number] => Boolean(b)),
    mistakes,
    weakWords: weak,
    kg: getKgWeeklyStats(childId, startIso, endIso),
    scienceLab: getScienceLabWeeklyStats(childId, startIso, endIso),
  };
}

export type WeeklyReport = ReturnType<typeof getWeeklyReport>;
