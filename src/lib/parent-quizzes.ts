import crypto from "node:crypto";
import { dayKey } from "./dates";
import { getChildById, getDb, getSetting, libraryIdForChild, recordPracticeSession, setSetting } from "./db";
import { awardActivityXp, awardSessionXp } from "./gamification";
import { normalizeAnswer } from "./learn-shared";
import {
  descendantsOf,
  parseOptions,
  placeholders,
  recordItemReview,
  shuffle,
  visibleFolders,
} from "./learning";
import { CHOICE_ONLY_SQL, ensureChoiceQuestion, isChoiceQuestionRow, isCorruptChoiceQuestion } from "./quiz-choice-helper";

/**
 * Parent-made quizzes. A parent builds a quiz (questions drawn from the shared grade library + optional
 * hand-written MCQs), assigns it to some of their own children, and sees each child's result.
 *
 * Additive only: three new tables, created lazily. Questions are copied into the quiz when it is created, so
 * later edits to the question bank never change an assigned quiz or its past results.
 *
 * Feature flag: visible to the owner account (and the children the owner assigns quizzes to) unless it is
 * switched on for everyone — env PARENT_QUIZZES_ALL=1 or the app setting `parent_quizzes_all` = "1".
 */

export const PARENT_QUIZZES_DDL = `
  CREATE TABLE IF NOT EXISTS parent_quizzes (
    id TEXT PRIMARY KEY,
    parent_id TEXT NOT NULL,
    title TEXT NOT NULL,
    library_id TEXT NOT NULL DEFAULT '',
    subject_folder_id TEXT NOT NULL DEFAULT '',
    subject_name TEXT NOT NULL DEFAULT '',
    subject_type TEXT NOT NULL DEFAULT 'other',
    units_json TEXT NOT NULL DEFAULT '[]',
    bank_count INTEGER NOT NULL DEFAULT 0,
    custom_count INTEGER NOT NULL DEFAULT 0,
    time_limit_sec INTEGER,
    due_at TEXT,
    status TEXT NOT NULL DEFAULT 'active',
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_parent_quizzes_parent ON parent_quizzes(parent_id, created_at);
  CREATE TABLE IF NOT EXISTS parent_quiz_questions (
    id TEXT PRIMARY KEY,
    quiz_id TEXT NOT NULL,
    position INTEGER NOT NULL DEFAULT 0,
    source TEXT NOT NULL DEFAULT 'bank',
    bank_question_id TEXT,
    question_type TEXT NOT NULL DEFAULT 'mcq',
    prompt TEXT NOT NULL,
    options_json TEXT NOT NULL DEFAULT '[]',
    correct_answer TEXT NOT NULL,
    explanation_ar TEXT NOT NULL DEFAULT '',
    unit_name TEXT NOT NULL DEFAULT ''
  );
  CREATE INDEX IF NOT EXISTS idx_parent_quiz_questions_quiz ON parent_quiz_questions(quiz_id, position);
  CREATE TABLE IF NOT EXISTS parent_quiz_assignments (
    id TEXT PRIMARY KEY,
    quiz_id TEXT NOT NULL,
    child_id TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    assigned_at TEXT NOT NULL,
    started_at TEXT,
    finished_at TEXT,
    score INTEGER NOT NULL DEFAULT 0,
    total INTEGER NOT NULL DEFAULT 0,
    duration_sec INTEGER NOT NULL DEFAULT 0,
    late INTEGER NOT NULL DEFAULT 0,
    timed_out INTEGER NOT NULL DEFAULT 0,
    answers_json TEXT NOT NULL DEFAULT '{}',
    xp INTEGER NOT NULL DEFAULT 0,
    UNIQUE(quiz_id, child_id)
  );
  CREATE INDEX IF NOT EXISTS idx_parent_quiz_assignments_child ON parent_quiz_assignments(child_id, status);
  CREATE TABLE IF NOT EXISTS parent_quiz_attempts (
    id TEXT PRIMARY KEY,
    assignment_id TEXT NOT NULL,
    attempt_no INTEGER NOT NULL,
    score INTEGER NOT NULL DEFAULT 0,
    total INTEGER NOT NULL DEFAULT 0,
    duration_sec INTEGER NOT NULL DEFAULT 0,
    late INTEGER NOT NULL DEFAULT 0,
    timed_out INTEGER NOT NULL DEFAULT 0,
    answers_json TEXT NOT NULL DEFAULT '{}',
    xp INTEGER NOT NULL DEFAULT 0,
    started_at TEXT,
    finished_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_parent_quiz_attempts_assignment ON parent_quiz_attempts(assignment_id, attempt_no);
`;

let schemaReady = false;
export function ensureParentQuizzesSchema() {
  if (schemaReady) return;
  getDb().exec(PARENT_QUIZZES_DDL);
  schemaReady = true;
}
function db() {
  ensureParentQuizzesSchema();
  return getDb();
}

const nowIso = () => new Date().toISOString();

// ============================================================================ feature flag

export const PARENT_QUIZZES_SETTING = "parent_quizzes_all";

/** True when the feature is switched on for every parent (env var or app setting). */
export function parentQuizzesForEveryone(): boolean {
  const env = (process.env.PARENT_QUIZZES_ALL || "").trim().toLowerCase();
  if (env === "1" || env === "true") return true;
  return getSetting(PARENT_QUIZZES_SETTING) === "1";
}

export function parentQuizzesFlagSource(): "env" | "setting" | "off" {
  const env = (process.env.PARENT_QUIZZES_ALL || "").trim().toLowerCase();
  if (env === "1" || env === "true") return "env";
  return getSetting(PARENT_QUIZZES_SETTING) === "1" ? "setting" : "off";
}

export function setParentQuizzesForEveryone(on: boolean) {
  setSetting(PARENT_QUIZZES_SETTING, on ? "1" : "0");
}

/** The feature is visible to the owner account, or to any parent once it is on for everyone. */
export function parentQuizzesEnabledFor(parent: { role: string } | null | undefined): boolean {
  if (!parent) return false;
  return parent.role === "owner" || parentQuizzesForEveryone();
}

/**
 * SQL fragment + params: only quizzes made by an owner account count while
 * the feature is not on for everyone — plus class quizzes (teacher-classes)
 * for a student whose membership is still approved, while the teacher flag
 * is on, even if the parent-quizzes flag is off. A withdrawn/rejected
 * student therefore cannot see or solve class quizzes anymore. The class
 * tables are created lazily by teacher-classes.ts, so their existence is
 * checked first (no circular import).
 */
