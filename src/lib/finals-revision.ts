import { dayKey } from "./dates";
import { getDb, recordWordProgress } from "./db";
import { FOUNDATION_LIBRARY_ID } from "./grades";
import {
  descendantsOf,
  ensureLearningSchema,
  placeholders,
  recordItemReview,
  seededRandom,
  visibleFolders,
} from "./learning";
import { ensureChoiceQuestion, isCorruptChoiceQuestion } from "./quiz-choice-helper";
import { ensureTimesSchema, recordAnswers as recordTimesAnswers } from "./times-tables";

/**
 * Finals revision queue (مراجعة الامتحانات): a dated, per-child revision plan that runs from a
 * start date to the written finals, with one short practice set per study day.
 *
 * - Study days are Saturday–Thursday. Fridays are completely free: no set is ever scheduled,
 *   served or counted on a Friday.
 * - Each day targets one subject. Subjects with recorded weak-topic evidence (spaced-repetition
 *   lapses, weak words, low practice scores) get more days and their set is built from the weak
 *   items first. Subjects with thin evidence are covered evenly and marked `source: "even"` so
 *   the parent can see and adjust them.
 * - Additive only: two new tables, created lazily. Existing progress, results and parent
 *   settings are never touched; answering a set feeds the same review/word/times records the
 *   rest of the app already uses.
 * - Nothing goes live on its own: a plan exists only after a parent creates it (approval step),
 *   and it can be disabled without deleting anything.
 */

export const FINALS_DDL = `
  CREATE TABLE IF NOT EXISTS finals_plans (
    child_id TEXT PRIMARY KEY,
    enabled INTEGER NOT NULL DEFAULT 1,
    start_date TEXT NOT NULL,
    oral_start TEXT NOT NULL,
    oral_end TEXT NOT NULL,
    written_start TEXT NOT NULL,
    written_end TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS finals_plan_days (
    child_id TEXT NOT NULL,
    day TEXT NOT NULL,
    subject_folder_id TEXT NOT NULL,
    subject_name TEXT NOT NULL,
    subject_type TEXT NOT NULL,
    phase TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'even',
    focus_json TEXT NOT NULL DEFAULT '[]',
    set_size INTEGER NOT NULL DEFAULT 10,
    status TEXT NOT NULL DEFAULT 'pending',
    done_at TEXT,
    PRIMARY KEY (child_id, day)
  );
  CREATE INDEX IF NOT EXISTS idx_finals_plan_days_child ON finals_plan_days(child_id, day);
`;

let schemaReady = false;
export function ensureFinalsSchema() {
  if (schemaReady) return;
  getDb().exec(FINALS_DDL);
  ensureLearningSchema();
  ensureTimesSchema();
  schemaReady = true;
}
function db() {
  ensureFinalsSchema();
  return getDb();
}

const nowIso = () => new Date().toISOString();
const DAY_MS = 24 * 60 * 60 * 1000;
const AR_DAYS = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

/** Weekday of a yyyy-mm-dd day key in Riyadh time (0 = Sunday … 5 = Friday … 6 = Saturday). */
export const weekdayOf = (day: string) => new Date(`${day}T12:00:00+03:00`).getUTCDay();
export const arabicWeekday = (day: string) => AR_DAYS[weekdayOf(day)];
export const addDays = (day: string, n: number) => dayKey(Date.parse(`${day}T12:00:00+03:00`) + n * DAY_MS);
export const isFriday = (day: string) => weekdayOf(day) === 5;

/** Every study day (Saturday–Thursday) from start to end inclusive. Fridays never appear. */
export function studyDaysBetween(start: string, end: string): string[] {
  const out: string[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) {
    if (!isFriday(d)) out.push(d);
  }
  return out;
}

export interface FinalsWindows {
  start: string;
  oralStart: string;
  oralEnd: string;
  writtenStart: string;
  writtenEnd: string;
}

/** The January finals the plan was built for; a parent can pass different windows when creating. */
export const DEFAULT_FINALS_WINDOWS: FinalsWindows = {
  start: "2026-12-08",
  oralStart: "2026-12-20",
  oralEnd: "2026-12-24",
  writtenStart: "2027-01-03",
  writtenEnd: "2027-01-07",
};

