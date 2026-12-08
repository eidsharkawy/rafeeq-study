import { getDb, getChildById } from "./db";
import { scheduleTimesFact } from "./spaced-repetition";
import { grantBadge } from "./gamification";
import { isTimesTablesGrade } from "./grades";
import {
  FINAL_TEST_SIZE,
  MASTERY_ACCURACY,
  MASTERY_AVG_MS,
  SPEED_SECONDS,
  TABLES,
  TABLE_MAX,
  TABLE_MIN,
  TABLE_TEST_SIZE,
  factAnswer,
  factKey,
  isMastered,
  isValidFact,
  type Fact,
} from "./times-content";

export const TIMES_BADGE_CODE = "times_master";

let schemaReady = false;

/** New tables only (IF NOT EXISTS), created lazily like the lecture tables. Nothing existing is altered. */
export function ensureTimesSchema() {
  if (schemaReady) return;
  getDb().exec(`
    CREATE TABLE IF NOT EXISTS tt_progress (
      child_id TEXT NOT NULL,
      table_n INTEGER NOT NULL,
      steps_done INTEGER NOT NULL DEFAULT 0,
      mastered INTEGER NOT NULL DEFAULT 0,
      best_accuracy REAL NOT NULL DEFAULT 0,
      best_avg_ms INTEGER NOT NULL DEFAULT 0,
      mastered_at TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL,
      PRIMARY KEY (child_id, table_n)
    );
    CREATE TABLE IF NOT EXISTS tt_facts (
      child_id TEXT NOT NULL,
      a INTEGER NOT NULL,
      b INTEGER NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      wrong INTEGER NOT NULL DEFAULT 0,
      review_stage INTEGER NOT NULL DEFAULT 0,
      next_review_at TEXT NOT NULL DEFAULT '',
      last_seen_at TEXT NOT NULL DEFAULT '',
      PRIMARY KEY (child_id, a, b)
    );
    CREATE TABLE IF NOT EXISTS tt_tests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      child_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      table_n INTEGER NOT NULL DEFAULT 0,
      total INTEGER NOT NULL,
      correct INTEGER NOT NULL,
      avg_ms INTEGER NOT NULL,
      passed INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_tt_tests_child ON tt_tests(child_id, kind);
    CREATE TABLE IF NOT EXISTS tt_speed (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      child_id TEXT NOT NULL,
      score INTEGER NOT NULL,
      attempted INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_tt_speed_child ON tt_speed(child_id);
    CREATE TABLE IF NOT EXISTS tt_certificates (
      child_id TEXT PRIMARY KEY,
      earned_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS tt_focus (
      child_id TEXT PRIMARY KEY,
      table_n INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );
  `);
  schemaReady = true;
}

function db() {
  ensureTimesSchema();
  return getDb();
}

export function childMayUseTimesTables(childId: string | null | undefined): boolean {
  if (!childId) return false;
  const child = getChildById(childId);
  return Boolean(child && isTimesTablesGrade(child.grade_level));
}

export interface TableState {
  n: number;
  unlocked: boolean;
  mastered: boolean;
  stepsDone: number;
  bestAccuracy: number;
  bestAvgMs: number;
}

export interface TimesState {
  tables: TableState[];
  masteredCount: number;
  allMastered: boolean;
  finalPassed: boolean;
  speedBest: number;
  speedRuns: number;
  reviewDue: number;
  /** Parent-chosen practice focus: 0 = all tables, otherwise one table (2..12). */
  focus: number;
  certificate: { earned: boolean; earnedAt: string | null };
}

/** 0 = all tables; otherwise the single table the parent picked for repetition. */
export function getTimesFocus(childId: string): number {
  const row = db()
    .prepare("SELECT table_n FROM tt_focus WHERE child_id = ?")
    .get(childId) as { table_n: number } | undefined;
  const n = Number(row?.table_n || 0);
  return n >= TABLE_MIN && n <= TABLE_MAX ? n : 0;
}