function visibilityClause(alias: string, childId?: string): { sql: string; params: Array<number | string> } {
  const base = `(? = 1 OR ${alias}.parent_id IN (SELECT id FROM parents WHERE role = 'owner')`;
  const params: Array<number | string> = [parentQuizzesForEveryone() ? 1 : 0];
  if (childId) {
    const hasClassTables = getDb()
      .prepare("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = 'class_quizzes'")
      .get();
    if (hasClassTables) {
      const env = (process.env.TEACHER_CLASSES || "").trim().toLowerCase();
      const teacherFlag = env === "1" || env === "true" || getSetting("teacher_classes_enabled") === "1" ? 1 : 0;
      params.push(teacherFlag, childId);
      let sql = `${base} OR (? = 1 AND EXISTS (
          SELECT 1 FROM class_quizzes cq
          JOIN class_members cm ON cm.class_id = cq.class_id
          WHERE cq.quiz_id = ${alias}.id AND cm.child_id = ? AND cm.status = 'approved'
        )))`;
      // Competition quizzes (teacher-classes phase 2) stay hidden until the
      // competition starts, and after it ends only a finished assignment
      // remains visible (for review) — no late starts.
      const hasCompetitions = getDb()
        .prepare("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = 'class_competitions'")
        .get();
      if (hasCompetitions) {
        const now = nowIso();
        params.push(now, now, childId);
        sql += ` AND NOT EXISTS (
          SELECT 1 FROM class_competitions cc
          WHERE cc.quiz_id = ${alias}.id
            AND (? < cc.starts_at OR (? > cc.ends_at AND NOT EXISTS (
              SELECT 1 FROM parent_quiz_assignments pa
              WHERE pa.quiz_id = ${alias}.id AND pa.child_id = ? AND pa.status = 'done'
            )))
        )`;
      }
      return { sql, params };
    }
  }
  return { sql: `${base})`, params };
}

// ============================================================================ types

export interface QuizUnitOption {
  id: string;
  name: string;
  questions: number;
}
export interface QuizSubjectOption {
  id: string;
  name: string;
  subject_type: string;
  color: string;
  questions: number;
  units: QuizUnitOption[];
}

export interface CustomQuestionInput {
  prompt: string;
  options: string[];
  /** index into options */
  correct: number;
  explanation?: string;
}

export interface CreateQuizInput {
  title: string;
  subjectId: string;
  unitIds: string[];
  bankCount: number;
  custom: CustomQuestionInput[];
  /** YYYY-MM-DD, end of that day Riyadh time */
  dueDate?: string | null;
  timeLimitMin?: number | null;
  childIds: string[];
}

interface QuizRow {
  id: string;
  parent_id: string;
  title: string;
  library_id: string;
  subject_folder_id: string;
  subject_name: string;
  subject_type: string;
  units_json: string;
  bank_count: number;
  custom_count: number;
  time_limit_sec: number | null;
  due_at: string | null;
  status: string;
  created_at: string;
}

interface QuestionRow {
  id: string;
  quiz_id: string;
  position: number;
  source: string;
  bank_question_id: string | null;
  question_type: string;
  prompt: string;
  options_json: string;
  correct_answer: string;
  explanation_ar: string;
  unit_name: string;
}

interface AssignmentRow {
  id: string;
  quiz_id: string;
  child_id: string;
  status: string;
  assigned_at: string;
  started_at: string | null;
  finished_at: string | null;
  score: number;
  total: number;
  duration_sec: number;
  late: number;
  timed_out: number;
  answers_json: string;
  xp: number;
}

const pctOf = (score: number, total: number) => (total > 0 ? Math.round((score / total) * 100) : 0);

