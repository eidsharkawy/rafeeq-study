import fs from "node:fs";
import path from "node:path";
import { contentOwnerIdsForChild, getDb } from "./db";
import { dayKey } from "./dates";
import { awardActivityXp } from "./gamification";
import { isRightAnswer } from "./learn-shared";
import {
  sanitizePerfMessage,
  sanitizeRoute,
  summarizePerfEvents,
  type PerfEventRow,
  type PerfSummary,
} from "./perf-core";
import {
  buildExamTomorrowPlan,
  buildMonthCompare,
  challengeUnlocked,
  monthBounds,
  pickChallengeQuestions,
  type ExamTomorrowStep,
  type MonthCompareRow,
  type MonthStats,
  type WeakPoint,
} from "./perf-ideas-core";
import { getStory, scoreStoryAnswers } from "./stories-core";

/**
 * Server side of the perf+ideas batch. Additive only: two new tables
 * (perf_events, story_reads) created lazily; nothing existing is altered.
 */

export const PERF_IDEAS_DDL = `
  CREATE TABLE IF NOT EXISTS perf_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL CHECK(kind IN ('slow','error')),
    route TEXT NOT NULL,
    ms INTEGER NOT NULL DEFAULT 0,
    message TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_perf_events_created ON perf_events(created_at DESC);
  CREATE TABLE IF NOT EXISTS story_reads (
    child_id TEXT NOT NULL,
    story_id TEXT NOT NULL,
    correct INTEGER NOT NULL DEFAULT 0,
    total INTEGER NOT NULL DEFAULT 0,
    day TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (child_id, story_id, day)
  );
`;

let schemaReady = false;
export function ensurePerfIdeasSchema() {
  if (schemaReady) return;
  getDb().exec(PERF_IDEAS_DDL);
  schemaReady = true;
}
function db() {
  ensurePerfIdeasSchema();
  return getDb();
}

/* ---------------- perf monitoring ---------------- */

export function recordPerfEvent(kind: "slow" | "error", route: string, ms: number, message: string) {
  db()
    .prepare("INSERT INTO perf_events (kind, route, ms, message, created_at) VALUES (?, ?, ?, ?, ?)")
    .run(kind, sanitizeRoute(route), Math.max(0, Math.min(120000, Math.round(ms || 0))), sanitizePerfMessage(message), new Date().toISOString());
  // Keep the table tiny: drop events older than 30 days (monitoring data only).
  db().prepare("DELETE FROM perf_events WHERE created_at < datetime('now', '-30 days')").run();
}

export function perfSummaryLastDays(days = 7): PerfSummary {
  const rows = db()
    .prepare(
      `SELECT kind, route, ms, message, created_at FROM perf_events
       WHERE created_at >= datetime('now', ?) ORDER BY created_at DESC LIMIT 500`
    )
    .all(`-${days} days`) as unknown as PerfEventRow[];
  return summarizePerfEvents(rows);
}

/* ---------------- backup status (no secrets, presence only) ---------------- */

export interface BackupStatus {
  /** ISO time of the newest local auto backup, or null. */
  lastLocalBackupAt: string | null;
  lastLocalBackupName: string | null;
  /** True only when an uncommented BACKUP_REMOTE line exists in the env file. */
  remoteConfigured: boolean;
  envFilePresent: boolean;
}

export function backupStatus(
  backupDir = process.env.BACKUP_DIR || "/opt/backups/rafeeq/auto",
  envFile = process.env.BACKUP_ENV_FILE || "/etc/rafeeq-backup.env"
): BackupStatus {
  let lastLocalBackupAt: string | null = null;
  let lastLocalBackupName: string | null = null;
  try {
    const files = fs
      .readdirSync(backupDir)
      .filter((f) => f.endsWith(".db.gz"))
      .map((f) => ({ f, mtime: fs.statSync(path.join(backupDir, f)).mtime }))
      .sort((a, b) => b.mtime.getTime() - a.mtime.getTime());
    if (files[0]) {
      lastLocalBackupAt = files[0].mtime.toISOString();
      lastLocalBackupName = files[0].f;
    }
  } catch {
    /* dir may not exist in dev — reported as no backup yet */
  }
  let envFilePresent = false;
  let remoteConfigured = false;
  try {
    const text = fs.readFileSync(envFile, "utf8");
    envFilePresent = true;
    // Presence check only — the value (host/path) is never returned or logged.
    remoteConfigured = /^\s*BACKUP_REMOTE\s*=\s*\S+/m.test(text);
  } catch {
    /* no env file */
  }
  return { lastLocalBackupAt, lastLocalBackupName, remoteConfigured, envFilePresent };
}