export function setTimesFocus(
  childId: string,
  tableN: number
): { ok: true; focus: number } | { ok: false; error: string } {
  const n = Number(tableN);
  if (!Number.isInteger(n) || (n !== 0 && (n < TABLE_MIN || n > TABLE_MAX))) {
    return { ok: false, error: "اختار كل الجداول أو جدول من ٢ لـ ١٢" };
  }
  db()
    .prepare(
      `INSERT INTO tt_focus (child_id, table_n, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(child_id) DO UPDATE SET table_n = excluded.table_n, updated_at = excluded.updated_at`
    )
    .run(childId, n, new Date().toISOString());
  return { ok: true, focus: n };
}

export interface TimesResetSummary {
  scope: number;
  clearedTables: number;
  clearedFacts: number;
  clearedTests: number;
  clearedSpeedRuns: number;
  clearedFinal: boolean;
  clearedCertificate: boolean;
}

/**
 * Parent reset of times-tables progress for one child, in one transaction.
 * scope 0 = all tables, otherwise one table (2..12). Only this child's
 * times-tables rows are touched; nothing else (words, quizzes, XP) is affected.
 * A reset also drops the final test + certificate (+ times_master badge),
 * because they are only valid while every table is mastered; speed runs are
 * historical and are only cleared on an all-tables reset.
 */
export function resetTimesProgress(
  childId: string,
  scope: number
): { ok: true; summary: TimesResetSummary } | { ok: false; error: string } {
  const n = Number(scope);
  if (!Number.isInteger(n) || (n !== 0 && (n < TABLE_MIN || n > TABLE_MAX))) {
    return { ok: false, error: "اختار كل الجداول أو جدول من ٢ لـ ١٢" };
  }
  const d = db();
  const summary: TimesResetSummary = {
    scope: n,
    clearedTables: 0,
    clearedFacts: 0,
    clearedTests: 0,
    clearedSpeedRuns: 0,
    clearedFinal: false,
    clearedCertificate: false,
  };
  // .changes is number | bigint in this node:sqlite build.
  const deleted = (sql: string, ...args: Array<string | number>) =>
    Number(d.prepare(sql).run(...args).changes);
  // Explicit BEGIN/COMMIT like the rest of the codebase (node:sqlite here
  // has no .transaction helper).
  d.exec("BEGIN");
  try {
    // Count the final test / certificate first: the all-tables delete below
    // would remove them before they could be counted.
    const hadFinal = (
      d.prepare("SELECT COUNT(*) AS n FROM tt_tests WHERE child_id = ? AND kind = 'final'").get(childId) as {
        n: number;
      }
    ).n;
    const hadCert = (
      d.prepare("SELECT COUNT(*) AS n FROM tt_certificates WHERE child_id = ?").get(childId) as { n: number }
    ).n;
    if (n === 0) {
      summary.clearedTables = deleted("DELETE FROM tt_progress WHERE child_id = ?", childId);
      summary.clearedFacts = deleted("DELETE FROM tt_facts WHERE child_id = ?", childId);
      summary.clearedTests = deleted("DELETE FROM tt_tests WHERE child_id = ?", childId);
      summary.clearedSpeedRuns = deleted("DELETE FROM tt_speed WHERE child_id = ?", childId);
      summary.clearedFinal = Number(hadFinal) > 0;
      summary.clearedCertificate = deleted("DELETE FROM tt_certificates WHERE child_id = ?", childId) > 0;
    } else {
      summary.clearedTables = deleted(
        "DELETE FROM tt_progress WHERE child_id = ? AND table_n = ?",
        childId,
        n
      );
      summary.clearedFacts = deleted("DELETE FROM tt_facts WHERE child_id = ? AND a = ?", childId, n);
      summary.clearedTests = deleted(
        "DELETE FROM tt_tests WHERE child_id = ? AND kind = 'table' AND table_n = ?",
        childId,
        n
      );
      // The final test + certificate are only valid with every table mastered.
      summary.clearedFinal = deleted("DELETE FROM tt_tests WHERE child_id = ? AND kind = 'final'", childId) > 0;
      summary.clearedCertificate =
        deleted("DELETE FROM tt_certificates WHERE child_id = ?", childId) > 0;
    }
    if (summary.clearedCertificate) {
      d.prepare("DELETE FROM child_rewards WHERE child_id = ? AND kind = 'badge' AND code = ?").run(
        childId,
        TIMES_BADGE_CODE
      );
    }
    if (n === 0) {
      d.prepare("DELETE FROM tt_focus WHERE child_id = ?").run(childId);
    }
    d.exec("COMMIT");
  } catch (e) {
    d.exec("ROLLBACK");
    throw e;
  }
  return { ok: true, summary };
}