function parseAnswers(json: string): Record<string, string> {
  try {
    const v = JSON.parse(json);
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function sanitizeAnswers(raw: unknown, allowed: Set<string>): Record<string, string> {
  const out: Record<string, string> = {};
  if (raw && typeof raw === "object") {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (allowed.has(k) && typeof v === "string" && v !== "") out[k] = v.slice(0, 300);
    }
  }
  return out;
}

/**
 * Merge a payload with answers already saved on the server. Answers lock
 * on first selection, so saved wins and the payload only fills gaps — an
 * empty save/submit payload can never erase saved work.
 */
function mergeSavedAnswers(savedJson: string, raw: unknown, allowed: Set<string>): Record<string, string> {
  return { ...sanitizeAnswers(raw, allowed), ...sanitizeAnswers(parseAnswers(savedJson), allowed) };
}

// ============================================================================ parent: options + create

/** Subjects and units (with question counts) of the library a child reads from. */
export function getQuizOptions(childId: string): QuizSubjectOption[] {
  const d = db();
  const folders = visibleFolders(childId);
  const ids = folders.map((f) => f.id);
  if (!ids.length) return [];
  // Count only questions that can actually be drawn and shown: choice
  // questions whose correct answer is among the options (corrupt ones are
  // skipped everywhere else, so they must not inflate the available count).
  const counts = new Map<string, number>();
  for (const r of d
    .prepare(`SELECT folder_id, question_type, options_json, correct_answer FROM questions WHERE folder_id IN (${placeholders(ids.length)}) AND ${CHOICE_ONLY_SQL}`)
    .all(...ids) as Array<{ folder_id: string; question_type: string; options_json: string; correct_answer: string }>) {
    if (!isChoiceQuestionRow(r.question_type, parseOptions(r.options_json)) || !isShownQuestion(r)) continue;
    counts.set(r.folder_id, (counts.get(r.folder_id) || 0) + 1);
  }
  const total = (root: string) => descendantsOf(root, folders).reduce((s, id) => s + (counts.get(id) || 0), 0);
  const out: QuizSubjectOption[] = [];
  for (const s of folders.filter((f) => f.kind === "subject")) {
    const units = folders
      .filter((f) => f.parent_id === s.id && f.kind === "unit")
      .map((u) => ({ id: u.id, name: u.name, questions: total(u.id) }));
    out.push({ id: s.id, name: s.name, subject_type: s.subject_type, color: s.color, questions: total(s.id), units });
  }
  return out;
}

function cleanText(v: unknown, max: number): string {
  return String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

export interface CreateQuizOptions {
  /** Teacher class quiz: assign only these approved class members (max 60),
   *  link the quiz in class_quizzes, and skip the parent-quizzes flag (the
   *  teacher-classes flag is checked by the caller). Bank questions still
   *  need one unified grade; hand-written questions work with mixed grades
   *  and without a library subject. */
  classId?: string;
  allowedChildIds?: string[];
  subjectName?: string;
}

export function createParentQuiz(
  parent: { id: string; role: string },
  input: CreateQuizInput,
  opts: CreateQuizOptions = {}
): { id: string; bankShort: number; assigned: number } | { error: string } {
  const classMode = Boolean(opts.classId);
  if (!classMode && !parentQuizzesEnabledFor(parent)) return { error: "الميزة دي مش متاحة لحسابك" };
  const d = db();

  const title = cleanText(input.title, 120);
  if (!title) return { error: "اكتب عنوان للاختبار" };

  const childIds = [...new Set((input.childIds || []).map(String))].slice(0, classMode ? 60 : 20);
  if (!childIds.length) return { error: "اختر طفل واحد على الأقل" };
  const children = childIds.map((id) => getChildById(id));
  if (classMode) {
    const allowed = new Set(opts.allowedChildIds || []);
    if (children.some((c) => !c) || childIds.some((id) => !allowed.has(id))) {
      return { error: "اختيار الطلاب غير صحيح" };
    }
  } else if (children.some((c) => !c || c.parent_id !== parent.id)) {
    return { error: "اختيار الأطفال غير صحيح" };
  }
  const bankWantEarly = Math.max(0, Math.min(50, Math.round(Number(input.bankCount) || 0)));
  const libs = new Set(childIds.map((id) => libraryIdForChild(id) || id));
  if (libs.size > 1 && (!classMode || bankWantEarly > 0)) {
    return { error: "الأطفال دول في صفوف مختلفة. اعمل اختبار منفصل لكل صف" };
  }

  const folders = visibleFolders(childIds[0]);
  const foundSubject = folders.find((f) => f.id === input.subjectId && f.kind === "subject");
  // Hand-written class quiz: no library subject needed (mixed grades / empty bank).
  const subject =
    foundSubject ||
    (classMode && bankWantEarly === 0
      ? { id: "", name: cleanText(opts.subjectName, 60) || "فصل", subject_type: "other" as const }
      : null);
  if (!subject) return { error: "المادة غير موجودة" };
  const allUnits = folders.filter((f) => f.parent_id === subject.id && f.kind === "unit");
  const wantedUnits = (input.unitIds || []).map(String);
  const chosen = wantedUnits.length ? allUnits.filter((u) => wantedUnits.includes(u.id)) : [];
  if (wantedUnits.length && chosen.length !== new Set(wantedUnits).size) return { error: "بعض الدروس غير موجودة في هذه المادة" };

  const bankWant = Math.max(0, Math.min(50, Math.round(Number(input.bankCount) || 0)));

  const custom: CustomQuestionInput[] = [];
  for (const c of (input.custom || []).slice(0, 30)) {
    const prompt = cleanText(c.prompt, 300);
    const options = (Array.isArray(c.options) ? c.options : []).map((o) => cleanText(o, 160)).filter(Boolean);
    const uniq = new Set(options.map((o) => normalizeAnswer(o)));
    if (prompt.length < 3) return { error: "نص سؤال مكتوب ناقص" };
    if (options.length < 2 || options.length > 6) return { error: "كل سؤال محتاج من 2 إلى 6 اختيارات" };
    if (uniq.size !== options.length) return { error: "فيه اختيارات مكررة في أحد الأسئلة" };
    const correct = Math.round(Number(c.correct));
    if (!Number.isInteger(correct) || correct < 0 || correct >= (Array.isArray(c.options) ? c.options.length : 0)) return { error: "حدد الإجابة الصحيحة لكل سؤال" };
    // correct index refers to the original (unfiltered) list; resolve it to its text
    const correctText = cleanText(c.options[correct], 160);
    if (!correctText) return { error: "الإجابة الصحيحة فاضية" };
    custom.push({ prompt, options, correct: options.indexOf(correctText), explanation: cleanText(c.explanation, 400) });
  }
  if (custom.some((c) => c.correct < 0)) return { error: "حدد الإجابة الصحيحة لكل سؤال" };
  if (bankWant + custom.length < 1) return { error: "ضيف أسئلة من البنك أو اكتب سؤال بإيدك" };
  if (bankWant + custom.length > 60) return { error: "الحد الأقصى 60 سؤال في الاختبار" };

  let dueAt: string | null = null;
  if (input.dueDate) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.dueDate) || Number.isNaN(Date.parse(`${input.dueDate}T12:00:00+03:00`))) return { error: "تاريخ التسليم غير صحيح" };
    if (input.dueDate < dayKey()) return { error: "تاريخ التسليم فات" };
    dueAt = new Date(`${input.dueDate}T23:59:59+03:00`).toISOString();
  }
  let timeLimitSec: number | null = null;
  if (input.timeLimitMin !== null && input.timeLimitMin !== undefined && Number(input.timeLimitMin) > 0) {
    const m = Math.round(Number(input.timeLimitMin));
    if (m < 1 || m > 180) return { error: "الوقت لازم يكون من 1 إلى 180 دقيقة" };
    timeLimitSec = m * 60;
  }

  // Draw the bank questions evenly over the chosen lessons (or the whole subject), shuffled.
  const picked: Array<{ id: string; question_type: string; prompt: string; options_json: string; correct_answer: string; explanation_ar: string; unit: string }> = [];
  let bankShort = 0;
  if (bankWant > 0) {
    const buckets: Array<{ unit: string; rows: typeof picked }> = [];
    const pull = (folderIds: string[], unitName: string) => {
      const rows = (d
        .prepare(
          `SELECT id, question_type, prompt, options_json, correct_answer, explanation_ar FROM questions WHERE folder_id IN (${placeholders(folderIds.length)}) AND ${CHOICE_ONLY_SQL}`
        )
        .all(...folderIds) as Array<Omit<(typeof picked)[number], "unit">>)
        .filter((r) => isChoiceQuestionRow(r.question_type, parseOptions(r.options_json)) && isShownQuestion(r))
        .map((r) => ({ ...r, unit: unitName }));
      if (rows.length) buckets.push({ unit: unitName, rows: shuffle(rows) });
    };
    if (chosen.length) {
      for (const u of chosen) pull(descendantsOf(u.id, folders), u.name);
    } else {
      for (const u of allUnits) pull(descendantsOf(u.id, folders), u.name);
      pull([subject.id], subject.name);
    }
    if (!buckets.length) return { error: "مفيش أسئلة جاهزة في الدروس دي. اكتب أسئلتك بإيدك أو اختار دروس تانية" };
    let progress = true;
    while (picked.length < bankWant && progress) {
      progress = false;
      for (const b of buckets) {
        const r = b.rows.shift();
        if (r && picked.length < bankWant) {
          picked.push(r);
          progress = true;
        }
      }
    }
    bankShort = bankWant - picked.length;
  }

  const id = `pq-${crypto.randomUUID().slice(0, 12)}`;
  const created = nowIso();
  const unitsMeta = chosen.length ? chosen.map((u) => ({ id: u.id, name: u.name })) : [];
  const items: Array<Omit<QuestionRow, "id" | "quiz_id" | "position">> = [
    ...picked.map((p) => {
      const opts = p.question_type === "true_false" ? ["صح", "خطأ"] : p.question_type === "fill_blank" ? [] : parseOptions(p.options_json);
      return {
        source: "bank",
        bank_question_id: p.id,
        question_type: p.question_type,
        prompt: p.prompt,
        options_json: JSON.stringify(opts),
        correct_answer: p.correct_answer,
        explanation_ar: p.explanation_ar,
        unit_name: p.unit,
      };
    }),
    ...custom.map((c) => ({
      source: "custom",
      bank_question_id: null,
      question_type: "mcq",
      prompt: c.prompt,
      options_json: JSON.stringify(c.options),
      correct_answer: c.options[c.correct],
      explanation_ar: c.explanation || "",
      unit_name: classMode ? "سؤال من المدرس" : "سؤال من ولي الأمر",
    })),
  ];
  const order = shuffle(items);

  d.exec("BEGIN");
  try {
    d.prepare(
      `INSERT INTO parent_quizzes (id, parent_id, title, library_id, subject_folder_id, subject_name, subject_type, units_json, bank_count, custom_count, time_limit_sec, due_at, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`
    ).run(id, parent.id, title, [...libs][0], subject.id, subject.name, subject.subject_type, JSON.stringify(unitsMeta), picked.length, custom.length, timeLimitSec, dueAt, created);
    const insQ = d.prepare(
      `INSERT INTO parent_quiz_questions (id, quiz_id, position, source, bank_question_id, question_type, prompt, options_json, correct_answer, explanation_ar, unit_name)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    order.forEach((q, i) =>
      insQ.run(`pqq-${crypto.randomUUID().slice(0, 12)}`, id, i, q.source, q.bank_question_id, q.question_type, q.prompt, q.options_json, q.correct_answer, q.explanation_ar, q.unit_name)
    );
    const insA = d.prepare(
      `INSERT INTO parent_quiz_assignments (id, quiz_id, child_id, status, assigned_at, total) VALUES (?, ?, ?, 'pending', ?, ?)`
    );
    for (const cid of childIds) insA.run(`pqa-${crypto.randomUUID().slice(0, 12)}`, id, cid, created, order.filter(isShownQuestion).length);
    if (classMode) {
      d.exec(
        "CREATE TABLE IF NOT EXISTS class_quizzes (quiz_id TEXT PRIMARY KEY, class_id TEXT NOT NULL, created_at TEXT NOT NULL)"
      );
      d.prepare("INSERT INTO class_quizzes (quiz_id, class_id, created_at) VALUES (?, ?, ?)").run(id, opts.classId!, created);
    }
    d.exec("COMMIT");
  } catch (err) {
    d.exec("ROLLBACK");
    throw err;
  }
  return { id, bankShort, assigned: childIds.length };
}

// ============================================================================ parent: list + results

interface AttemptRow {
  id: string;
  assignment_id: string;
  attempt_no: number;
  score: number;
  total: number;
  duration_sec: number;
  late: number;
  timed_out: number;
  answers_json: string;
  xp: number;
  started_at: string | null;
  finished_at: string;
}

export interface QuizAttemptSummary {
  attempt_no: number;
  score: number;
  total: number;
  pct: number;
  duration_sec: number;
  late: boolean;
  timed_out: boolean;
  finished_at: string;
}

export interface QuizChildSummary {
  assignment_id: string;
  child_id: string;
  name: string;
  avatar: string;
  status: string;
  score: number;
  total: number;
  pct: number;
  late: boolean;
  timed_out: boolean;
  duration_sec: number;
  finished_at: string | null;
  attempts_count: number;
  best_score: number;
  best_pct: number;
}

function getAttemptsForAssignment(aid: string): AttemptRow[] {
  return db()
    .prepare("SELECT * FROM parent_quiz_attempts WHERE assignment_id = ? ORDER BY attempt_no ASC")
    .all(aid) as unknown as AttemptRow[];
}

function summarizeAttempts(a: AssignmentRow, rows: AttemptRow[], shownTotal?: number): QuizAttemptSummary[] {
  // Stored totals from before the corrupt-question fix can include questions
  // that were never shown; the shown count is the true denominator for every
  // attempt of this quiz (its questions are an immutable copy).
  if (rows.length > 0) {
    return rows.map((r) => ({
      attempt_no: Number(r.attempt_no),
      score: Number(r.score),
      total: shownTotal ?? Number(r.total),
      pct: pctOf(Number(r.score), shownTotal ?? Number(r.total)),
      duration_sec: Number(r.duration_sec),
      late: Boolean(r.late),
      timed_out: Boolean(r.timed_out),
      finished_at: r.finished_at,
    }));
  }
  if (a.status === "done" && a.finished_at) {
    return [
      {
        attempt_no: 1,
        score: a.score,
        total: shownTotal ?? a.total,
        pct: pctOf(a.score, shownTotal ?? a.total),
        duration_sec: a.duration_sec,
        late: Boolean(a.late),
        timed_out: Boolean(a.timed_out),
        finished_at: a.finished_at,
      },
    ];
  }
  return [];
}

function childSummaryRow(a: AssignmentRow, attemptsRows?: AttemptRow[], shownTotal?: number): QuizChildSummary {
  const child = getChildById(a.child_id);
  const rows = attemptsRows ?? getAttemptsForAssignment(a.id);
  const attempts = summarizeAttempts(a, rows, shownTotal);
  const bestScore = attempts.length > 0 ? Math.max(...attempts.map((x) => x.score)) : a.score;
  // Prefer the shown-question count over the stored total, which may predate
  // the corrupt-question fix (pending) or its grading fix (done).
  const total = shownTotal ?? (a.total || (attempts[0]?.total ?? 0));
  return {
    assignment_id: a.id,
    child_id: a.child_id,
    name: child?.name || "",
    avatar: child?.avatar || "🙂",
    status: a.status,
    score: a.score,
    total,
    pct: pctOf(a.score, total),
    late: Boolean(a.late),
    timed_out: Boolean(a.timed_out),
    duration_sec: a.duration_sec,
    finished_at: a.finished_at,
    attempts_count: attempts.length,
    best_score: bestScore,
    best_pct: pctOf(bestScore, total),
  };
}

export function listParentQuizzes(parentId: string) {
  const d = db();
  const quizzes = d
    .prepare("SELECT * FROM parent_quizzes WHERE parent_id = ? AND status = 'active' ORDER BY created_at DESC LIMIT 100")
    .all(parentId) as unknown as QuizRow[];
  return quizzes.map((q) => {
    const assignments = d
      .prepare("SELECT * FROM parent_quiz_assignments WHERE quiz_id = ? ORDER BY assigned_at ASC")
      .all(q.id) as unknown as AssignmentRow[];
    const shownTotal = shownCountForQuiz(q.id);
    return {
      id: q.id,
      title: q.title,
      subject_name: q.subject_name,
      subject_type: q.subject_type,
      // Questions the child will actually see (corrupt stored ones excluded),
      // not bank_count + custom_count, which counts every copied question.
      total: shownTotal,
      custom_count: q.custom_count,
      time_limit_sec: q.time_limit_sec,
      due_at: q.due_at,
      created_at: q.created_at,
      children: assignments.map((a) => childSummaryRow(a, undefined, shownTotal)),
    };
  });
}

export function getParentQuizDetail(parentId: string, quizId: string) {
  const d = db();
  const q = d.prepare("SELECT * FROM parent_quizzes WHERE id = ? AND parent_id = ?").get(quizId, parentId) as unknown as QuizRow | undefined;
  if (!q) return null;
  const questions = d.prepare("SELECT * FROM parent_quiz_questions WHERE quiz_id = ? ORDER BY position").all(q.id) as unknown as QuestionRow[];
  const assignments = d.prepare("SELECT * FROM parent_quiz_assignments WHERE quiz_id = ? ORDER BY assigned_at ASC").all(q.id) as unknown as AssignmentRow[];
  const dueMs = q.due_at ? Date.parse(q.due_at) : null;
  const shownQuestions = questions.filter(isShownQuestion);
  return {
    id: q.id,
    title: q.title,
    subject_name: q.subject_name,
    time_limit_sec: q.time_limit_sec,
    due_at: q.due_at,
    created_at: q.created_at,
    total: shownQuestions.length,
    bank_count: q.bank_count,
    custom_count: q.custom_count,
    children: assignments.map((a) => {
      const attemptRows = getAttemptsForAssignment(a.id);
      const summary = childSummaryRow(a, attemptRows, shownQuestions.length);
      const answers = parseAnswers(a.answers_json);
      const wrong =
        a.status === "done"
          ? shownQuestions
              .filter((qq) => !isRight(answers[qq.id] || "", qq.correct_answer))
              .map((qq) => ({
                id: qq.id,
                prompt: qq.prompt,
                unit_name: qq.unit_name,
                given: answers[qq.id] || "",
                correct_answer: qq.correct_answer,
                explanation_ar: qq.explanation_ar,
              }))
          : [];
      return {
        ...summary,
        started_at: a.started_at,
        overdue: a.status !== "done" && dueMs !== null && Date.now() > dueMs,
        xp: a.xp,
        attempts: summarizeAttempts(a, attemptRows, shownQuestions.length),
        wrong,
      };
    }),
  };
}

/**
 * Printable paper version of a parent quiz (phase 5): the same shown questions
 * the child sees (corrupt stored ones excluded), with options and the answer
 * key. Parent-only — the route checks ownership via requireQuizParent.
 */
export function getParentQuizPrint(parentId: string, quizId: string) {
  const d = db();
  const q = d.prepare("SELECT * FROM parent_quizzes WHERE id = ? AND parent_id = ?").get(quizId, parentId) as unknown as QuizRow | undefined;
  if (!q) return null;
  const questions = d
    .prepare("SELECT * FROM parent_quiz_questions WHERE quiz_id = ? ORDER BY position")
    .all(q.id) as unknown as QuestionRow[];
  const assignments = d
    .prepare("SELECT child_id FROM parent_quiz_assignments WHERE quiz_id = ? ORDER BY assigned_at ASC")
    .all(q.id) as unknown as Array<{ child_id: string }>;
  return {
    id: q.id,
    title: q.title,
    subject_name: q.subject_name,
    time_limit_sec: q.time_limit_sec,
    created_at: q.created_at,
    children: assignments.map((a) => getChildById(a.child_id)?.name || "").filter(Boolean),
    questions: questions.filter(isShownQuestion).map((qq) => ({
      id: qq.id,
      question_type: qq.question_type,
      prompt: qq.prompt,
      options: qq.question_type === "true_false" ? ["صح", "خطأ"] : parseOptions(qq.options_json),
      correct_answer: qq.correct_answer,
      explanation_ar: qq.explanation_ar,
      unit_name: qq.unit_name,
    })),
  };
}

export function archiveParentQuiz(parentId: string, quizId: string): boolean {
  const r = db().prepare("UPDATE parent_quizzes SET status = 'archived' WHERE id = ? AND parent_id = ?").run(quizId, parentId);
  return Number(r.changes) > 0;
}

// ============================================================================ child

function isRight(given: string, correct: string): boolean {
  return given !== "" && normalizeAnswer(given) === normalizeAnswer(correct);
}

export function listChildQuizzes(childId: string) {
  const vis = visibilityClause("q", childId);
  const d = db();
  const rows = d
    .prepare(
      `SELECT a.id AS assignment_id, a.status, a.assigned_at, a.finished_at, a.score, a.total, a.late, a.duration_sec,
              q.id AS quiz_id, q.title, q.subject_name, q.subject_type, q.time_limit_sec, q.due_at,
              (SELECT COUNT(*) FROM parent_quiz_attempts att WHERE att.assignment_id = a.id) AS attempts_count
       FROM parent_quiz_assignments a JOIN parent_quizzes q ON q.id = a.quiz_id
       WHERE a.child_id = ? AND q.status = 'active' AND ${vis.sql}
       ORDER BY a.assigned_at DESC LIMIT 100`
    )
    .all(childId, ...vis.params) as unknown as Array<{
    assignment_id: string; status: string; assigned_at: string; finished_at: string | null; score: number; total: number; late: number; duration_sec: number;
    quiz_id: string; title: string; subject_name: string; subject_type: string; time_limit_sec: number | null; due_at: string | null; attempts_count: number;
  }>;
  const now = Date.now();
  const shownTotals = shownCountsForQuizzes([...new Set(rows.map((r) => r.quiz_id))]);
  const list = rows.map((r) => ({
    assignment_id: r.assignment_id,
    title: r.title,
    subject_name: r.subject_name,
    subject_type: r.subject_type,
    status: r.status,
    // Stored total may include corrupt questions that are never shown
    // (assignments created before the fix); count what the child sees.
    total: shownTotals.get(r.quiz_id) ?? r.total,
    time_limit_sec: r.time_limit_sec,
    due_at: r.due_at,
    overdue: r.status !== "done" && r.due_at !== null && now > Date.parse(r.due_at),
    assigned_at: r.assigned_at,
    finished_at: r.finished_at,
    score: r.score,
    pct: pctOf(r.score, shownTotals.get(r.quiz_id) ?? r.total),
    late: Boolean(r.late),
    attempts_count: r.status === "done" ? Math.max(1, Number(r.attempts_count || 0)) : Number(r.attempts_count || 0),
  }));
  const pending = list
    .filter((x) => x.status !== "done")
    .sort((a, b) => (a.due_at ? Date.parse(a.due_at) : Infinity) - (b.due_at ? Date.parse(b.due_at) : Infinity));
  const done = list.filter((x) => x.status === "done").sort((a, b) => String(b.finished_at).localeCompare(String(a.finished_at))).slice(0, 20);
  return { pending, done, pendingCount: pending.length };
}

function loadDistractorPoolForQuiz(quiz: QuizRow, questions: QuestionRow[]): string[] {
  const pool = questions.map((q) => q.correct_answer).filter(Boolean);
  if (quiz.subject_folder_id) {
    const extra = db()
      .prepare(
        `SELECT correct_answer FROM questions
         WHERE folder_id IN (SELECT id FROM folders WHERE parent_id = ? OR id = ?)
           AND correct_answer != ''
         LIMIT 80`
      )
      .all(quiz.subject_folder_id, quiz.subject_folder_id) as Array<{ correct_answer: string }>;
    for (const r of extra) pool.push(r.correct_answer);
  }
  return pool;
}

function loadAssignment(childId: string, aid: string) {
  const vis = visibilityClause("q", childId);
  const a = db()
    .prepare(
      `SELECT a.* FROM parent_quiz_assignments a JOIN parent_quizzes q ON q.id = a.quiz_id
       WHERE a.id = ? AND a.child_id = ? AND q.status = 'active' AND ${vis.sql}`
    )
    .get(aid, childId, ...vis.params) as unknown as AssignmentRow | undefined;
  if (!a) return null;
  const quiz = db().prepare("SELECT * FROM parent_quizzes WHERE id = ?").get(a.quiz_id) as unknown as QuizRow;
  const questions = db().prepare("SELECT * FROM parent_quiz_questions WHERE quiz_id = ? ORDER BY position").all(a.quiz_id) as unknown as QuestionRow[];
  return { a, quiz, questions };
}

function secondsLeft(quiz: QuizRow, a: AssignmentRow): number | null {
  if (!quiz.time_limit_sec || !a.started_at) return null;
  const elapsed = Math.round((Date.now() - Date.parse(a.started_at)) / 1000);
  return Math.max(0, quiz.time_limit_sec - elapsed);
}

/**
 * A stored question the child actually sees. Corrupt questions (correct
 * answer missing from the options) are skipped everywhere — before the quiz
 * starts, while solving, at grading, and in the review list — so the total
 * is always the count of shown questions.
 */
function isShownQuestion(q: Pick<QuestionRow, "question_type" | "options_json" | "correct_answer">): boolean {
  return !isCorruptChoiceQuestion({
    question_type: q.question_type,
    options: parseOptions(q.options_json),
    correct_answer: q.correct_answer,
  });
}

/** How many of a quiz's copied questions the child actually sees. */
function shownCountForQuiz(quizId: string): number {
  const rows = db()
    .prepare("SELECT question_type, options_json, correct_answer FROM parent_quiz_questions WHERE quiz_id = ?")
    .all(quizId) as unknown as Array<Pick<QuestionRow, "question_type" | "options_json" | "correct_answer">>;
  return rows.filter(isShownQuestion).length;
}

function shownCountsForQuizzes(quizIds: string[]): Map<string, number> {
  const out = new Map<string, number>();
  if (!quizIds.length) return out;
  const rows = db()
    .prepare(
      `SELECT quiz_id, question_type, options_json, correct_answer FROM parent_quiz_questions WHERE quiz_id IN (${placeholders(quizIds.length)})`
    )
    .all(...quizIds) as unknown as Array<{ quiz_id: string } & Pick<QuestionRow, "question_type" | "options_json" | "correct_answer">>;
  for (const id of quizIds) out.set(id, 0);
  for (const r of rows) if (isShownQuestion(r)) out.set(r.quiz_id, (out.get(r.quiz_id) || 0) + 1);
  return out;
}

export function getChildAssignment(childId: string, aid: string) {
  const loaded = loadAssignment(childId, aid);
  if (!loaded) return null;
  const { a, quiz, questions } = loaded;
  const attemptRows = getAttemptsForAssignment(a.id);
  const attemptsHistory = summarizeAttempts(a, attemptRows, questions.filter(isShownQuestion).length);
  const base = {
    assignment_id: a.id,
    title: quiz.title,
    subject_name: quiz.subject_name,
    status: a.status,
    // Total counts only the questions that will actually be shown (corrupt
    // ones are skipped). Started/done override this below with the shown or
    // graded total, so this only matters while pending.
    total: questions.filter(isShownQuestion).length,
    time_limit_sec: quiz.time_limit_sec,
    due_at: quiz.due_at,
    overdue: a.status !== "done" && quiz.due_at !== null && Date.now() > Date.parse(quiz.due_at),
  };
  if (a.status === "pending") return base;
  const answers = parseAnswers(a.answers_json);
  if (a.status === "started") {
    const attemptNo = attemptRows.length + 1;
    const needsSynthesis = questions.some(
      (q) => !isChoiceQuestionRow(q.question_type, parseOptions(q.options_json))
    );
    const distractorPool = needsSynthesis ? loadDistractorPoolForQuiz(quiz, questions) : [];
    // Total counts only the questions actually shown (corrupt ones are skipped).
    const shownQuestions = questions.flatMap((q) => {
      const rawOpts = parseOptions(q.options_json);
      const choice = ensureChoiceQuestion(
        {
          id: q.id,
          question_type: q.question_type,
          prompt: q.prompt,
          options: rawOpts,
          correct_answer: q.correct_answer,
        },
        distractorPool,
        `${a.id}:${q.id}:${attemptNo}`
      );
      // ensureChoiceQuestion returns null for corrupt stored questions
      // (correct answer missing from the options) — skip them.
      if (!choice) return [];
      return [
        {
          id: q.id,
          question_type: choice.question_type,
          prompt: q.prompt,
          options: choice.options,
          unit_name: q.unit_name,
        },
      ];
    });
    return {
      ...base,
      total: shownQuestions.length,
      attempt_no: attemptNo,
      seconds_left: secondsLeft(quiz, a),
      answers,
      questions: shownQuestions,
    };
  }
  // done: show every shown question with the right answer, explanation, and attempt history.
  // Corrupt questions were never displayed, so they stay out of the review too.
  const review = questions.filter(isShownQuestion).map((q) => {
    const given = answers[q.id] || "";
    return {
      id: q.id,
      prompt: q.prompt,
      unit_name: q.unit_name,
      given,
      ok: isRight(given, q.correct_answer),
      correct_answer: q.correct_answer,
      explanation_ar: q.explanation_ar,
    };
  });
  const bestScore = attemptsHistory.length > 0 ? Math.max(...attemptsHistory.map((x) => x.score)) : a.score;
  return {
    ...base,
    // Total counts only the questions that were shown (the review list);
    // a stored total from before the grading fix could include corrupt ones.
    total: review.length,
    score: a.score,
    pct: pctOf(a.score, review.length),
    duration_sec: a.duration_sec,
    late: Boolean(a.late),
    timed_out: Boolean(a.timed_out),
    xp: a.xp,
    finished_at: a.finished_at,
    attempts_count: attemptsHistory.length,
    best_score: bestScore,
    best_pct: pctOf(bestScore, review.length),
    attempts: attemptsHistory,
    review,
  };
}

/** Competition window for a class-competition quiz, if it is one. */
function competitionWindow(quizId: string): { starts_at: string; ends_at: string } | null {
  const has = getDb()
    .prepare("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = 'class_competitions'")
    .get();
  if (!has) return null;
  return (
    (getDb()
      .prepare("SELECT starts_at, ends_at FROM class_competitions WHERE quiz_id = ?")
      .get(quizId) as { starts_at: string; ends_at: string } | undefined) || null
  );
}
function competitionClosedError(quizId: string): string | null {
  const w = competitionWindow(quizId);
  if (!w) return null;
  const now = nowIso();
  if (now < w.starts_at) return "المسابقة لسه ما بدأتش";
  if (now > w.ends_at) return "المسابقة انتهت";
  return null;
}

export function startChildAssignment(childId: string, aid: string) {
  const loaded = loadAssignment(childId, aid);
  if (!loaded) return { error: "الاختبار مش موجود" as const };
  if (loaded.a.status !== "done") {
    const closed = competitionClosedError(loaded.quiz.id);
    if (closed) return { error: closed as "المسابقة انتهت" };
  }
  if (loaded.a.status === "pending") {
    db().prepare("UPDATE parent_quiz_assignments SET status = 'started', started_at = ? WHERE id = ? AND status = 'pending'").run(nowIso(), aid);
  }
  return { assignment: getChildAssignment(childId, aid) };
}

/** Allow a child to retake a finished quiz as many times as desired while keeping past attempts. */
export function retakeChildAssignment(childId: string, aid: string) {
  const loaded = loadAssignment(childId, aid);
  if (!loaded) return { error: "الاختبار مش موجود" as const };
  const closed = competitionClosedError(loaded.quiz.id);
  if (closed) return { error: closed as "المسابقة انتهت" };
  const { a } = loaded;
  if (a.status === "pending") return startChildAssignment(childId, aid);
  if (a.status === "started") return { assignment: getChildAssignment(childId, aid) };

  const d = db();
  const started = nowIso();
  d.exec("BEGIN IMMEDIATE");
  try {
    const cur = d
      .prepare("SELECT * FROM parent_quiz_assignments WHERE id = ? AND child_id = ?")
      .get(aid, childId) as unknown as AssignmentRow | undefined;
    if (!cur || cur.status !== "done") {
      d.exec("COMMIT");
      return { assignment: getChildAssignment(childId, aid) };
    }
    const existing = getAttemptsForAssignment(cur.id);
    if (existing.length === 0) {
      d.prepare(
        `INSERT INTO parent_quiz_attempts
           (id, assignment_id, attempt_no, score, total, duration_sec, late, timed_out, answers_json, xp, started_at, finished_at)
         VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        `pqa-att-${crypto.randomUUID().slice(0, 12)}`,
        cur.id,
        cur.score,
        cur.total,
        cur.duration_sec,
        cur.late,
        cur.timed_out,
        cur.answers_json,
        cur.xp,
        cur.started_at,
        cur.finished_at || started
      );
    }
    d.prepare(
      `UPDATE parent_quiz_assignments
       SET status = 'started', started_at = ?, answers_json = '{}'
       WHERE id = ? AND child_id = ? AND status = 'done'`
    ).run(started, aid, childId);
    d.exec("COMMIT");
  } catch (err) {
    d.exec("ROLLBACK");
    throw err;
  }
  return { assignment: getChildAssignment(childId, aid) };
}

