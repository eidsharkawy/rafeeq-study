import crypto from "node:crypto";
import { dayKey } from "./dates";
import { getChildById, getDb, getSetting, setSetting } from "./db";
import { awardActivityXp } from "./gamification";
import { visibleFolders, weekKey, type FolderRow } from "./learning";
import { listChildQuizzes } from "./parent-quizzes";

/**
 * Daily study plan (جدول المذاكرة اليومي). No AI: the plan walks each subject of the child's grade library
 * lesson by lesson, in book order, starting from the first lesson the child has not finished.
 *
 * Additive only: three new tables, created lazily. Nothing is ever deleted: items that leave the plan get
 * status 'cancelled' (hidden) or 'skipped'.
 *
 * Feature flag: the parent tab is visible to the owner account; the child's plan card appears only for a
 * child the owner switched a plan on for. Env STUDY_PLAN_ALL=1 or the app setting `study_plan_all`=1 turns the
 * tab on for every parent.
 */

export const STUDY_PLAN_DDL = `
  CREATE TABLE IF NOT EXISTS study_plans (
    child_id TEXT PRIMARY KEY,
    enabled INTEGER NOT NULL DEFAULT 1,
    subjects_json TEXT NOT NULL DEFAULT 'null',
    per_day INTEGER NOT NULL DEFAULT 1,
    per_subject_json TEXT NOT NULL DEFAULT '{}',
    study_days_json TEXT NOT NULL DEFAULT '[6,0,1,2,3,4]',
    start_date TEXT NOT NULL,
    threshold INTEGER NOT NULL DEFAULT 60,
    lock_extras INTEGER NOT NULL DEFAULT 0,
    generated_through TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS study_plan_items (
    id TEXT PRIMARY KEY,
    child_id TEXT NOT NULL,
    day TEXT NOT NULL,
    subject_folder_id TEXT NOT NULL,
    folder_id TEXT NOT NULL,
    position INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'pending',
    origin TEXT NOT NULL DEFAULT 'auto',
    created_at TEXT NOT NULL,
    done_at TEXT,
    note TEXT NOT NULL DEFAULT ''
  );
  CREATE INDEX IF NOT EXISTS idx_study_plan_items_day ON study_plan_items(child_id, day);
  CREATE INDEX IF NOT EXISTS idx_study_plan_items_folder ON study_plan_items(child_id, folder_id);
  CREATE TABLE IF NOT EXISTS study_lesson_views (
    child_id TEXT NOT NULL,
    folder_id TEXT NOT NULL,
    first_at TEXT NOT NULL,
    last_at TEXT NOT NULL,
    PRIMARY KEY (child_id, folder_id)
  );
`;

let schemaReady = false;
export function ensureStudyPlanSchema() {
  if (schemaReady) return;
  getDb().exec(STUDY_PLAN_DDL);
  schemaReady = true;
}
function db() {
  ensureStudyPlanSchema();
  return getDb();
}

const nowIso = () => new Date().toISOString();
const DAY_MS = 24 * 60 * 60 * 1000;
const AR_DAYS = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
export const DEFAULT_STUDY_DAYS = [6, 0, 1, 2, 3, 4]; // Saturday to Thursday (0 = Sunday … 6 = Saturday); Friday off
export const PLAN_HORIZON_DAYS = 14;

export const addDays = (day: string, n: number) => dayKey(Date.parse(`${day}T12:00:00+03:00`) + n * DAY_MS);
export const weekdayOf = (day: string) => new Date(`${day}T12:00:00+03:00`).getUTCDay();
export const arabicWeekday = (day: string) => AR_DAYS[weekdayOf(day)];
const dayStartIso = (day: string) => new Date(`${day}T00:00:00+03:00`).toISOString();
const dayEndMs = (day: string) => Date.parse(`${day}T23:59:59.999+03:00`);

// ============================================================================ feature flag

export const STUDY_PLAN_SETTING = "study_plan_all";

export function studyPlanForEveryone(): boolean {
  const env = (process.env.STUDY_PLAN_ALL || "").trim().toLowerCase();
  if (env === "1" || env === "true") return true;
  return getSetting(STUDY_PLAN_SETTING) === "1";
}
export function studyPlanFlagSource(): "env" | "setting" | "off" {
  const env = (process.env.STUDY_PLAN_ALL || "").trim().toLowerCase();
  if (env === "1" || env === "true") return "env";
  return getSetting(STUDY_PLAN_SETTING) === "1" ? "setting" : "off";
}
export function setStudyPlanForEveryone(on: boolean) {
  setSetting(STUDY_PLAN_SETTING, on ? "1" : "0");
}
/** The parent tab is available to the owner, or to every parent once the flag is on. */
export function studyPlanEnabledFor(parent: { role: string } | null | undefined): boolean {
  if (!parent) return false;
  return parent.role === "owner" || studyPlanForEveryone();
}
/** A child sees its plan only when the plan's parent could use the feature. */
function planVisibleToChild(childId: string): boolean {
  if (studyPlanForEveryone()) return true;
  const row = db()
    .prepare("SELECT p.role AS role FROM children c JOIN parents p ON p.id = c.parent_id WHERE c.id = ?")
    .get(childId) as { role: string } | undefined;
  return row?.role === "owner";
}

// ============================================================================ settings

export interface PlanSettings {
  child_id: string;
  enabled: boolean;
  /** subject folder ids included in the plan; null = all subjects */
  subjects: string[] | null;
  per_day: number;
  per_subject: Record<string, number>;
  study_days: number[];
  start_date: string;
  threshold: number;
  lock_extras: boolean;
  generated_through: string;
}