export function getTimesState(childId: string): TimesState {
  const rows = db()
    .prepare("SELECT * FROM tt_progress WHERE child_id = ?")
    .all(childId) as unknown as Array<{
    table_n: number;
    steps_done: number;
    mastered: number;
    best_accuracy: number;
    best_avg_ms: number;
  }>;
  const byTable = new Map(rows.map((r) => [r.table_n, r]));
  let prevMastered = true;
  const tables: TableState[] = TABLES.map((n) => {
    const r = byTable.get(n);
    const mastered = Number(r?.mastered || 0) === 1;
    const state: TableState = {
      n,
      unlocked: n === TABLE_MIN ? true : prevMastered,
      mastered,
      stepsDone: Number(r?.steps_done || 0),
      bestAccuracy: Number(r?.best_accuracy || 0),
      bestAvgMs: Number(r?.best_avg_ms || 0),
    };
    prevMastered = mastered;
    return state;
  });
  const masteredCount = tables.filter((t) => t.mastered).length;
  const speed = db()
    .prepare("SELECT COALESCE(MAX(score), 0) AS best, COUNT(*) AS runs FROM tt_speed WHERE child_id = ?")
    .get(childId) as { best: number; runs: number };
  const cert = db().prepare("SELECT earned_at FROM tt_certificates WHERE child_id = ?").get(childId) as
    | { earned_at: string }
    | undefined;
  const finalRow = db()
    .prepare("SELECT COUNT(*) AS n FROM tt_tests WHERE child_id = ? AND kind = 'final' AND passed = 1")
    .get(childId) as { n: number };
  return {
    tables,
    masteredCount,
    allMastered: masteredCount === TABLES.length,
    finalPassed: Number(finalRow.n) > 0,
    speedBest: Number(speed.best || 0),
    speedRuns: Number(speed.runs || 0),
    reviewDue: countDueFacts(childId),
    focus: getTimesFocus(childId),
    certificate: { earned: Boolean(cert), earnedAt: cert?.earned_at || null },
  };
}

function ensureProgressRow(childId: string, n: number) {
  db()
    .prepare(
      "INSERT OR IGNORE INTO tt_progress (child_id, table_n, updated_at) VALUES (?, ?, ?)"
    )
    .run(childId, n, new Date().toISOString());
}

// ---------- Answers and spaced review ----------

export interface AnswerInput {
  a: number;
  b: number;
  given: number | null;
  ms: number;
}

export interface AnswerResult extends Fact {
  given: number | null;
  correct: boolean;
  ms: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Clean untrusted answers; correctness is always computed here, never taken from the client. */
export function gradeAnswers(raw: unknown, max: number): AnswerResult[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > max) return null;
  const out: AnswerResult[] = [];
  for (const item of raw) {
    const it = item as Partial<AnswerInput>;
    const a = Number(it?.a);
    const b = Number(it?.b);
    if (!isValidFact(a, b)) return null;
    const given = it.given === null || it.given === undefined || it.given === ("" as unknown) ? null : Number(it.given);
    const ms = Math.min(60_000, Math.max(250, Math.round(Number(it.ms) || 0)));
    out.push({
      a,
      b,
      given: given !== null && Number.isFinite(given) ? given : null,
      correct: given !== null && Number.isFinite(given) && given === factAnswer({ a, b }),
      ms,
    });
  }
  return out;
}