/* ---------------- exam tomorrow ---------------- */

export interface ExamTomorrowData {
  exam: { subjectName: string; examDate: string; daysLeft: number } | null;
  steps: ExamTomorrowStep[];
  totalMinutes: number;
}

export function examTomorrowData(childId: string): ExamTomorrowData {
  const d = db();
  const today = dayKey();
  let exam: ExamTomorrowData["exam"] = null;
  try {
    const row = d
      .prepare(
        `SELECT subject_name, exam_date FROM exam_study_plans
         WHERE child_id = ? AND enabled = 1 AND exam_date >= ? ORDER BY exam_date ASC LIMIT 1`
      )
      .get(childId, today) as { subject_name: string; exam_date: string } | undefined;
    if (row) {
      const daysLeft = Math.round(
        (Date.parse(`${row.exam_date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000
      );
      exam = { subjectName: row.subject_name, examDate: row.exam_date, daysLeft };
    }
  } catch {
    /* exam plan table may not exist yet for a fresh child */
  }

  const points: WeakPoint[] = [];
  // Open mistakes, grouped by subject folder.
  try {
    const mistakes = d
      .prepare(
        `SELECT COALESCE(NULLIF(f.name, ''), 'دفتر الأخطاء') AS subject,
                COUNT(*) AS n, COALESCE(SUM(m.wrong_count), 0) AS wrongs
         FROM mistake_notebook m LEFT JOIN folders f ON f.id = m.folder_id
         WHERE m.child_id = ? AND m.status = 'open'
         GROUP BY subject ORDER BY wrongs DESC LIMIT 6`
      )
      .all(childId) as Array<{ subject: string; n: number; wrongs: number }>;
    for (const m of mistakes) {
      points.push({
        kind: "mistake",
        subject: m.subject,
        title: `أخطاء ${m.subject} (${m.n} سؤال)`,
        weakness: 10 + m.wrongs,
        href: "/mistakes",
      });
    }
  } catch {
    /* mistake notebook may not exist yet */
  }
  // Weakest words (low mastery, more wrong than right).
  const weakWords = d
    .prepare(
      `SELECT COUNT(*) AS n FROM word_progress
       WHERE child_id = ? AND (mastery_level <= 1 OR wrong_count > correct_count)`
    )
    .get(childId) as { n: number };
  if (weakWords.n > 0) {
    points.push({
      kind: "word",
      subject: "كلمات إنجليزية",
      title: `كلمات ضعيفة (${weakWords.n} كلمة)`,
      weakness: 8 + Math.min(20, weakWords.n),
      href: "/weak-words",
    });
  }
  // Units with the most weak words.
  const owners = contentOwnerIdsForChild(childId);
  const units = d
    .prepare(
      `SELECT f.name AS subject, f.id AS folder_id,
              SUM(CASE WHEN COALESCE(wp.mastery_level,0) <= 1 THEN 1 ELSE 0 END) AS weak,
              COUNT(*) AS total
       FROM vocab_words vw
       JOIN folders f ON f.id = vw.folder_id
       LEFT JOIN word_progress wp ON wp.word_id = vw.id AND wp.child_id = ?
       WHERE f.child_id IN (${owners.map(() => "?").join(",")})
       GROUP BY f.id HAVING total >= 5 AND weak >= 3
       ORDER BY weak DESC LIMIT 6`
    )
    .all(childId, ...owners) as Array<{ subject: string; folder_id: string; weak: number; total: number }>;
  for (const u of units) {
    points.push({
      kind: "unit",
      subject: u.subject,
      title: `وحدة ${u.subject} (${u.weak} كلمة ضعيفة)`,
      weakness: 5 + u.weak,
      href: `/folder/${u.folder_id}`,
    });
  }

  const steps = buildExamTomorrowPlan(points, exam?.subjectName || "");
  return { exam, steps, totalMinutes: steps.reduce((s, x) => s + x.minutes, 0) };
}

/* ---------------- month vs month ---------------- */

function monthStats(childId: string, from: string, to: string | null): MonthStats {
  const d = db();
  const xp = d
    .prepare(
      `SELECT COALESCE(SUM(xp),0) AS xp, COUNT(DISTINCT day) AS days FROM xp_events
       WHERE child_id = ? AND day >= ? ${to ? "AND day < ?" : ""}`
    )
    .get(...(to ? [childId, from, to] : [childId, from])) as { xp: number; days: number };
  const att = d
    .prepare(
      `SELECT COUNT(*) AS attempts, COALESCE(SUM(correct),0) AS correct FROM word_attempts
       WHERE child_id = ? AND day >= ? ${to ? "AND day < ?" : ""}`
    )
    .get(...(to ? [childId, from, to] : [childId, from])) as { attempts: number; correct: number };
  const sess = d
    .prepare(
      `SELECT COUNT(*) AS n FROM practice_sessions
       WHERE child_id = ? AND substr(created_at,1,10) >= ? ${to ? "AND substr(created_at,1,10) < ?" : ""}`
    )
    .get(...(to ? [childId, from, to] : [childId, from])) as { n: number };
  return {
    xp: Number(xp.xp || 0),
    attempts: Number(att.attempts || 0),
    correct: Number(att.correct || 0),
    sessions: Number(sess.n || 0),
    activeDays: Number(xp.days || 0),
  };
}

export function monthCompare(childId: string): { rows: MonthCompareRow[]; currentLabel: string; previousLabel: string } {
  const today = dayKey();
  const { currentFrom, previousFrom, previousTo } = monthBounds(today);
  const rows = buildMonthCompare(monthStats(childId, currentFrom, null), monthStats(childId, previousFrom, previousTo));
  const fmt = (iso: string) =>
    new Date(`${iso}T00:00:00Z`).toLocaleDateString("ar-EG", { month: "long", year: "numeric", timeZone: "UTC" });
  return { rows, currentLabel: fmt(currentFrom), previousLabel: fmt(previousFrom) };
}

/* ---------------- challenge-plus ---------------- */

export interface ChallengeQuestion {
  id: string;
  prompt: string;
  options: string[];
  folderName: string;
  difficulty: number;
}

export function challengeSet(childId: string): { unlocked: boolean; questions: ChallengeQuestion[]; masteredWords: number } {
  const d = db();
  const mastered = d
    .prepare("SELECT COUNT(*) AS n FROM word_progress WHERE child_id = ? AND mastery_level >= 3")
    .get(childId) as { n: number };
  const correct = d
    .prepare("SELECT COUNT(*) AS n FROM word_attempts WHERE child_id = ? AND correct = 1")
    .get(childId) as { n: number };
  const unlocked = challengeUnlocked(Number(mastered.n), Number(correct.n));
  if (!unlocked) return { unlocked, questions: [], masteredWords: Number(mastered.n) };

  const owners = contentOwnerIdsForChild(childId);
  const rows = d
    .prepare(
      `SELECT q.id, q.prompt, q.options_json, q.difficulty, f.name AS folderName,
              COALESCE((SELECT COUNT(*) FROM mistake_notebook m
                        WHERE m.child_id = ? AND m.question_id = q.id AND m.status = 'mastered'), 0) AS correctBefore
       FROM questions q JOIN folders f ON f.id = q.folder_id
       WHERE f.child_id IN (${owners.map(() => "?").join(",")})
         AND q.question_type = 'mcq' AND q.options_json <> '[]'
       ORDER BY q.difficulty DESC LIMIT 60`
    )
    .all(childId, ...owners) as Array<{
    id: string; prompt: string; options_json: string; difficulty: number; folderName: string; correctBefore: number;
  }>;
  const picked = pickChallengeQuestions(
    rows.map((r) => ({ ...r, correctBefore: Number(r.correctBefore || 0) })),
    8
  );
  return {
    unlocked,
    masteredWords: Number(mastered.n),
    questions: picked.map((r) => {
      let options: string[] = [];
      try {
        const parsed = JSON.parse(r.options_json) as unknown;
        if (Array.isArray(parsed)) options = parsed.map(String);
      } catch { /* keep empty */ }
      return { id: r.id, prompt: r.prompt, options, folderName: r.folderName, difficulty: r.difficulty };
    }).filter((q) => q.options.length >= 2),
  };
}

export function answerChallenge(childId: string, answers: Array<{ id: string; answer: string }>): {
  correct: number; total: number; xp: number; results: Array<{ id: string; ok: boolean; correctAnswer: string; explanation: string }>;
} {
  const d = db();
  const results = answers.slice(0, 12).map((a) => {
    const q = d
      .prepare("SELECT correct_answer, explanation_ar FROM questions WHERE id = ?")
      .get(a.id) as { correct_answer: string; explanation_ar: string } | undefined;
    const ok = !!q && a.answer.trim() === q.correct_answer.trim();
    return { id: a.id, ok, correctAnswer: q?.correct_answer || "", explanation: q?.explanation_ar || "" };
  });
  const correct = results.filter((r) => r.ok).length;
  const xp = correct > 0 ? awardActivityXp(childId, "challenge-plus", correct * 5, dayKey(), 40) : 0;
  return { correct, total: results.length, xp, results };
}

/** تقييم إجابة واحدة في تحدي الأذكياء دون كشف الإجابة الصحيحة للعميل. */
export function checkChallengePlusAnswer(childId: string, questionId: string, answer: string) {
  const owners = contentOwnerIdsForChild(childId);
  if (!owners.length) return { ok: false as const, error: "السؤال غير متاح" };
  const row = db()
    .prepare(
      `SELECT q.correct_answer FROM questions q
       JOIN folders f ON f.id = q.folder_id
       WHERE q.id = ? AND f.child_id IN (${owners.map(() => "?").join(",")})`
    )
    .get(questionId, ...owners) as { correct_answer: string } | undefined;
  if (!row) return { ok: false as const, error: "السؤال مش موجود" };
  return {
    ok: true as const,
    correct: Boolean(String(answer || "").trim()) && isRightAnswer(String(answer || ""), row.correct_answer),
  };
}

/* ---------------- stories ---------------- */

export function completeStory(childId: string, storyId: string, answers: number[]): {
  correct: number; total: number; xp: number; alreadyToday: boolean;
} | null {
  const story = getStory(storyId);
  if (!story) return null;
  const { correct, total } = scoreStoryAnswers(story, answers);
  const today = dayKey();
  const existing = db()
    .prepare("SELECT correct FROM story_reads WHERE child_id = ? AND story_id = ? AND day = ?")
    .get(childId, storyId, today) as { correct: number } | undefined;
  if (existing) return { correct, total, xp: 0, alreadyToday: true };
  db()
    .prepare("INSERT INTO story_reads (child_id, story_id, correct, total, day, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(childId, storyId, correct, total, today, new Date().toISOString());
  const xp = awardActivityXp(childId, "story-library", 5 + correct * 3, storyId, 45);
  return { correct, total, xp, alreadyToday: false };
}

export function storiesReadToday(childId: string): string[] {
  const rows = db()
    .prepare("SELECT story_id FROM story_reads WHERE child_id = ? AND day = ?")
    .all(childId, dayKey()) as Array<{ story_id: string }>;
  return rows.map((r) => r.story_id);
}