interface PlanRow {
  child_id: string;
  enabled: number;
  subjects_json: string;
  per_day: number;
  per_subject_json: string;
  study_days_json: string;
  start_date: string;
  threshold: number;
  lock_extras: number;
  generated_through: string;
}

function parseJson<T>(s: string, fallback: T): T {
  try {
    const v = JSON.parse(s);
    return v === undefined ? fallback : (v as T);
  } catch {
    return fallback;
  }
}

function toSettings(r: PlanRow): PlanSettings {
  const days = parseJson<number[]>(r.study_days_json, DEFAULT_STUDY_DAYS).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);
  return {
    child_id: r.child_id,
    enabled: r.enabled === 1,
    subjects: parseJson<string[] | null>(r.subjects_json, null),
    per_day: r.per_day,
    per_subject: parseJson<Record<string, number>>(r.per_subject_json, {}),
    study_days: days.length ? days : DEFAULT_STUDY_DAYS,
    start_date: r.start_date,
    threshold: r.threshold,
    lock_extras: r.lock_extras === 1,
    generated_through: r.generated_through,
  };
}

export function getPlanSettings(childId: string): PlanSettings | null {
  const r = db().prepare("SELECT * FROM study_plans WHERE child_id = ?").get(childId) as unknown as PlanRow | undefined;
  return r ? toSettings(r) : null;
}

export interface PlanSettingsPatch {
  enabled?: boolean;
  subjects?: string[] | null;
  per_day?: number;
  per_subject?: Record<string, number>;
  study_days?: number[];
  start_date?: string | null;
  threshold?: number;
  lock_extras?: boolean;
}

// ============================================================================ lessons of a child's library

export interface LessonInfo {
  id: string;
  name: string;
  group: string;
  subjectId: string;
}
export interface SubjectInfo {
  id: string;
  name: string;
  subject_type: string;
  color: string;
  lessons: LessonInfo[];
}

/** Subjects of the child's library with their lessons (leaf units) in book order. */
export function childSubjects(childId: string): SubjectInfo[] {
  const folders = visibleFolders(childId);
  const byParent = new Map<string, FolderRow[]>();
  for (const f of folders) {
    if (!f.parent_id) continue;
    const l = byParent.get(f.parent_id) || [];
    l.push(f);
    byParent.set(f.parent_id, l);
  }
  const byId = new Map(folders.map((f) => [f.id, f]));
  const out: SubjectInfo[] = [];
  for (const s of folders.filter((f) => f.kind === "subject")) {
    const kids = byParent.get(s.id) || [];
    if (kids.some((k) => k.kind === "subject")) continue; // a container of subjects, not a subject itself
    const lessons: LessonInfo[] = [];
    const seen = new Set<string>();
    const walk = (f: FolderRow) => {
      if (seen.has(f.id)) return;
      seen.add(f.id);
      const children = byParent.get(f.id) || [];
      if (f.kind === "unit" && children.length === 0) {
        const parent = f.parent_id ? byId.get(f.parent_id) : undefined;
        lessons.push({ id: f.id, name: f.name, group: parent && parent.kind === "unit" ? parent.name : "", subjectId: s.id });
        return;
      }
      for (const c of children) walk(c);
    };
    for (const k of kids) walk(k);
    out.push({ id: s.id, name: s.name, subject_type: s.subject_type, color: s.color, lessons });
  }
  return out;
}

export interface LessonContent {
  questions: number;
  cards: number;
  words: number;
  summary: boolean;
}

function placeholders(n: number) {
  return Array.from({ length: n }, () => "?").join(",");
}

export function lessonContent(folderIds: string[]): Map<string, LessonContent> {
  const out = new Map<string, LessonContent>(folderIds.map((id) => [id, { questions: 0, cards: 0, words: 0, summary: false }]));
  if (!folderIds.length) return out;
  const d = getDb();
  const ph = placeholders(folderIds.length);
  const fill = (sql: string, apply: (c: LessonContent, n: number) => void) => {
    for (const r of d.prepare(sql).all(...folderIds) as Array<{ folder_id: string; n: number }>) {
      const c = out.get(r.folder_id);
      if (c) apply(c, Number(r.n));
    }
  };
  fill(`SELECT folder_id, COUNT(*) AS n FROM questions WHERE folder_id IN (${ph}) GROUP BY folder_id`, (c, n) => (c.questions = n));
  fill(`SELECT folder_id, COUNT(*) AS n FROM study_cards WHERE folder_id IN (${ph}) GROUP BY folder_id`, (c, n) => (c.cards = n));
  fill(`SELECT folder_id, COUNT(*) AS n FROM vocab_words WHERE folder_id IN (${ph}) GROUP BY folder_id`, (c, n) => (c.words = n));
  fill(`SELECT folder_id, COUNT(*) AS n FROM lesson_summaries WHERE folder_id IN (${ph}) GROUP BY folder_id`, (c, n) => (c.summary = n > 0));
  return out;
}

const hasAnyContent = (c: LessonContent) => c.questions > 0 || c.cards > 0 || c.words > 0 || c.summary;

// ============================================================================ views of the summary

/** Called when a signed-in child loads a lesson's summary. */
export function recordLessonView(childId: string, folderId: string) {
  try {
    const now = nowIso();
    db()
      .prepare(
        `INSERT INTO study_lesson_views (child_id, folder_id, first_at, last_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(child_id, folder_id) DO UPDATE SET last_at = excluded.last_at`
      )
      .run(childId, folderId, now, now);
  } catch {
    /* tracking must never break the lesson page */
  }
}

