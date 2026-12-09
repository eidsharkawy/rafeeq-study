import crypto from "node:crypto";
import { dayKey } from "./dates";
import { getDb, recordWordProgress } from "./db";
import {
  addDays,
  arabicWeekday,
  ensureFinalsSchema,
  isFriday,
  studyDaysBetween,
} from "./finals-revision";
import {
  descendantsOf,
  ensureLearningSchema,
  getExamOptions,
  parseOptions,
  placeholders,
  recordItemReview,
  seededRandom,
  visibleFolders,
} from "./learning";
import { ensureChoiceQuestion, isCorruptChoiceQuestion } from "./quiz-choice-helper";
import {
  buildExamStudySchedule,
  calendarDaysUntil,
  examCountdownLabel,
  isValidDayKey,
  PLAN_EVIDENCE_MIN,
  type ExamPlanDayUnit,
  type PlanUnitWeakness,
} from "./exam-study-plan-core";

export { examCountdownLabel } from "./exam-study-plan-core";

/**
 * خطة مذاكرة ذكية حسب الامتحان: ولي الأمر (أو الطالب) يدخل تاريخ امتحان
 * ومادة، والخطة توزع مراجعة وحدات المادة على الأيام المتبقية
 * السبت–الخميس (الجمعة إجازة دايماً) حسب ضعف الطفل في كل وحدة،
 * وآخر يوم مراجعة أخيرة شاملة خفيفة.
 *
 * - Additive only: two new tables created lazily here; finals revision and
 *   existing progress are untouched. Answering a day's set feeds the same
 *   item_reviews / word_progress records the rest of the app uses.
 * - One enabled plan per child+subject: creating a new one for the same
 *   subject disables the old (its days/progress stay stored, nothing deleted).
 * - نقطة التكامل مع «النهارده»: getTodayExamStudyPlan(childId) هنا،
 *   و GET /api/exam-study-plan?today=1، وكارت ExamStudyPlanCard الجاهز.
 */

export const EXAM_STUDY_PLAN_DDL = `
  CREATE TABLE IF NOT EXISTS exam_study_plans (
    id TEXT PRIMARY KEY,
    child_id TEXT NOT NULL,
    subject_folder_id TEXT NOT NULL,
    subject_name TEXT NOT NULL,
    subject_type TEXT NOT NULL DEFAULT '',
    exam_date TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 1,
    created_by TEXT NOT NULL DEFAULT 'child',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_exam_study_plans_child ON exam_study_plans(child_id, enabled, exam_date);
  CREATE TABLE IF NOT EXISTS exam_study_plan_days (
    plan_id TEXT NOT NULL,
    child_id TEXT NOT NULL,
    day TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'focus',
    units_json TEXT NOT NULL DEFAULT '[]',
    focus_label TEXT NOT NULL DEFAULT '',
    set_size INTEGER NOT NULL DEFAULT 10,
    status TEXT NOT NULL DEFAULT 'pending',
    score INTEGER,
    total INTEGER,
    done_at TEXT,
    PRIMARY KEY (plan_id, day)
  );
  CREATE INDEX IF NOT EXISTS idx_exam_study_plan_days_child ON exam_study_plan_days(child_id, day);
`;

let schemaReady = false;
export function ensureExamStudyPlanSchema() {
  if (schemaReady) return;
  ensureLearningSchema();
  ensureFinalsSchema();
  getDb().exec(EXAM_STUDY_PLAN_DDL);
  schemaReady = true;
}
function db() {
  ensureExamStudyPlanSchema();
  return getDb();
}
const nowIso = () => new Date().toISOString();

/** Furthest exam date a plan can target (a school term, generously). */
export const EXAM_PLAN_MAX_DAYS_AHEAD = 180;

// ============================================================================ weakness per unit

/**
 * Per-unit weakness inside one subject, from what Rafiq already recorded:
 * spaced-repetition lapses on the unit's questions, weak-word wrongs
 * (English), and low practice scores. Same evidence idea as finals revision,
 * one level down. A subject with no units is treated as one unit (itself).
 */