export type FinalsPhase = "build" | "oral" | "bridge" | "written";

export function phaseOf(day: string, w: FinalsWindows): FinalsPhase {
  if (day < w.oralStart) return "build";
  if (day <= w.oralEnd) return "oral";
  if (day < w.writtenStart) return "bridge";
  return "written";
}

/** Short sets, lighter inside the exam windows themselves. */
export const PHASE_SET_SIZE: Record<FinalsPhase, number> = { build: 10, oral: 8, bridge: 10, written: 6 };

/** Below this much recorded evidence a subject is treated as thin and covered evenly. */
export const EVIDENCE_MIN = 8;

export interface SubjectWeakness {
  folderId: string;
  name: string;
  subjectType: string;
  /** Higher = weaker. 0 when there is no usable evidence. */
  weakness: number;
  /** How much recorded evidence backs the score (review items + weak words + sessions). */
  evidence: number;
  /** Weakest unit/lesson names inside the subject, worst first. */
  weakUnits: string[];
  lapses: number;
  weakWordWrongs: number;
  practicePct: number | null;
  sessions: number;
}

export interface FinalsDayPlan {
  day: string;
  weekday: string;
  phase: FinalsPhase;
  subjectFolderId: string;
  subjectName: string;
  subjectType: string;
  /** "weak" = aimed at recorded weak topics; "even" = thin data, even coverage. */
  source: "weak" | "even";
  focusUnits: string[];
  setSize: number;
}

/**
 * Pure schedule builder: one subject per study day, weighted toward weak subjects.
 * Oral-window days prefer language subjects (English/Arabic) plus the weakest subject;
 * written-window days rotate through every subject with a light set.
 */
export function buildFinalsSchedule(subjects: SubjectWeakness[], w: FinalsWindows): FinalsDayPlan[] {
  const usable = subjects.filter((s) => s.folderId);
  if (usable.length === 0) return [];
  const maxWeak = Math.max(0, ...usable.map((s) => (s.evidence >= EVIDENCE_MIN ? s.weakness : 0)));
  const weightOf = (s: SubjectWeakness) =>
    s.evidence >= EVIDENCE_MIN && maxWeak > 0 ? 1 + Math.round((3 * s.weakness) / maxWeak) : 1;

  // Smooth weighted round-robin state, shared across phases so coverage stays balanced.
  const credit = new Map<string, number>(usable.map((s) => [s.folderId, 0]));
  const pick = (pool: SubjectWeakness[]): SubjectWeakness => {
    let best = pool[0];
    for (const s of pool) {
      credit.set(s.folderId, (credit.get(s.folderId) || 0) + weightOf(s));
      if ((credit.get(s.folderId) || 0) > (credit.get(best.folderId) || 0)) best = s;
    }
    credit.set(best.folderId, (credit.get(best.folderId) || 0) - pool.reduce((n, s) => n + weightOf(s), 0));
    return best;
  };

  const weakest = [...usable].sort((a, b) => b.weakness - a.weakness)[0];
  return studyDaysBetween(w.start, w.writtenEnd).map((day) => {
    const phase = phaseOf(day, w);
    let pool = usable;
    if (phase === "oral") {
      const oralPool = usable.filter(
        (s) => s.subjectType === "english" || s.subjectType === "arabic" || s.folderId === weakest.folderId
      );
      if (oralPool.length > 0) pool = oralPool;
    }
    const subject = pick(pool);
    const weak = subject.evidence >= EVIDENCE_MIN && subject.weakness > 0;
    return {
      day,
      weekday: arabicWeekday(day),
      phase,
      subjectFolderId: subject.folderId,
      subjectName: subject.name,
      subjectType: subject.subjectType,
      source: weak ? "weak" : "even",
      focusUnits: weak ? subject.weakUnits.slice(0, 3) : [],
      setSize: PHASE_SET_SIZE[phase],
    };
  });
}

// ============================================================================ weakness evidence