// ============================================================================ the done rule

export interface ItemProgress {
  noContent: boolean;
  needSummary: boolean;
  summaryDone: boolean;
  needQuiz: boolean;
  quizBest: number | null;
  quizOk: boolean;
  needCards: boolean;
  cardsDone: boolean;
  needWords: boolean;
  wordsDone: boolean;
  complete: boolean;
  nextStep: "summary" | "quiz" | "cards" | "words" | null;
}

interface ItemRow {
  id: string;
  child_id: string;
  day: string;
  subject_folder_id: string;
  folder_id: string;
  position: number;
  status: string;
  origin: string;
  created_at: string;
  done_at: string | null;
  note: string;
}

/** Activity counts from the start of the lesson's plan day (or its creation, if earlier), so a rebuilt plan never loses work done today. */
const sinceFor = (it: { day: string; created_at: string }) => {
  const dayStart = dayStartIso(it.day);
  return dayStart < it.created_at ? dayStart : it.created_at;
};

/**
 * A lesson is done when: the child opened its summary (if it has one) AND passed its questions at or above the
 * threshold (if it has questions). Without questions: summary + a cards session (if it has cards). Words-only lessons
 * need one practice session. Activity counts from the start of the lesson's plan day.
 */
export function evaluateLesson(childId: string, folderId: string, since: string, c: LessonContent, threshold: number): ItemProgress {
  const none: ItemProgress = {
    noContent: true, needSummary: false, summaryDone: false, needQuiz: false, quizBest: null, quizOk: false,
    needCards: false, cardsDone: false, needWords: false, wordsDone: false, complete: false, nextStep: null,
  };
  if (!hasAnyContent(c)) return none;
  const d = db();
  const sessions = d
    .prepare("SELECT mode, score, total FROM practice_sessions WHERE child_id = ? AND folder_id = ? AND created_at >= ?")
    .all(childId, folderId, since) as Array<{ mode: string; score: number; total: number }>;
  const view = d.prepare("SELECT last_at FROM study_lesson_views WHERE child_id = ? AND folder_id = ?").get(childId, folderId) as
    | { last_at: string }
    | undefined;
  const needSummary = c.summary;
  const summaryDone = Boolean(view && view.last_at >= since);
  const needQuiz = c.questions > 0;
  let best: number | null = null;
  for (const s of sessions) {
    if (s.mode === "subject-quiz" && Number(s.total) > 0) {
      const pct = Math.round((Number(s.score) / Number(s.total)) * 100);
      if (best === null || pct > best) best = pct;
    }
  }
  const quizOk = best !== null && best >= threshold;
  const needCards = c.questions === 0 && c.cards > 0;
  const cardsDone = sessions.some((s) => s.mode === "concept-cards");
  const needWords = c.questions === 0 && c.cards === 0 && c.words > 0;
  const wordsDone = sessions.length > 0;
  const complete =
    (!needSummary || summaryDone) && (!needQuiz || quizOk) && (!needCards || cardsDone) && (!needWords || wordsDone);
  const nextStep = complete
    ? null
    : needSummary && !summaryDone
      ? "summary"
      : needQuiz && !quizOk
        ? "quiz"
        : needCards && !cardsDone
          ? "cards"
          : "words";
  return { noContent: false, needSummary, summaryDone, needQuiz, quizBest: best, quizOk, needCards, cardsDone, needWords, wordsDone, complete, nextStep };
}

// ============================================================================ plan generation


/** Lessons the child already passed (a quiz at or above the threshold, any time): the plan starts after them. */
function finishedBefore(childId: string, threshold: number): Set<string> {
  const rows = db()
    .prepare(
      `SELECT DISTINCT folder_id FROM practice_sessions
       WHERE child_id = ? AND mode = 'subject-quiz' AND folder_id IS NOT NULL AND total > 0 AND score * 100 >= ? * total`
    )
    .all(childId, threshold) as Array<{ folder_id: string }>;
  return new Set(rows.map((r) => r.folder_id));
}

function includedSubjects(settings: PlanSettings, subjects: SubjectInfo[]): SubjectInfo[] {
  const wanted = settings.subjects;
  return subjects.filter((s) => s.lessons.length > 0 && (!wanted || wanted.includes(s.id)));
}

const lessonsPerDay = (settings: PlanSettings, subjectId: string) => {
  const n = settings.per_subject[subjectId];
  return Number.isInteger(n) && n >= 1 && n <= 5 ? n : settings.per_day;
};