export function computeUnitWeakness(childId: string, subjectId: string): PlanUnitWeakness[] {
  const folders = visibleFolders(childId);
  const subject = folders.find((f) => f.id === subjectId && f.kind === "subject");
  if (!subject) return [];
  const options = getExamOptions(childId).find((s) => s.id === subjectId);
  const units = folders.filter((f) => f.parent_id === subject.id && f.kind === "unit");
  const targets = units.length
    ? units.map((u) => ({ id: u.id, name: u.name, questions: options?.units.find((o) => o.id === u.id)?.questions ?? 0 }))
    : [{ id: subject.id, name: subject.name, questions: options?.questions ?? 0 }];
  const d = db();
  return targets.map((unit) => {
    const folderIds = descendantsOf(unit.id, folders);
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
    const evidence = review.items + words.weak_words + practice.sessions;
    const pctPenalty = practice.sessions >= 2 && practice.pct !== null ? Math.max(0, 85 - practice.pct) / 5 : 0;
    const weakness = evidence >= PLAN_EVIDENCE_MIN ? review.lapses + words.wrongs * 0.5 + pctPenalty : 0;
    return {
      unitId: unit.id,
      name: unit.name,
      weakness: Math.round(weakness * 10) / 10,
      evidence,
      questions: unit.questions,
    };
  });
}

// ============================================================================ plan storage

export interface ExamStudyPlanDayView {
  day: string;
  weekday: string;
  kind: "focus" | "final";
  units: ExamPlanDayUnit[];
  focusLabel: string;
  setSize: number;
  status: string;
  score: number | null;
  total: number | null;
  doneAt: string | null;
}

export interface ExamStudyPlanView {
  id: string;
  childId: string;
  subjectFolderId: string;
  subjectName: string;
  subjectType: string;
  examDate: string;
  examWeekday: string;
  enabled: boolean;
  createdBy: string;
  countdownLabel: string;
  calendarDaysLeft: number;
  studyDaysLeft: number;
  days: ExamStudyPlanDayView[];
  units: PlanUnitWeakness[];
}

interface PlanRow {
  id: string;
  child_id: string;
  subject_folder_id: string;
  subject_name: string;
  subject_type: string;
  exam_date: string;
  enabled: number;
  created_by: string;
}

/** Study days available for revision: today up to the day before the exam, Fridays out. */
export function revisionDaysBeforeExam(today: string, examDate: string): string[] {
  if (examDate < today) return [];
  if (examDate === today) return isFriday(today) ? [] : [today];
  return studyDaysBetween(today, addDays(examDate, -1));
}

function planView(row: PlanRow, today: string): ExamStudyPlanView {
  const rows = db()
    .prepare("SELECT * FROM exam_study_plan_days WHERE plan_id = ? ORDER BY day ASC")
    .all(row.id) as Array<Record<string, unknown>>;
  const days = rows.map((r) => ({
    day: String(r.day),
    weekday: arabicWeekday(String(r.day)),
    kind: (r.kind === "final" ? "final" : "focus") as "focus" | "final",
    units: JSON.parse(String(r.units_json || "[]")) as ExamPlanDayUnit[],
    focusLabel: String(r.focus_label || ""),
    setSize: Number(r.set_size),
    status: String(r.status),
    score: r.score === null || r.score === undefined ? null : Number(r.score),
    total: r.total === null || r.total === undefined ? null : Number(r.total),
    doneAt: (r.done_at as string | null) ?? null,
  }));
  return {
    id: row.id,
    childId: row.child_id,
    subjectFolderId: row.subject_folder_id,
    subjectName: row.subject_name,
    subjectType: row.subject_type,
    examDate: row.exam_date,
    examWeekday: arabicWeekday(row.exam_date),
    enabled: row.enabled === 1,
    createdBy: row.created_by,
    countdownLabel: examCountdownLabel(today, row.exam_date),
    calendarDaysLeft: calendarDaysUntil(today, row.exam_date),
    studyDaysLeft: days.filter((d) => d.day >= today && d.status !== "done").length,
    days,
    units: computeUnitWeakness(row.child_id, row.subject_folder_id),
  };
}

export function getExamStudyPlan(childId: string, planId: string, today: string = dayKey()): ExamStudyPlanView | null {
  const row = db()
    .prepare("SELECT * FROM exam_study_plans WHERE id = ? AND child_id = ?")
    .get(planId, childId) as PlanRow | undefined;
  return row ? planView(row, today) : null;
}