/**
 * Record each answer. A wrong answer anywhere queues the fact for spaced
 * review: tomorrow, then 3 days, a week, 14 and 30 (see spaced-repetition.ts).
 * Correct answers only advance that schedule inside a review session
 * (opts.review) once the fact is due — or in a deliberate focus review
 * (opts.deliberate) where the parent picked the weak facts on purpose.
 */
export function recordAnswers(
  childId: string,
  answers: AnswerResult[],
  opts: { review: boolean; deliberate?: boolean }
) {
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const d = db();
  const get = d.prepare("SELECT * FROM tt_facts WHERE child_id = ? AND a = ? AND b = ?");
  const upsert = d.prepare(
    `INSERT INTO tt_facts (child_id, a, b, attempts, wrong, review_stage, next_review_at, last_seen_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(child_id, a, b) DO UPDATE SET
       attempts = excluded.attempts, wrong = excluded.wrong, review_stage = excluded.review_stage,
       next_review_at = excluded.next_review_at, last_seen_at = excluded.last_seen_at`
  );
  for (const ans of answers) {
    const row = get.get(childId, ans.a, ans.b) as
      | { attempts: number; wrong: number; review_stage: number; next_review_at: string }
      | undefined;
    const attempts = Number(row?.attempts || 0) + 1;
    const wrong = Number(row?.wrong || 0) + (ans.correct ? 0 : 1);
    let stage = Number(row?.review_stage || 0);
    let next = row?.next_review_at || "";
    const isDue = Boolean(next && next <= nowIso);
    const scheduled = scheduleTimesFact(stage, ans.correct, isDue, Boolean(opts.deliberate));
    if (!ans.correct || opts.review) {
      stage = scheduled.stage;
      next = scheduled.cleared
        ? ""
        : scheduled.intervalDays === null
          ? next
          : new Date(now + scheduled.intervalDays * DAY_MS).toISOString();
    }
    upsert.run(childId, ans.a, ans.b, attempts, wrong, stage, next, nowIso);
  }
}

export function countDueFacts(childId: string): number {
  const focus = getTimesFocus(childId);
  const row = db()
    .prepare(
      `SELECT COUNT(*) AS n FROM tt_facts
       WHERE child_id = ? AND review_stage > 0 AND next_review_at != '' AND next_review_at <= ?
       ${focus ? "AND a = ?" : ""}`
    )
    .get(childId, new Date().toISOString(), ...(focus ? [focus] : [])) as { n: number };
  return Number(row.n || 0);
}

export function getDueFacts(childId: string, limit = 10): Array<Fact & { stage: number }> {
  const focus = getTimesFocus(childId);
  const rows = db()
    .prepare(
      `SELECT a, b, review_stage FROM tt_facts
       WHERE child_id = ? AND review_stage > 0 AND next_review_at != '' AND next_review_at <= ?
       ${focus ? "AND a = ?" : ""}
       ORDER BY next_review_at ASC LIMIT ?`
    )
    .all(childId, new Date().toISOString(), ...(focus ? [focus] : []), limit) as unknown as Array<{
    a: number;
    b: number;
    review_stage: number;
  }>;
  return rows.map((r) => ({ a: r.a, b: r.b, stage: r.review_stage }));
}

// ---------- Steps, tests, speed, final ----------

export function isTableUnlocked(childId: string, n: number): boolean {
  if (!Number.isInteger(n) || n < TABLE_MIN || n > TABLE_MAX) return false;
  if (n === TABLE_MIN) return true;
  const prev = db()
    .prepare("SELECT mastered FROM tt_progress WHERE child_id = ? AND table_n = ?")
    .get(childId, n - 1) as { mastered: number } | undefined;
  return Number(prev?.mastered || 0) === 1;
}