/** Fill the plan with lessons for every study day up to `through` (only days after generated_through). */
export function extendPlan(childId: string, today: string) {
  const settings = getPlanSettings(childId);
  if (!settings || !settings.enabled) return;
  const through = addDays(today, PLAN_HORIZON_DAYS);
  const from = addDays(settings.generated_through || addDays(today, -1), 1);
  const startDay = from < settings.start_date ? settings.start_date : from;
  if (startDay > through) return;

  const d = db();
  const subjects = includedSubjects(settings, childSubjects(childId));
  const used = new Set(
    (d.prepare("SELECT folder_id FROM study_plan_items WHERE child_id = ? AND status IN ('pending','done','skipped','no_content')").all(childId) as Array<{ folder_id: string }>).map(
      (r) => r.folder_id
    )
  );
  for (const id of finishedBefore(childId, settings.threshold)) used.add(id);
  const content = lessonContent(subjects.flatMap((s) => s.lessons.map((l) => l.id)));
  const cursors = new Map<string, number>(subjects.map((s) => [s.id, 0]));
  const ins = d.prepare(
    `INSERT INTO study_plan_items (id, child_id, day, subject_folder_id, folder_id, position, status, origin, created_at, note)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'auto', ?, ?)`
  );
  const created = nowIso();

  d.exec("BEGIN");
  try {
    for (let day = startDay; day <= through; day = addDays(day, 1)) {
      if (!settings.study_days.includes(weekdayOf(day))) continue;
      let pos = (d.prepare("SELECT COALESCE(MAX(position), 0) AS m FROM study_plan_items WHERE child_id = ? AND day = ?").get(childId, day) as { m: number }).m;
      for (const s of subjects) {
        const have = (
          d
            .prepare(`SELECT COUNT(*) AS n FROM study_plan_items WHERE child_id = ? AND day = ? AND subject_folder_id = ? AND status IN ('pending','done')`)
            .get(childId, day, s.id) as { n: number }
        ).n;
        let need = lessonsPerDay(settings, s.id) - have;
        let i = cursors.get(s.id) || 0;
        while (need > 0 && i < s.lessons.length) {
          const lesson = s.lessons[i++];
          if (used.has(lesson.id)) continue;
          used.add(lesson.id);
          const c = content.get(lesson.id)!;
          if (!hasAnyContent(c)) {
            // passed over automatically, kept visible so the parent sees why
            ins.run(`pi-${crypto.randomUUID().slice(0, 12)}`, childId, day, s.id, lesson.id, 900 + i, "no_content", created, "لا يوجد محتوى");
            continue;
          }
          ins.run(`pi-${crypto.randomUUID().slice(0, 12)}`, childId, day, s.id, lesson.id, ++pos, "pending", created, "");
          need--;
        }
        cursors.set(s.id, i);
      }
    }
    d.prepare("UPDATE study_plans SET generated_through = ?, updated_at = ? WHERE child_id = ?").run(through, nowIso(), childId);
    d.exec("COMMIT");
  } catch (err) {
    d.exec("ROLLBACK");
    throw err;
  }
}

/** Hide future auto items nobody started, and refill from today. Used after the parent changes how the plan is built. */
function rebuildFuture(childId: string, today: string, startDate: string) {
  const d = db();
  d.prepare(
    `UPDATE study_plan_items SET status = 'cancelled', note = 'أُعيد بناء الجدول'
     WHERE child_id = ? AND status IN ('pending','no_content') AND origin = 'auto' AND day >= ?
       AND folder_id NOT IN (SELECT folder_id FROM study_lesson_views WHERE child_id = ?)`
  ).run(childId, today, childId);
  const base = startDate > today ? startDate : today;
  d.prepare("UPDATE study_plans SET generated_through = ?, updated_at = ? WHERE child_id = ?").run(addDays(base, -1), nowIso(), childId);
}