/** Enabled plans for the child, nearest exam first (past exams drop off after their day). */
export function listExamStudyPlans(childId: string, today: string = dayKey()): ExamStudyPlanView[] {
  const rows = db()
    .prepare(
      "SELECT * FROM exam_study_plans WHERE child_id = ? AND enabled = 1 AND exam_date >= ? ORDER BY exam_date ASC, created_at ASC"
    )
    .all(childId, today) as unknown as PlanRow[];
  return rows.map((r) => planView(r, today));
}

/**
 * Create a plan for one exam (subject + date). The subject must be one the
 * child can actually see with questions (same options as the mock exam), the
 * date must be today or later, and there must be at least one study day
 * (Saturday–Thursday) to revise on. Replaces any enabled plan for the same
 * subject (disabled, not deleted).
 */
export function createExamStudyPlan(
  childId: string,
  subjectId: string,
  examDate: string,
  createdBy: "parent" | "child" = "child",
  today: string = dayKey()
): { plan: ExamStudyPlanView } | { error: string } {
  if (!isValidDayKey(examDate)) return { error: "تاريخ الامتحان مش صحيح" };
  if (examDate < today) return { error: "تاريخ الامتحان عدى خلاص، اختار تاريخ جاي" };
  if (calendarDaysUntil(today, examDate) > EXAM_PLAN_MAX_DAYS_AHEAD) {
    return { error: "تاريخ الامتحان بعيد قوي، الخطة بتتعمل لامتحان في خلال ٦ شهور" };
  }
  const subject = getExamOptions(childId).find((s) => s.id === subjectId);
  if (!subject) return { error: "المادة مش موجودة أو مفيهاش أسئلة كفاية" };
  const studyDays = revisionDaysBeforeExam(today, examDate);
  if (studyDays.length === 0) {
    return { error: "مفيش أيام مذاكرة قبل الامتحان (الجمعة إجازة) — جرّب امتحان تجريبي على طول" };
  }
  const units = computeUnitWeakness(childId, subjectId);
  const schedule = buildExamStudySchedule(units, studyDays);
  if (schedule.length === 0) return { error: "مفيش أسئلة في المادة دي علشان نعمل خطة" };

  const d = db();
  const now = nowIso();
  const id = `plan-${crypto.randomUUID().slice(0, 12)}`;
  d.prepare("UPDATE exam_study_plans SET enabled = 0, updated_at = ? WHERE child_id = ? AND subject_folder_id = ? AND enabled = 1").run(
    now, childId, subjectId
  );
  d.prepare(
    `INSERT INTO exam_study_plans (id, child_id, subject_folder_id, subject_name, subject_type, exam_date, enabled, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`
  ).run(id, childId, subject.id, subject.name, subject.subject_type, examDate, createdBy, now, now);
  const insert = d.prepare(
    `INSERT INTO exam_study_plan_days (plan_id, child_id, day, kind, units_json, focus_label, set_size, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')`
  );
  for (const day of schedule) {
    insert.run(id, childId, day.day, day.kind, JSON.stringify(day.units), day.focusLabel, day.setSize);
  }
  return { plan: getExamStudyPlan(childId, id, today)! };
}

/** Enable/disable a plan (scoped to the child; days and progress are kept). */
export function setExamStudyPlanEnabled(childId: string, planId: string, enabled: boolean): boolean {
  const res = db()
    .prepare("UPDATE exam_study_plans SET enabled = ?, updated_at = ? WHERE id = ? AND child_id = ?")
    .run(enabled ? 1 : 0, nowIso(), planId, childId);
  return Number(res.changes) > 0;
}

// ============================================================================ today's plan (نقطة تكامل «النهارده»)

export interface TodayExamPlanItem {
  planId: string;
  subjectName: string;
  subjectFolderId: string;
  examDate: string;
  countdownLabel: string;
  calendarDaysLeft: number;
  studyDaysLeft: number;
  kind: "focus" | "final";
  focusLabel: string;
  units: ExamPlanDayUnit[];
  setSize: number;
  status: string;
  /** Where the child does today's set. */
  href: string;
}

export interface TodayExamStudyPlan {
  day: string;
  weekday: string;
  /** One entry per enabled plan that has a revision day today, nearest exam first. */
  items: TodayExamPlanItem[];
}

/**
 * خطة النهارده: today's revision for every upcoming exam plan.
 * Returns null on Fridays (إجازة), when no plan is on, or when today is not
 * a revision day in any plan — «النهارده» simply shows nothing then.
 * This is the function/endpoint the home integration should call.
 */