/** Steps 1-4 are done in order; returns the new steps_done. */
export function completeStep(childId: string, n: number, step: number): { ok: true; stepsDone: number } | { ok: false; error: string } {
  if (!isTableUnlocked(childId, n)) return { ok: false, error: "الجدول ده لسه مقفول، أتقن اللي قبله الأول" };
  if (!Number.isInteger(step) || step < 1 || step > 4) return { ok: false, error: "خطوة غير صحيحة" };
  ensureProgressRow(childId, n);
  const row = db()
    .prepare("SELECT steps_done FROM tt_progress WHERE child_id = ? AND table_n = ?")
    .get(childId, n) as { steps_done: number };
  const done = Number(row.steps_done || 0);
  if (step > done + 1) return { ok: false, error: "كمّل الخطوات بالترتيب" };
  const next = Math.max(done, step);
  db()
    .prepare("UPDATE tt_progress SET steps_done = ?, updated_at = ? WHERE child_id = ? AND table_n = ?")
    .run(next, new Date().toISOString(), childId, n);
  return { ok: true, stepsDone: next };
}

function summarize(answers: AnswerResult[]) {
  const correct = answers.filter((a) => a.correct).length;
  const avgMs = Math.round(answers.reduce((s, a) => s + a.ms, 0) / answers.length);
  return { correct, total: answers.length, avgMs };
}

export function submitTableTest(childId: string, n: number, answers: AnswerResult[]) {
  if (!isTableUnlocked(childId, n)) return { ok: false as const, error: "الجدول ده لسه مقفول" };
  const facts = new Set(answers.map((a) => factKey(a)));
  const valid =
    answers.length === TABLE_TEST_SIZE && facts.size === TABLE_TEST_SIZE && answers.every((a) => a.a === n);
  if (!valid) return { ok: false as const, error: "اختبار غير صحيح" };
  ensureProgressRow(childId, n);
  const prog = db()
    .prepare("SELECT steps_done FROM tt_progress WHERE child_id = ? AND table_n = ?")
    .get(childId, n) as { steps_done: number };
  if (Number(prog.steps_done || 0) < 4) return { ok: false as const, error: "خلّص الخطوات الأربع الأول" };

  recordAnswers(childId, answers, { review: false });
  const s = summarize(answers);
  const passed = isMastered(s.correct, s.total, s.avgMs);
  const now = new Date().toISOString();
  db()
    .prepare("INSERT INTO tt_tests (child_id, kind, table_n, total, correct, avg_ms, passed, created_at) VALUES (?, 'table', ?, ?, ?, ?, ?, ?)")
    .run(childId, n, s.total, s.correct, s.avgMs, passed ? 1 : 0, now);
  const accuracy = s.correct / s.total;
  db()
    .prepare(
      `UPDATE tt_progress SET
         best_accuracy = MAX(best_accuracy, ?),
         best_avg_ms = CASE WHEN best_avg_ms = 0 OR ? < best_avg_ms THEN ? ELSE best_avg_ms END,
         mastered = CASE WHEN ? = 1 THEN 1 ELSE mastered END,
         mastered_at = CASE WHEN ? = 1 AND mastered = 0 THEN ? ELSE mastered_at END,
         updated_at = ?
       WHERE child_id = ? AND table_n = ?`
    )
    .run(accuracy, s.avgMs, s.avgMs, passed ? 1 : 0, passed ? 1 : 0, now, now, childId, n);
  return {
    ok: true as const,
    passed,
    correct: s.correct,
    total: s.total,
    avgMs: s.avgMs,
    results: answers,
    nextUnlocked: passed && n < TABLE_MAX ? n + 1 : null,
  };
}