export function savePlanSettings(childId: string, patch: PlanSettingsPatch, today: string): { settings: PlanSettings } | { error: string } {
  const d = db();
  const child = getChildById(childId);
  if (!child) return { error: "الطفل غير موجود" };
  const subjects = childSubjects(childId);
  const existing = getPlanSettings(childId);

  const next: PlanSettings = existing || {
    child_id: childId,
    enabled: true,
    subjects: null,
    per_day: 1,
    per_subject: {},
    study_days: [...DEFAULT_STUDY_DAYS],
    start_date: today,
    threshold: 60,
    lock_extras: false,
    generated_through: "",
  };
  const before = JSON.stringify([next.subjects, next.per_day, next.per_subject, next.study_days, next.start_date]);

  if (patch.enabled !== undefined) next.enabled = Boolean(patch.enabled);
  if (patch.subjects !== undefined) {
    if (patch.subjects === null) next.subjects = null;
    else {
      const ids = [...new Set(patch.subjects.map(String))];
      if (ids.some((id) => !subjects.some((s) => s.id === id))) return { error: "مادة غير موجودة في مكتبة الطفل" };
      if (!ids.length) return { error: "اختر مادة واحدة على الأقل" };
      next.subjects = ids;
    }
  }
  if (patch.per_day !== undefined) {
    const n = Math.round(Number(patch.per_day));
    if (!Number.isInteger(n) || n < 1 || n > 5) return { error: "عدد الدروس في اليوم من 1 إلى 5" };
    next.per_day = n;
  }
  if (patch.per_subject !== undefined) {
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(patch.per_subject || {})) {
      const n = Math.round(Number(v));
      if (!subjects.some((s) => s.id === k)) return { error: "مادة غير موجودة في مكتبة الطفل" };
      if (!Number.isInteger(n) || n < 1 || n > 5) return { error: "عدد الدروس في اليوم من 1 إلى 5" };
      if (n !== next.per_day) out[k] = n;
    }
    next.per_subject = out;
  }
  if (patch.study_days !== undefined) {
    const days = [...new Set((patch.study_days || []).map((n) => Math.round(Number(n))))].filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);
    if (!days.length) return { error: "اختر يوم مذاكرة واحد على الأقل" };
    next.study_days = days;
  }
  if (patch.start_date !== undefined && patch.start_date !== null) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(patch.start_date) || Number.isNaN(Date.parse(`${patch.start_date}T12:00:00+03:00`))) return { error: "تاريخ البداية غير صحيح" };
    next.start_date = patch.start_date < today ? today : patch.start_date;
  }
  if (patch.threshold !== undefined) {
    const t = Math.round(Number(patch.threshold));
    if (!Number.isInteger(t) || t < 10 || t > 100) return { error: "نسبة النجاح من 10 إلى 100" };
    next.threshold = t;
  }
  if (patch.lock_extras !== undefined) next.lock_extras = Boolean(patch.lock_extras);

  const shapeChanged = before !== JSON.stringify([next.subjects, next.per_day, next.per_subject, next.study_days, next.start_date]);
  const now = nowIso();
  if (!existing) {
    d.prepare(
      `INSERT INTO study_plans (child_id, enabled, subjects_json, per_day, per_subject_json, study_days_json, start_date, threshold, lock_extras, generated_through, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      childId, next.enabled ? 1 : 0, JSON.stringify(next.subjects), next.per_day, JSON.stringify(next.per_subject), JSON.stringify(next.study_days),
      next.start_date, next.threshold, next.lock_extras ? 1 : 0, addDays(next.start_date > today ? next.start_date : today, -1), now, now
    );
  } else {
    d.prepare(
      `UPDATE study_plans SET enabled = ?, subjects_json = ?, per_day = ?, per_subject_json = ?, study_days_json = ?, start_date = ?, threshold = ?, lock_extras = ?, updated_at = ? WHERE child_id = ?`
    ).run(
      next.enabled ? 1 : 0, JSON.stringify(next.subjects), next.per_day, JSON.stringify(next.per_subject), JSON.stringify(next.study_days),
      next.start_date, next.threshold, next.lock_extras ? 1 : 0, now, childId
    );
    if (shapeChanged) rebuildFuture(childId, today, next.start_date);
  }
  if (next.enabled) extendPlan(childId, today);
  return { settings: getPlanSettings(childId)! };
}

// ============================================================================ reconcile + read models

function loadItems(childId: string, where = "", ...args: Array<string | number>): ItemRow[] {
  return db()
    .prepare(`SELECT * FROM study_plan_items WHERE child_id = ? ${where} ORDER BY day ASC, position ASC, created_at ASC`)
    .all(childId, ...args) as unknown as ItemRow[];
}

/** Marks pending lessons done when the rule is met, and gives a small XP bonus when a whole day is finished. */
export function reconcilePlan(childId: string) {
  const settings = getPlanSettings(childId);
  if (!settings || !settings.enabled) return;
  const pending = loadItems(childId, "AND status = 'pending'");
  if (!pending.length) return;
  const content = lessonContent([...new Set(pending.map((p) => p.folder_id))]);
  const d = db();
  const touchedDays = new Set<string>();
  for (const it of pending) {
    const c = content.get(it.folder_id)!;
    if (!hasAnyContent(c)) {
      d.prepare("UPDATE study_plan_items SET status = 'no_content', note = 'لا يوجد محتوى' WHERE id = ?").run(it.id);
      continue;
    }
    const p = evaluateLesson(childId, it.folder_id, sinceFor(it), c, settings.threshold);
    if (p.complete) {
      d.prepare("UPDATE study_plan_items SET status = 'done', done_at = ? WHERE id = ? AND status = 'pending'").run(nowIso(), it.id);
      touchedDays.add(it.day);
    }
  }
  for (const day of touchedDays) {
    const left = d.prepare("SELECT COUNT(*) AS n FROM study_plan_items WHERE child_id = ? AND day = ? AND status = 'pending'").get(childId, day) as { n: number };
    if (Number(left.n) > 0) continue;
    const had = d.prepare("SELECT 1 AS x FROM xp_events WHERE child_id = ? AND kind = 'plan-day' AND ref = ?").get(childId, `plan:${day}`);
    if (!had) awardActivityXp(childId, "plan-day", 20, `plan:${day}`, 40);
  }
}

export interface PlanItemView {
  id: string;
  day: string;
  weekday: string;
  status: string;
  origin: string;
  overdue: boolean;
  position: number;
  lesson: { id: string; name: string; group: string };
  subject: { id: string; name: string; type: string; color: string };
  progress: ItemProgress | null;
  done_at: string | null;
  note: string;
}

function itemViews(childId: string, items: ItemRow[], today: string, threshold: number): PlanItemView[] {
  if (!items.length) return [];
  const ids = [...new Set(items.map((i) => i.folder_id))];
  const folderMap = new Map<string, { name: string; parent_id: string | null }>();
  for (const r of getDb()
    .prepare(`SELECT id, name, parent_id FROM folders WHERE id IN (${placeholders(ids.length)})`)
    .all(...ids) as Array<{ id: string; name: string; parent_id: string | null }>) folderMap.set(r.id, r);
  const subjIds = [...new Set(items.map((i) => i.subject_folder_id))];
  const subjMap = new Map<string, { name: string; subject_type: string; color: string }>();
  for (const r of getDb()
    .prepare(`SELECT id, name, subject_type, color FROM folders WHERE id IN (${placeholders(subjIds.length)})`)
    .all(...subjIds) as Array<{ id: string; name: string; subject_type: string; color: string }>) subjMap.set(r.id, r);
  const content = lessonContent(ids);
  const groupOf = (id: string) => {
    const pid = folderMap.get(id)?.parent_id;
    if (!pid) return "";
    const p = getDb().prepare("SELECT name, kind FROM folders WHERE id = ?").get(pid) as { name: string; kind: string } | undefined;
    return p && p.kind === "unit" ? p.name : "";
  };
  return items.map((it) => {
    const subj = subjMap.get(it.subject_folder_id);
    return {
      id: it.id,
      day: it.day,
      weekday: arabicWeekday(it.day),
      status: it.status,
      origin: it.origin,
      overdue: it.status === "pending" && it.day < today,
      position: it.position,
      lesson: { id: it.folder_id, name: folderMap.get(it.folder_id)?.name || "", group: groupOf(it.folder_id) },
      subject: { id: it.subject_folder_id, name: subj?.name || "", type: subj?.subject_type || "other", color: subj?.color || "#2457A7" },
      progress: it.status === "cancelled" ? null : evaluateLesson(childId, it.folder_id, sinceFor(it), content.get(it.folder_id)!, threshold),
      done_at: it.done_at,
      note: it.note,
    };
  });
}

/** Consecutive study days (ending today or yesterday) whose lessons were all finished by the end of that day. */
export function planStreak(childId: string, today: string): number {
  const items = loadItems(childId, "AND status IN ('pending','done') AND day <= ?", today);
  const byDay = new Map<string, ItemRow[]>();
  for (const it of items) {
    const l = byDay.get(it.day) || [];
    l.push(it);
    byDay.set(it.day, l);
  }
  const days = [...byDay.keys()].sort().reverse();
  let streak = 0;
  for (const day of days) {
    const list = byDay.get(day)!;
    const complete = list.every((i) => i.status === "done" && i.done_at !== null && Date.parse(i.done_at) <= dayEndMs(day));
    if (complete) streak++;
    else if (day === today) continue; // today is still open
    else break;
  }
  return streak;
}

export interface TodayPayload {
  enabled: true;
  day: string;
  weekday: string;
  isStudyDay: boolean;
  threshold: number;
  lockExtras: boolean;
  /** extras are locked right now (lock is on and today's plan is not finished) */
  lockActive: boolean;
  total: number;
  done: number;
  overdueCount: number;
  allDone: boolean;
  streak: number;
  items: PlanItemView[];
  /** lessons of today's plan that still need work (their ids stay open even while extras are locked) */
  openLessonIds: string[];
  parentQuizzes: Array<{ assignment_id: string; title: string; subject_name: string; total: number; due_at: string | null; overdue: boolean; status: string }>;
}

/** What the child sees: today's lessons plus anything overdue. null when the plan is off for this child. */
export function getTodayPlan(childId: string, today: string = dayKey()): TodayPayload | null {
  const settings = getPlanSettings(childId);
  if (!settings || !settings.enabled || !planVisibleToChild(childId)) return null;
  extendPlan(childId, today);
  reconcilePlan(childId);
  const rows = loadItems(
    childId,
    `AND status IN ('pending','done') AND (day = ? OR (status = 'pending' AND day < ?) OR (status = 'done' AND done_at >= ? AND done_at < ?))`,
    today,
    today,
    dayStartIso(today),
    dayStartIso(addDays(today, 1))
  );
  const items = itemViews(childId, rows, today, settings.threshold).sort(
    (a, b) => Number(b.overdue) - Number(a.overdue) || a.day.localeCompare(b.day) || a.position - b.position
  );
  const done = items.filter((i) => i.status === "done").length;
  const total = items.length;
  const allDone = total === 0 || done === total;
  let quizzes: TodayPayload["parentQuizzes"] = [];
  try {
    quizzes = listChildQuizzes(childId).pending.map((q) => ({
      assignment_id: q.assignment_id,
      title: q.title,
      subject_name: q.subject_name,
      total: q.total,
      due_at: q.due_at,
      overdue: q.overdue,
      status: q.status,
    }));
  } catch {
    quizzes = [];
  }
  return {
    enabled: true,
    day: today,
    weekday: arabicWeekday(today),
    isStudyDay: settings.study_days.includes(weekdayOf(today)),
    threshold: settings.threshold,
    lockExtras: settings.lock_extras,
    lockActive: settings.lock_extras && !allDone,
    total,
    done,
    overdueCount: items.filter((i) => i.overdue).length,
    allDone,
    streak: planStreak(childId, today),
    items,
    openLessonIds: items.filter((i) => i.status === "pending").map((i) => i.lesson.id),
    parentQuizzes: quizzes,
  };
}

// ============================================================================ parent view

export const STUDY_PLAN_AI_HOOK = {
  /**
   * Placeholder for a later «اقترح خطة بالذكاء الاصطناعي». Nothing calls an AI today, and the UI has no button for it.
   * When it exists it should return a PlanSettingsPatch (and optionally an ordered lesson list) for the parent to confirm.
   */
  available: false as const,
};

export async function suggestPlanWithAi(_childId: string): Promise<null> {
  void _childId;
  return null;
}

export function getParentPlanView(childId: string, today: string = dayKey()) {
  const child = getChildById(childId);
  if (!child) return null;
  const settings = getPlanSettings(childId);
  const subjects = childSubjects(childId);
  if (settings && settings.enabled) {
    extendPlan(childId, today);
    reconcilePlan(childId);
  }
  const threshold = settings?.threshold ?? 60;
  const subjectViews = subjects.map((s) => ({
    id: s.id,
    name: s.name,
    subject_type: s.subject_type,
    color: s.color,
    lessons: s.lessons.length,
    included: settings ? (!settings.subjects || settings.subjects.includes(s.id)) && s.lessons.length > 0 : s.lessons.length > 0,
    per_day: settings ? lessonsPerDay(settings, s.id) : 1,
  }));

  let week: { from: string; to: string; days: Array<{ day: string; weekday: string; isStudyDay: boolean; isToday: boolean; items: PlanItemView[] }>; planned: number; done: number } | null = null;
  let overdue: PlanItemView[] = [];
  let streak = 0;
  let todayPayload: TodayPayload | null = null;
  if (settings && settings.enabled) {
    const from = weekKey(Date.parse(`${today}T12:00:00+03:00`));
    const to = addDays(from, 6);
    const rows = loadItems(childId, "AND status IN ('pending','done','skipped','no_content') AND day >= ? AND day <= ?", from, to);
    const views = itemViews(childId, rows, today, threshold);
    const days = Array.from({ length: 7 }, (_, i) => {
      const day = addDays(from, i);
      return {
        day,
        weekday: arabicWeekday(day),
        isStudyDay: settings.study_days.includes(weekdayOf(day)),
        isToday: day === today,
        items: views.filter((v) => v.day === day),
      };
    });
    const counted = views.filter((v) => v.status === "pending" || v.status === "done");
    week = { from, to, days, planned: counted.length, done: counted.filter((v) => v.status === "done").length };
    overdue = itemViews(childId, loadItems(childId, "AND status = 'pending' AND day < ?", today), today, threshold);
    streak = planStreak(childId, today);
    // the child's own view, without the visibility rule (the parent looks at the plan before the child sees it)
    const asChild = getTodayPlanRaw(childId, today, settings);
    todayPayload = asChild;
  }
  return {
    child: { id: child.id, name: child.name, avatar: child.avatar, grade_level: child.grade_level },
    plan: settings,
    visibleToChild: settings ? planVisibleToChild(childId) : false,
    subjects: subjectViews,
    today: todayPayload,
    week,
    overdue,
    streak,
    aiSuggest: STUDY_PLAN_AI_HOOK,
  };
}

function getTodayPlanRaw(childId: string, today: string, settings: PlanSettings): TodayPayload {
  const rows = loadItems(
    childId,
    `AND status IN ('pending','done') AND (day = ? OR (status = 'pending' AND day < ?) OR (status = 'done' AND done_at >= ? AND done_at < ?))`,
    today,
    today,
    dayStartIso(today),
    dayStartIso(addDays(today, 1))
  );
  const items = itemViews(childId, rows, today, settings.threshold).sort(
    (a, b) => Number(b.overdue) - Number(a.overdue) || a.day.localeCompare(b.day) || a.position - b.position
  );
  const done = items.filter((i) => i.status === "done").length;
  const allDone = items.length === 0 || done === items.length;
  return {
    enabled: true,
    day: today,
    weekday: arabicWeekday(today),
    isStudyDay: settings.study_days.includes(weekdayOf(today)),
    threshold: settings.threshold,
    lockExtras: settings.lock_extras,
    lockActive: settings.lock_extras && !allDone,
    total: items.length,
    done,
    overdueCount: items.filter((i) => i.overdue).length,
    allDone,
    streak: planStreak(childId, today),
    items,
    openLessonIds: items.filter((i) => i.status === "pending").map((i) => i.lesson.id),
    parentQuizzes: [],
  };
}

// ============================================================================ parent actions on items

export type PlanItemAction =
  | { action: "skip"; itemId: string }
  | { action: "restore"; itemId: string }
  | { action: "up" | "down"; itemId: string }
  | { action: "move"; itemId: string; day: string }
  | { action: "swap"; itemId: string; folderId: string }
  | { action: "add"; day: string; folderId: string };

/** The ordered lessons of one subject with their place in the plan (for swapping / adding). */
export function listSubjectLessons(childId: string, subjectId: string) {
  const subject = childSubjects(childId).find((s) => s.id === subjectId);
  if (!subject) return null;
  const content = lessonContent(subject.lessons.map((l) => l.id));
  const items = loadItems(childId, "AND status IN ('pending','done','skipped','no_content')");
  const byFolder = new Map(items.map((i) => [i.folder_id, i]));
  return {
    subject: { id: subject.id, name: subject.name },
    lessons: subject.lessons.map((l) => {
      const c = content.get(l.id)!;
      const it = byFolder.get(l.id);
      return {
        id: l.id,
        name: l.name,
        group: l.group,
        hasContent: hasAnyContent(c),
        planned: it ? { day: it.day, status: it.status } : null,
      };
    }),
  };
}

export function applyItemAction(childId: string, act: PlanItemAction, today: string): { ok: true } | { error: string } {
  const d = db();
  const settings = getPlanSettings(childId);
  if (!settings) return { error: "الجدول غير مفعّل لهذا الطفل" };
  const load = (id: string) => d.prepare("SELECT * FROM study_plan_items WHERE id = ? AND child_id = ?").get(id, childId) as unknown as ItemRow | undefined;
  const nextPos = (day: string) =>
    (d.prepare("SELECT COALESCE(MAX(position), 0) AS m FROM study_plan_items WHERE child_id = ? AND day = ? AND position < 900").get(childId, day) as { m: number }).m + 1;
  const validLesson = (folderId: string) => childSubjects(childId).flatMap((s) => s.lessons).find((l) => l.id === folderId);
  const isStudy = (day: string) => /^\d{4}-\d{2}-\d{2}$/.test(day) && settings.study_days.includes(weekdayOf(day));

  if (act.action === "skip" || act.action === "restore") {
    const it = load(act.itemId);
    if (!it) return { error: "الدرس غير موجود في الجدول" };
    if (act.action === "skip") {
      if (it.status !== "pending") return { error: "يمكن تخطي الدروس غير المنتهية فقط" };
      d.prepare("UPDATE study_plan_items SET status = 'skipped', note = 'تخطّاه ولي الأمر' WHERE id = ?").run(it.id);
    } else {
      if (it.status !== "skipped") return { error: "الدرس ليس متخطّى" };
      const day = it.day < today ? today : it.day;
      d.prepare("UPDATE study_plan_items SET status = 'pending', note = '', day = ?, position = ?, origin = 'manual' WHERE id = ?").run(day, nextPos(day), it.id);
    }
    return { ok: true };
  }
  if (act.action === "up" || act.action === "down") {
    const it = load(act.itemId);
    if (!it || it.status !== "pending") return { error: "الدرس غير موجود في الجدول" };
    const peers = d
      .prepare("SELECT id, position FROM study_plan_items WHERE child_id = ? AND day = ? AND status = 'pending' ORDER BY position ASC, created_at ASC")
      .all(childId, it.day) as Array<{ id: string; position: number }>;
    const idx = peers.findIndex((p) => p.id === it.id);
    const swapWith = peers[idx + (act.action === "up" ? -1 : 1)];
    if (!swapWith) return { ok: true };
    // renumber the whole day so equal positions can't stick
    const order = peers.map((p) => p.id);
    [order[idx], order[idx + (act.action === "up" ? -1 : 1)]] = [order[idx + (act.action === "up" ? -1 : 1)], order[idx]];
    order.forEach((id, i) => d.prepare("UPDATE study_plan_items SET position = ? WHERE id = ?").run(i + 1, id));
    return { ok: true };
  }
  if (act.action === "move") {
    const it = load(act.itemId);
    if (!it || it.status !== "pending") return { error: "الدرس غير موجود في الجدول" };
    if (act.day < today) return { error: "لا يمكن النقل لأيام ماضية" };
    if (!isStudy(act.day)) return { error: "اختر يوم مذاكرة من أيام الجدول" };
    d.prepare("UPDATE study_plan_items SET day = ?, position = ?, origin = 'manual' WHERE id = ?").run(act.day, nextPos(act.day), it.id);
    return { ok: true };
  }
  if (act.action === "swap" || act.action === "add") {
    const lesson = validLesson(act.folderId);
    if (!lesson) return { error: "الدرس غير موجود في مكتبة الطفل" };
    const taken = d
      .prepare("SELECT id, status FROM study_plan_items WHERE child_id = ? AND folder_id = ? AND status IN ('pending','done')")
      .get(childId, act.folderId) as { id: string; status: string } | undefined;
    if (taken && taken.status === "done") return { error: "الدرس ده خلّصه الطفل بالفعل" };
    // a lesson planned for another day is pulled here (its old slot is cancelled, never deleted)
    if (taken && act.action === "swap" && taken.id === act.itemId) return { error: "ده نفس الدرس" };

    const content = lessonContent([act.folderId]).get(act.folderId)!;
    if (!hasAnyContent(content)) return { error: "الدرس ده ملوش محتوى لسه" };
    let day: string;
    let position: number;
    if (act.action === "swap") {
      const it = load(act.itemId);
      if (!it || it.status !== "pending") return { error: "الدرس غير موجود في الجدول" };
      day = it.day;
      position = it.position;
      d.prepare("UPDATE study_plan_items SET status = 'cancelled', note = 'اتبدّل بدرس تاني' WHERE id = ?").run(it.id);
    } else {
      if (act.day < today) return { error: "لا يمكن الإضافة لأيام ماضية" };
      if (!isStudy(act.day)) return { error: "اختر يوم مذاكرة من أيام الجدول" };
      day = act.day;
      position = nextPos(day);
    }
    if (taken) d.prepare("UPDATE study_plan_items SET status = 'cancelled', note = 'اتنقل لمكان تاني' WHERE id = ?").run(taken.id);
    // a lesson that was skipped or cancelled earlier is simply added again as a new item
    d.prepare(
      `INSERT INTO study_plan_items (id, child_id, day, subject_folder_id, folder_id, position, status, origin, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?)`
    ).run(`pi-${crypto.randomUUID().slice(0, 12)}`, childId, day, lesson.subjectId, act.folderId, position, act.action === "swap" ? "swap" : "manual", nowIso());
    return { ok: true };
  }
  return { error: "طلب غير صالح" };
}

// ============================================================================ weekly report

export interface WeeklyPlanStats {
  planned: number;
  done: number;
  pct: number | null;
  daysPlanned: number;
  daysCompleted: number;
  overdueNow: number;
  streak: number;
  lessons: Array<{ name: string; subject: string; status: string; day: string }>;
}

/** Plan completion for a Saturday-to-Friday week. null when the child has no active plan. */
export function getWeeklyPlanStats(childId: string, fromDay: string, toDay: string, today: string = dayKey()): WeeklyPlanStats | null {
  try {
    const settings = getPlanSettings(childId);
    if (!settings || !settings.enabled) return null;
    const rows = loadItems(childId, "AND status IN ('pending','done') AND day >= ? AND day <= ?", fromDay, toDay);
    const views = itemViews(childId, rows, today, settings.threshold);
    const planned = rows.length;
    const done = rows.filter((r) => r.status === "done").length;
    const byDay = new Map<string, ItemRow[]>();
    for (const r of rows) byDay.set(r.day, [...(byDay.get(r.day) || []), r]);
    let daysCompleted = 0;
    for (const [day, list] of byDay) if (day <= today && list.every((i) => i.status === "done")) daysCompleted++;
    const overdueNow = (db().prepare("SELECT COUNT(*) AS n FROM study_plan_items WHERE child_id = ? AND status = 'pending' AND day < ?").get(childId, today) as { n: number }).n;
    return {
      planned,
      done,
      pct: planned ? Math.round((done / planned) * 100) : null,
      daysPlanned: byDay.size,
      daysCompleted,
      overdueNow: Number(overdueNow),
      streak: planStreak(childId, today),
      lessons: views.map((v) => ({ name: v.lesson.name, subject: v.subject.name, status: v.status, day: v.day })),
    };
  } catch {
    return null;
  }
}