export function getTodayExamStudyPlan(childId: string, day: string = dayKey()): TodayExamStudyPlan | null {
  if (isFriday(day)) return null;
  const rows = db()
    .prepare(
      `SELECT p.*, d.kind AS day_kind, d.units_json, d.focus_label, d.set_size, d.status AS day_status
       FROM exam_study_plans p JOIN exam_study_plan_days d ON d.plan_id = p.id AND d.day = ?
       WHERE p.child_id = ? AND p.enabled = 1 AND p.exam_date >= ?
       ORDER BY p.exam_date ASC, p.created_at ASC`
    )
    .all(day, childId, day) as Array<Record<string, unknown>>;
  if (rows.length === 0) return null;
  return {
    day,
    weekday: arabicWeekday(day),
    items: rows.map((r) => {
      const plan = planView(r as unknown as PlanRow, day);
      return {
        planId: String(r.id),
        subjectName: String(r.subject_name),
        subjectFolderId: String(r.subject_folder_id),
        examDate: String(r.exam_date),
        countdownLabel: plan.countdownLabel,
        calendarDaysLeft: plan.calendarDaysLeft,
        studyDaysLeft: plan.studyDaysLeft,
        kind: (r.day_kind === "final" ? "final" : "focus") as "focus" | "final",
        focusLabel: String(r.focus_label || ""),
        units: JSON.parse(String(r.units_json || "[]")) as ExamPlanDayUnit[],
        setSize: Number(r.set_size),
        status: String(r.day_status),
        href: `/exam-plan?plan=${encodeURIComponent(String(r.id))}`,
      };
    }),
  };
}

// ============================================================================ daily set

export type ExamPlanSetItem =
  | { kind: "question"; id: string; question_type: string; prompt: string; options: string[]; answer: string; unit: string }
  | { kind: "word"; id: string; word: string; options: string[]; answer: string; unit: string };

export interface ExamPlanDaySet {
  planId: string;
  day: string;
  weekday: string;
  kind: "focus" | "final";
  subjectName: string;
  examDate: string;
  countdownLabel: string;
  focusLabel: string;
  status: string;
  items: ExamPlanSetItem[];
}

function dayRow(childId: string, planId: string, day: string) {
  return db()
    .prepare(
      `SELECT p.subject_name, p.subject_type, p.exam_date, p.enabled,
              d.kind, d.units_json, d.focus_label, d.set_size, d.status
       FROM exam_study_plans p JOIN exam_study_plan_days d ON d.plan_id = p.id
       WHERE p.id = ? AND p.child_id = ? AND d.day = ?`
    )
    .get(planId, childId, day) as Record<string, unknown> | undefined;
}