/**
 * Per-subject weakness from what Rafiq already recorded for this child:
 * spaced-repetition lapses on questions, weak-word wrongs (English), and practice scores.
 * Foundation subjects are excluded — finals revision follows the child's grade subjects.
 */
export function computeSubjectWeakness(childId: string): SubjectWeakness[] {
  const folders = visibleFolders(childId);
  const subjects = folders.filter((f) => f.kind === "subject" && f.child_id !== FOUNDATION_LIBRARY_ID);
  const d = db();
  return subjects.map((subject) => {
    const folderIds = descendantsOf(subject.id, folders);
    const ph = placeholders(folderIds.length);

    const review = d
      .prepare(
        `SELECT count(*) AS items, coalesce(sum(ir.lapses), 0) AS lapses
         FROM item_reviews ir JOIN questions q ON q.id = ir.item_id
         WHERE ir.child_id = ? AND ir.item_type = 'question' AND q.folder_id IN (${ph})`
      )
      .get(childId, ...folderIds) as { items: number; lapses: number };

    const words = d
      .prepare(
        `SELECT count(*) AS weak_words, coalesce(sum(wp.wrong_count), 0) AS wrongs
         FROM word_progress wp JOIN vocab_words v ON v.id = wp.word_id
         WHERE wp.child_id = ? AND wp.wrong_count > 0 AND v.folder_id IN (${ph})`
      )
      .get(childId, ...folderIds) as { weak_words: number; wrongs: number };

    const practice = d
      .prepare(
        `SELECT count(*) AS sessions, avg(100.0 * score / nullif(total, 0)) AS pct
         FROM practice_sessions WHERE child_id = ? AND folder_id IN (${ph}) AND total > 0`
      )
      .get(childId, ...folderIds) as { sessions: number; pct: number | null };

    const weakUnits = (
      d
        .prepare(
          `SELECT f.name AS name, sum(ir.lapses) AS lapses
           FROM item_reviews ir JOIN questions q ON q.id = ir.item_id JOIN folders f ON f.id = q.folder_id
           WHERE ir.child_id = ? AND ir.item_type = 'question' AND ir.lapses > 0 AND q.folder_id IN (${ph})
           GROUP BY f.name ORDER BY lapses DESC LIMIT 3`
        )
        .all(childId, ...folderIds) as Array<{ name: string; lapses: number }>
    ).map((r) => r.name);
    if (weakUnits.length === 0 && words.wrongs > 0) {
      const wordUnits = d
        .prepare(
          `SELECT f.name AS name, sum(wp.wrong_count) AS wrongs
           FROM word_progress wp JOIN vocab_words v ON v.id = wp.word_id JOIN folders f ON f.id = v.folder_id
           WHERE wp.child_id = ? AND wp.wrong_count >= 2 AND v.folder_id IN (${ph})
           GROUP BY f.name ORDER BY wrongs DESC LIMIT 3`
        )
        .all(childId, ...folderIds) as Array<{ name: string; wrongs: number }>;
      weakUnits.push(...wordUnits.map((r) => r.name));
    }

    const evidence = review.items + words.weak_words + practice.sessions;
    const pctPenalty = practice.sessions >= 3 && practice.pct !== null ? Math.max(0, 85 - practice.pct) / 5 : 0;
    const weakness = evidence >= EVIDENCE_MIN ? review.lapses + words.wrongs * 0.5 + pctPenalty : 0;
    return {
      folderId: subject.id,
      name: subject.name,
      subjectType: subject.subject_type,
      weakness: Math.round(weakness * 10) / 10,
      evidence,
      weakUnits,
      lapses: review.lapses,
      weakWordWrongs: words.wrongs,
      practicePct: practice.pct === null ? null : Math.round(practice.pct * 10) / 10,
      sessions: practice.sessions,
    };
  });
}

// ============================================================================ plan storage

export interface FinalsPlanView {
  childId: string;
  enabled: boolean;
  windows: FinalsWindows;
  days: Array<FinalsDayPlan & { status: string; doneAt: string | null }>;
  subjects: SubjectWeakness[];
}

interface PlanRow {
  child_id: string;
  enabled: number;
  start_date: string;
  oral_start: string;
  oral_end: string;
  written_start: string;
  written_end: string;
}