export function submitSpeed(childId: string, answers: AnswerResult[]) {
  const state = getTimesState(childId);
  const mastered = new Set(state.tables.filter((t) => t.mastered).map((t) => t.n));
  if (mastered.size === 0) return { ok: false as const, error: "أتقن جدول واحد على الأقل الأول" };
  if (!answers.every((a) => mastered.has(a.a))) return { ok: false as const, error: "الأسئلة لازم تكون من الجداول اللي أتقنتها" };
  const totalMs = answers.reduce((s, a) => s + a.ms, 0);
  if (totalMs > (SPEED_SECONDS + 5) * 1000) return { ok: false as const, error: "الوقت زاد عن الدقيقة" };
  recordAnswers(childId, answers, { review: false });
  const score = answers.filter((a) => a.correct).length;
  const previousBest = state.speedBest;
  db()
    .prepare("INSERT INTO tt_speed (child_id, score, attempted, created_at) VALUES (?, ?, ?, ?)")
    .run(childId, score, answers.length, new Date().toISOString());
  return {
    ok: true as const,
    score,
    attempted: answers.length,
    best: Math.max(previousBest, score),
    newBest: score > previousBest,
    results: answers,
  };
}

export function submitReview(childId: string, answers: AnswerResult[]) {
  recordAnswers(childId, answers, { review: true });
  const s = summarize(answers);
  return { ok: true as const, correct: s.correct, total: s.total, results: answers, reviewDue: countDueFacts(childId) };
}

export function submitFinal(childId: string, answers: AnswerResult[]) {
  const state = getTimesState(childId);
  if (!state.allMastered) return { ok: false as const, error: "لازم تتقن كل الجداول من ٢ لـ ١٢ الأول" };
  const facts = new Set(answers.map((a) => factKey(a)));
  if (answers.length !== FINAL_TEST_SIZE || facts.size !== FINAL_TEST_SIZE || answers.some((a) => a.b < 2)) {
    return { ok: false as const, error: "اختبار غير صحيح" };
  }
  recordAnswers(childId, answers, { review: false });
  const s = summarize(answers);
  const passed = isMastered(s.correct, s.total, s.avgMs);
  const now = new Date().toISOString();
  db()
    .prepare("INSERT INTO tt_tests (child_id, kind, table_n, total, correct, avg_ms, passed, created_at) VALUES (?, 'final', 0, ?, ?, ?, ?, ?)")
    .run(childId, s.total, s.correct, s.avgMs, passed ? 1 : 0, now);
  let certificateEarned = false;
  if (passed) {
    const res = db().prepare("INSERT OR IGNORE INTO tt_certificates (child_id, earned_at) VALUES (?, ?)").run(childId, now);
    certificateEarned = Number(res.changes) > 0;
    grantBadge(childId, TIMES_BADGE_CODE);
  }
  return { ok: true as const, passed, correct: s.correct, total: s.total, avgMs: s.avgMs, results: answers, certificateEarned };
}

// ---------- Parent report ----------

export function getTimesReport(childId: string) {
  const state = getTimesState(childId);
  const missed = db()
    .prepare(
      `SELECT a, b, attempts, wrong FROM tt_facts
       WHERE child_id = ? AND wrong > 0 ORDER BY wrong DESC, attempts ASC LIMIT 8`
    )
    .all(childId) as unknown as Array<{ a: number; b: number; attempts: number; wrong: number }>;
  return {
    masteredTables: state.tables.filter((t) => t.mastered).map((t) => t.n),
    tables: state.tables,
    speedBest: state.speedBest,
    reviewDue: state.reviewDue,
    focus: state.focus,
    certificate: state.certificate,
    mostMissed: missed.map((m) => ({ a: m.a, b: m.b, attempts: m.attempts, wrong: m.wrong })),
  };
}

export const MASTERY_RULE = { accuracy: MASTERY_ACCURACY, avgMs: MASTERY_AVG_MS };