/** Today's (or a given day's) short set for a plan: weak items first, like finals. */
export function getExamPlanDaySet(childId: string, planId: string, day: string = dayKey()): ExamPlanDaySet | null {
  if (isFriday(day)) return null;
  const row = dayRow(childId, planId, day);
  if (!row || Number(row.enabled) !== 1) return null;
  const units = JSON.parse(String(row.units_json || "[]")) as ExamPlanDayUnit[];
  const folders = visibleFolders(childId);
  const folderIds = [...new Set(units.flatMap((u) => descendantsOf(u.unitId, folders)))];
  const setSize = Number(row.set_size);
  const seed = `exam-plan:${planId}:${day}`;
  const d = db();
  const items: ExamPlanSetItem[] = [];

  if (String(row.subject_type) === "english" && folderIds.length) {
    const ph = placeholders(folderIds.length);
    const words = d
      .prepare(
        `SELECT v.id, v.word, v.meaning_ar, f.name AS unit
         FROM word_progress wp JOIN vocab_words v ON v.id = wp.word_id JOIN folders f ON f.id = v.folder_id
         WHERE wp.child_id = ? AND wp.wrong_count > 0 AND v.folder_id IN (${ph})
         ORDER BY wp.wrong_count DESC, wp.mastery_level ASC LIMIT ?`
      )
      .all(childId, ...folderIds, Math.ceil(setSize / 2)) as Array<{ id: string; word: string; meaning_ar: string; unit: string }>;
    if (words.length) {
      const meanings = (
        d.prepare(`SELECT meaning_ar FROM vocab_words WHERE folder_id IN (${ph})`).all(...folderIds) as Array<{ meaning_ar: string }>
      ).map((r) => r.meaning_ar);
      for (const w of words) {
        const rand = seededRandom(`${seed}:word:${w.id}`);
        const distractors = [...new Set(meanings.filter((m) => m && m !== w.meaning_ar))].sort(() => rand() - 0.5).slice(0, 3);
        items.push({
          kind: "word",
          id: w.id,
          word: w.word,
          options: [w.meaning_ar, ...distractors].sort(() => rand() - 0.5),
          answer: w.meaning_ar,
          unit: w.unit,
        });
      }
    }
  }

  if (folderIds.length && items.length < setSize) {
    const ph = placeholders(folderIds.length);
    const rows = d
      .prepare(
        `SELECT q.id, q.question_type, q.prompt, q.options_json, q.correct_answer, f.name AS unit,
                coalesce(ir.lapses, 0) AS lapses, coalesce(ir.last_result, 1) AS last_result,
                CASE WHEN ir.due_at IS NOT NULL AND ir.due_at <= ? THEN 0 ELSE 1 END AS not_due
         FROM questions q JOIN folders f ON f.id = q.folder_id
         LEFT JOIN item_reviews ir ON ir.child_id = ? AND ir.item_type = 'question' AND ir.item_id = q.id
         WHERE q.folder_id IN (${ph})
         ORDER BY lapses DESC, last_result ASC, not_due ASC, q.id ASC`
      )
      .all(nowIso(), childId, ...folderIds) as Array<{
      id: string; question_type: string; prompt: string; options_json: string; correct_answer: string; unit: string; lapses: number;
    }>;
    const pool = rows.map((r) => r.correct_answer).filter(Boolean);
    const weak = rows.filter((r) => r.lapses > 0);
    const rest = rows.filter((r) => r.lapses === 0);
    const rand = seededRandom(seed);
    for (let i = rest.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [rest[i], rest[j]] = [rest[j], rest[i]];
    }
    for (const r of [...weak, ...rest]) {
      if (items.length >= setSize) break;
      const options = parseOptions(r.options_json);
      if (isCorruptChoiceQuestion({ question_type: r.question_type, options, correct_answer: r.correct_answer })) continue;
      const ensured = ensureChoiceQuestion(
        { id: r.id, question_type: r.question_type, prompt: r.prompt, options, correct_answer: r.correct_answer },
        pool,
        `${seed}:${r.id}`
      );
      if (!ensured) continue;
      items.push({
        kind: "question",
        id: r.id,
        question_type: ensured.question_type,
        prompt: r.prompt,
        options: ensured.options,
        answer: r.correct_answer,
        unit: r.unit,
      });
    }
  }

  return {
    planId,
    day,
    weekday: arabicWeekday(day),
    kind: row.kind === "final" ? "final" : "focus",
    subjectName: String(row.subject_name),
    examDate: String(row.exam_date),
    countdownLabel: examCountdownLabel(day, String(row.exam_date)),
    focusLabel: String(row.focus_label || ""),
    status: String(row.status),
    items: items.slice(0, setSize),
  };
}

export interface ExamPlanAnswer {
  kind: "question" | "word";
  id: string;
  correct: boolean;
}

/**
 * Record a finished day into the existing review systems and mark it done
 * with its score. Idempotent: completing an already-done day changes nothing
 * (progress is never double-recorded).
 */
export function completeExamPlanDay(
  childId: string,
  planId: string,
  day: string,
  answers: ExamPlanAnswer[]
): { done: boolean; alreadyDone?: boolean } {
  if (isFriday(day)) return { done: false };
  const row = dayRow(childId, planId, day);
  if (!row || Number(row.enabled) !== 1) return { done: false };
  if (String(row.status) === "done") return { done: true, alreadyDone: true };
  const clean = (Array.isArray(answers) ? answers : []).slice(0, 40);
  for (const a of clean) {
    if (a.kind === "question") recordItemReview(childId, "question", String(a.id), Boolean(a.correct), "exam-study-plan");
    else if (a.kind === "word") recordWordProgress(String(a.id), Boolean(a.correct), "exam-study-plan", childId);
  }
  const score = clean.filter((a) => a.correct).length;
  db()
    .prepare(
      "UPDATE exam_study_plan_days SET status = 'done', score = ?, total = ?, done_at = ? WHERE plan_id = ? AND day = ?"
    )
    .run(score, clean.length, nowIso(), planId, day);
  return { done: true };
}