/**
 * Create (or regenerate) the child's finals plan. Regeneration keeps days already done and
 * replaces only pending days, so progress is never lost. Called by a parent after approval.
 */
export function createFinalsPlan(childId: string, windows: FinalsWindows = DEFAULT_FINALS_WINDOWS): FinalsPlanView {
  const subjects = computeSubjectWeakness(childId);
  const schedule = buildFinalsSchedule(subjects, windows);
  const d = db();
  const now = nowIso();
  d.prepare(
    `INSERT INTO finals_plans (child_id, enabled, start_date, oral_start, oral_end, written_start, written_end, created_at, updated_at)
     VALUES (?, 1, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(child_id) DO UPDATE SET enabled = 1, start_date = excluded.start_date,
       oral_start = excluded.oral_start, oral_end = excluded.oral_end,
       written_start = excluded.written_start, written_end = excluded.written_end, updated_at = excluded.updated_at`
  ).run(childId, windows.start, windows.oralStart, windows.oralEnd, windows.writtenStart, windows.writtenEnd, now, now);
  d.prepare("DELETE FROM finals_plan_days WHERE child_id = ? AND status != 'done'").run(childId);
  const insert = d.prepare(
    `INSERT OR IGNORE INTO finals_plan_days
       (child_id, day, subject_folder_id, subject_name, subject_type, phase, source, focus_json, set_size, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`
  );
  for (const day of schedule) {
    insert.run(
      childId, day.day, day.subjectFolderId, day.subjectName, day.subjectType,
      day.phase, day.source, JSON.stringify(day.focusUnits), day.setSize
    );
  }
  return getFinalsPlanView(childId)!;
}

export function setFinalsPlanEnabled(childId: string, enabled: boolean) {
  db().prepare("UPDATE finals_plans SET enabled = ?, updated_at = ? WHERE child_id = ?").run(enabled ? 1 : 0, nowIso(), childId);
}

export function getFinalsPlanView(childId: string): FinalsPlanView | null {
  const d = db();
  const plan = d.prepare("SELECT * FROM finals_plans WHERE child_id = ?").get(childId) as PlanRow | undefined;
  if (!plan) return null;
  const rows = d
    .prepare("SELECT * FROM finals_plan_days WHERE child_id = ? ORDER BY day ASC")
    .all(childId) as Array<Record<string, unknown>>;
  return {
    childId,
    enabled: plan.enabled === 1,
    windows: {
      start: plan.start_date,
      oralStart: plan.oral_start,
      oralEnd: plan.oral_end,
      writtenStart: plan.written_start,
      writtenEnd: plan.written_end,
    },
    days: rows.map((r) => ({
      day: String(r.day),
      weekday: arabicWeekday(String(r.day)),
      phase: r.phase as FinalsPhase,
      subjectFolderId: String(r.subject_folder_id),
      subjectName: String(r.subject_name),
      subjectType: String(r.subject_type),
      source: r.source as "weak" | "even",
      focusUnits: JSON.parse(String(r.focus_json || "[]")) as string[],
      setSize: Number(r.set_size),
      status: String(r.status),
      doneAt: (r.done_at as string | null) ?? null,
    })),
    subjects: computeSubjectWeakness(childId),
  };
}

// ============================================================================ daily set serving

export type FinalsSetItem =
  | { kind: "question"; id: string; question_type: string; prompt: string; options: string[]; answer: string; unit: string }
  | { kind: "word"; id: string; word: string; options: string[]; answer: string; unit: string }
  | { kind: "times"; id: string; a: number; b: number; options: string[]; answer: string; unit: string };

export interface FinalsDaySet {
  day: string;
  weekday: string;
  phase: FinalsPhase;
  subjectName: string;
  subjectType: string;
  source: "weak" | "even";
  focusUnits: string[];
  status: string;
  items: FinalsSetItem[];
}

interface QuestionRow {
  id: string;
  folder_id: string;
  question_type: string;
  prompt: string;
  options_json: string;
  correct_answer: string;
  unit: string;
}