export function saveChildAnswers(childId: string, aid: string, answersRaw: unknown) {
  const loaded = loadAssignment(childId, aid);
  if (!loaded) return { error: "الاختبار مش موجود" as const };
  if (loaded.a.status !== "started") return { ok: true };
  const answers = mergeSavedAnswers(loaded.a.answers_json, answersRaw, new Set(loaded.questions.map((q) => q.id)));
  db().prepare("UPDATE parent_quiz_assignments SET answers_json = ? WHERE id = ? AND status = 'started'").run(JSON.stringify(answers), aid);
  return { ok: true };
}

/** التحقق من إجابة سؤال واحد في اختبار ولي الأمر للمعركة فقط دون كشف الإجابة الصحيحة. */
export function checkChildQuizAnswer(
  childId: string,
  aid: string,
  questionId: string,
  answer: string
) {
  const loaded = loadAssignment(childId, aid);
  if (!loaded || loaded.a.status !== "started") {
    return { ok: false as const, error: "الاختبار غير متاح للمراجعة دلوقتي" };
  }
  const q = loaded.questions.find((item) => item.id === questionId);
  if (!q) return { ok: false as const, error: "السؤال مش موجود" };
  const given = String(answer || "").trim().slice(0, 300);
  // Persist immediately (first answer locks), not only on the debounced save.
  const saved = parseAnswers(loaded.a.answers_json);
  const locked = saved[questionId];
  if (given !== "" && !locked) {
    saved[questionId] = given;
    db().prepare("UPDATE parent_quiz_assignments SET answers_json = ? WHERE id = ? AND status = 'started'")
      .run(JSON.stringify(sanitizeAnswers(saved, new Set(loaded.questions.map((x) => x.id)))), aid);
  }
  return {
    ok: true as const,
    correct: given !== "" && isRight(given, q.correct_answer),
  };
}