function questionItems(childId: string, folderIds: string[], limit: number, seed: string): FinalsSetItem[] {
  if (limit <= 0 || folderIds.length === 0) return [];
  const d = db();
  const ph = placeholders(folderIds.length);
  // Weak first: most lapses, last answer wrong, already due. Then the rest of the bank.
  const rows = d
    .prepare(
      `SELECT q.id, q.folder_id, q.question_type, q.prompt, q.options_json, q.correct_answer, f.name AS unit,
              coalesce(ir.lapses, 0) AS lapses, coalesce(ir.last_result, 1) AS last_result,
              CASE WHEN ir.due_at IS NOT NULL AND ir.due_at <= ? THEN 0 ELSE 1 END AS not_due
       FROM questions q JOIN folders f ON f.id = q.folder_id
       LEFT JOIN item_reviews ir ON ir.child_id = ? AND ir.item_type = 'question' AND ir.item_id = q.id
       WHERE q.folder_id IN (${ph})
       ORDER BY lapses DESC, last_result ASC, not_due ASC, q.id ASC`
    )
    .all(nowIso(), childId, ...folderIds) as unknown as Array<QuestionRow & { lapses: number }>;
  const pool = rows.map((r) => r.correct_answer).filter(Boolean);
  const weak = rows.filter((r) => r.lapses > 0);
  const rest = rows.filter((r) => r.lapses === 0);
  const rand = seededRandom(seed);
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  const out: FinalsSetItem[] = [];
  for (const row of [...weak, ...rest]) {
    if (out.length >= limit) break;
    let options: string[] = [];
    try {
      options = JSON.parse(row.options_json || "[]") as string[];
    } catch {
      options = [];
    }
    if (isCorruptChoiceQuestion({ question_type: row.question_type, options, correct_answer: row.correct_answer })) continue;
    const ensured = ensureChoiceQuestion(
      { id: row.id, question_type: row.question_type, prompt: row.prompt, options, correct_answer: row.correct_answer },
      pool,
      `${seed}:${row.id}`
    );
    if (!ensured) continue;
    out.push({
      kind: "question",
      id: row.id,
      question_type: ensured.question_type,
      prompt: row.prompt,
      options: ensured.options,
      answer: row.correct_answer,
      unit: row.unit,
    });
  }
  return out;
}

function wordItems(childId: string, folderIds: string[], limit: number, seed: string): FinalsSetItem[] {
  if (limit <= 0 || folderIds.length === 0) return [];
  const d = db();
  const ph = placeholders(folderIds.length);
  const rows = d
    .prepare(
      `SELECT v.id, v.word, v.meaning_ar, f.name AS unit, wp.wrong_count, wp.mastery_level
       FROM word_progress wp JOIN vocab_words v ON v.id = wp.word_id JOIN folders f ON f.id = v.folder_id
       WHERE wp.child_id = ? AND wp.wrong_count > 0 AND v.folder_id IN (${ph})
       ORDER BY wp.wrong_count DESC, wp.mastery_level ASC LIMIT ?`
    )
    .all(childId, ...folderIds, limit) as Array<{ id: string; word: string; meaning_ar: string; unit: string }>;
  if (rows.length === 0) return [];
  const meanings = (
    d.prepare(`SELECT meaning_ar FROM vocab_words WHERE folder_id IN (${ph})`).all(...folderIds) as Array<{ meaning_ar: string }>
  ).map((r) => r.meaning_ar);
  return rows.map((row) => {
    const rand = seededRandom(`${seed}:word:${row.id}`);
    const distractors = [...new Set(meanings.filter((m) => m && m !== row.meaning_ar))]
      .sort(() => rand() - 0.5)
      .slice(0, 3);
    const options = [row.meaning_ar, ...distractors].sort(() => rand() - 0.5);
    return { kind: "word" as const, id: row.id, word: row.word, options, answer: row.meaning_ar, unit: row.unit };
  });
}

function timesItems(childId: string, limit: number, seed: string): FinalsSetItem[] {
  if (limit <= 0) return [];
  const rows = db()
    .prepare(
      `SELECT a, b, wrong FROM tt_facts WHERE child_id = ? AND wrong > 0 ORDER BY wrong DESC, a ASC, b ASC LIMIT ?`
    )
    .all(childId, limit) as Array<{ a: number; b: number; wrong: number }>;
  return rows.map((row) => {
    const answer = row.a * row.b;
    const rand = seededRandom(`${seed}:tt:${row.a}x${row.b}`);
    const options = [...new Set([answer, answer + row.a, Math.max(1, answer - row.b), answer + row.b])]
      .map(String)
      .sort(() => rand() - 0.5);
    return { kind: "times" as const, id: `${row.a}x${row.b}`, a: row.a, b: row.b, options, answer: String(answer), unit: "جدول الضرب" };
  });
}

/**
 * Today's (or a given day's) short set. Returns null on Fridays, outside the plan,
 * or when no enabled plan exists — the queue simply serves nothing then.
 */
export function getFinalsDaySet(childId: string, day: string = dayKey()): FinalsDaySet | null {
  if (isFriday(day)) return null;
  const d = db();
  const plan = d.prepare("SELECT enabled FROM finals_plans WHERE child_id = ?").get(childId) as
    | { enabled: number }
    | undefined;
  if (!plan || plan.enabled !== 1) return null;
  const row = d
    .prepare("SELECT * FROM finals_plan_days WHERE child_id = ? AND day = ?")
    .get(childId, day) as Record<string, unknown> | undefined;
  if (!row) return null;

  const folders = visibleFolders(childId);
  const folderIds = descendantsOf(String(row.subject_folder_id), folders);
  const setSize = Number(row.set_size);
  const seed = `finals:${childId}:${day}`;
  const items: FinalsSetItem[] = [];

  if (row.subject_type === "english") {
    items.push(...wordItems(childId, folderIds, Math.ceil(setSize / 2), seed));
  }
  if (row.subject_type === "math") {
    items.push(...timesItems(childId, Math.min(3, setSize), seed));
  }
  items.push(...questionItems(childId, folderIds, setSize - items.length, seed));
  // Top up from weak words/questions if one source ran dry.
  if (items.length < setSize && row.subject_type === "english") {
    const have = new Set(items.map((i) => i.id));
    items.push(...wordItems(childId, folderIds, setSize, seed).filter((i) => !have.has(i.id)).slice(0, setSize - items.length));
  }

  return {
    day,
    weekday: arabicWeekday(day),
    phase: row.phase as FinalsPhase,
    subjectName: String(row.subject_name),
    subjectType: String(row.subject_type),
    source: row.source as "weak" | "even",
    focusUnits: JSON.parse(String(row.focus_json || "[]")) as string[],
    status: String(row.status),
    items: items.slice(0, setSize),
  };
}

export interface FinalsAnswer {
  kind: "question" | "word" | "times";
  id: string;
  correct: boolean;
}

/** Record a finished set into the existing review systems and mark the day done. */
export function completeFinalsDay(childId: string, day: string, answers: FinalsAnswer[]): { done: boolean } {
  if (isFriday(day)) return { done: false };
  const d = db();
  const row = d
    .prepare("SELECT status FROM finals_plan_days WHERE child_id = ? AND day = ?")
    .get(childId, day) as { status: string } | undefined;
  if (!row) return { done: false };
  for (const answer of answers) {
    if (answer.kind === "question") recordItemReview(childId, "question", answer.id, answer.correct, "finals-revision");
    else if (answer.kind === "word") recordWordProgress(answer.id, answer.correct, "finals-revision", childId);
  }
  const times = answers.filter((a) => a.kind === "times");
  if (times.length > 0) {
    recordTimesAnswers(
      childId,
      times.map((a) => {
        const [x, y] = a.id.split("x").map(Number);
        return { a: x, b: y, given: a.correct ? x * y : null, correct: a.correct, ms: 0 };
      }),
      { review: true, deliberate: true }
    );
  }
  d.prepare("UPDATE finals_plan_days SET status = 'done', done_at = ? WHERE child_id = ? AND day = ?").run(
    nowIso(), childId, day
  );
  return { done: true };
}