export function submitChildAssignment(childId: string, aid: string, answersRaw: unknown) {
  const loaded = loadAssignment(childId, aid);
  if (!loaded) return { error: "الاختبار مش موجود" as const };
  const { a, quiz, questions } = loaded;
  if (a.status === "done") return { assignment: getChildAssignment(childId, aid) };
  if (a.status === "pending") return { error: "ابدأ الاختبار الأول" as const };
  const closed = competitionClosedError(quiz.id);
  if (closed) return { error: closed as "المسابقة انتهت" };

  const answers = mergeSavedAnswers(a.answers_json, answersRaw, new Set(questions.map((q) => q.id)));
  // Corrupt stored questions (correct answer missing from the options) are
  // never shown by getChildAssignment, so they must not count here either:
  // the score is over the questions the child actually saw.
  const gradeable = questions.filter((q) => {
    const corrupt = isCorruptChoiceQuestion({
      question_type: q.question_type,
      options: parseOptions(q.options_json),
      correct_answer: q.correct_answer,
    });
    if (corrupt) console.warn(`[parent-quizzes] skipping corrupt question ${q.id} at grading`);
    return !corrupt;
  });
  // Answered questions only: unanswered ones never inflate the total,
  // enter the mistake notebook, or earn session/XP/stars.
  const answeredQs = gradeable.filter((q) => String(answers[q.id] || "").trim() !== "");
  let score = 0;
  for (const q of answeredQs) {
    if (isRight(answers[q.id] || "", q.correct_answer)) score++;
  }
  const total = answeredQs.length;
  const finished = new Date();
  const elapsed = Math.max(1, Math.round((finished.getTime() - Date.parse(a.started_at || finished.toISOString())) / 1000));
  const limit = quiz.time_limit_sec;
  const timedOut = limit !== null && elapsed > limit + 10;
  const duration = limit !== null ? Math.min(elapsed, limit + 120) : Math.min(elapsed, 4 * 60 * 60);
  const late = quiz.due_at !== null && finished.getTime() > Date.parse(quiz.due_at);
  const pct = pctOf(score, total);
  const finishedIso = finished.toISOString();
  const answersJson = JSON.stringify(answers);
  const attemptId = `pqa-att-${crypto.randomUUID().slice(0, 12)}`;

  let attemptNo = 1;
  let isRetake = false;
  let prevBest = 0;
  let owned = false;
  let startedAtForAttempt: string | null = a.started_at;

  const d = db();
  d.exec("BEGIN IMMEDIATE");
  try {
    const prevAttempts = d
      .prepare("SELECT score FROM parent_quiz_attempts WHERE assignment_id = ? ORDER BY attempt_no ASC")
      .all(aid) as Array<{ score: number }>;
    attemptNo = prevAttempts.length + 1;
    isRetake = prevAttempts.length > 0;
    prevBest = prevAttempts.reduce((m, r) => Math.max(m, Number(r.score)), 0);

    const cur = d
      .prepare("SELECT started_at FROM parent_quiz_assignments WHERE id = ? AND child_id = ? AND status = 'started'")
      .get(aid, childId) as { started_at: string | null } | undefined;
    if (cur) {
      startedAtForAttempt = cur.started_at;
    }

    const res = d
      .prepare(
        `UPDATE parent_quiz_assignments
         SET status = 'done', answers_json = ?, score = ?, total = ?, duration_sec = ?, late = ?, timed_out = ?, finished_at = ?
         WHERE id = ? AND child_id = ? AND status = 'started'`
      )
      .run(answersJson, score, total, duration, late ? 1 : 0, timedOut ? 1 : 0, finishedIso, aid, childId);

    if (Number(res.changes) > 0) {
      owned = true;
      d.prepare(
        `INSERT INTO parent_quiz_attempts
           (id, assignment_id, attempt_no, score, total, duration_sec, late, timed_out, answers_json, xp, started_at, finished_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
      ).run(
        attemptId,
        aid,
        attemptNo,
        score,
        total,
        duration,
        late ? 1 : 0,
        timedOut ? 1 : 0,
        answersJson,
        startedAtForAttempt,
        finishedIso
      );
    }
    d.exec("COMMIT");
  } catch (err) {
    d.exec("ROLLBACK");
    throw err;
  }

  if (!owned) {
    return { assignment: getChildAssignment(childId, aid) };
  }

  for (const q of answeredQs) {
    const ok = isRight(answers[q.id] || "", q.correct_answer);
    if (q.bank_question_id) recordItemReview(childId, "question", q.bank_question_id, ok, "parent-quiz");
  }

  let xp = 0;
  if (total > 0) {
    const session = recordPracticeSession({
      folder_id: quiz.subject_folder_id || null,
      child_id: childId,
      mode: "parent-quiz",
      score,
      total,
      stars_earned:
        score <= 0 ? 0 : isRetake ? (score > prevBest ? 5 : 2) : pct >= 90 ? 15 : pct >= 70 ? 10 : pct >= 40 ? 6 : 3,
      duration_sec: duration,
    });
    xp = !isRetake
      ? awardSessionXp(childId, String(session.id), score, total, `parent-quiz:${aid}`) +
        awardActivityXp(childId, "parent-quiz", score * 2, aid, 200)
      : score > prevBest
        ? awardActivityXp(childId, "parent-quiz-retake", (score - prevBest) * 2, `${aid}:a${attemptNo}`, 100)
        : 0;
  }

  if (xp > 0) {
    d.exec("BEGIN IMMEDIATE");
    try {
      d.prepare("UPDATE parent_quiz_assignments SET xp = xp + ? WHERE id = ? AND child_id = ?").run(xp, aid, childId);
      d.prepare("UPDATE parent_quiz_attempts SET xp = ? WHERE id = ?").run(xp, attemptId);
      d.exec("COMMIT");
    } catch (err) {
      d.exec("ROLLBACK");
      throw err;
    }
  }

  return { assignment: getChildAssignment(childId, aid) };
}

// ============================================================================ weekly report

export interface WeeklyQuizResult {
  title: string;
  subject: string;
  score: number;
  total: number;
  pct: number;
  late: boolean;
  finishedAt: string;
}

/** Finished parent quizzes of one child between two instants (ISO), for the weekly parent report. */
export function getQuizResultsBetween(childId: string, fromIso: string, toIso: string): WeeklyQuizResult[] {
  try {
    const rows = db()
      .prepare(
        `SELECT q.id AS quiz_id, q.title, q.subject_name, a.score, a.total, a.late, a.finished_at
         FROM parent_quiz_assignments a JOIN parent_quizzes q ON q.id = a.quiz_id
         WHERE a.child_id = ? AND a.status = 'done' AND a.finished_at >= ? AND a.finished_at < ?
         ORDER BY a.finished_at ASC`
      )
      .all(childId, fromIso, toIso) as unknown as Array<{ quiz_id: string; title: string; subject_name: string; score: number; total: number; late: number; finished_at: string }>;
    const shownTotals = shownCountsForQuizzes([...new Set(rows.map((r) => r.quiz_id))]);
    return rows.map((r) => ({
      title: r.title,
      subject: r.subject_name,
      score: r.score,
      total: shownTotals.get(r.quiz_id) ?? r.total,
      pct: pctOf(r.score, shownTotals.get(r.quiz_id) ?? r.total),
      late: Boolean(r.late),
      finishedAt: r.finished_at,
    }));
  } catch {
    return [];
  }
}
