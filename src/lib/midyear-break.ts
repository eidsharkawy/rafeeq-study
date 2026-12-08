import { dayKey } from "./dates";
import { getDb, recordWordProgress } from "./db";
import { FOUNDATION_LIBRARY_ID } from "./grades";
import { isRightAnswer } from "./learn-shared";
import {
  descendantsOf,
  ensureLearningSchema,
  placeholders,
  recordItemReview,
  seededRandom,
  visibleFolders,
} from "./learning";
import {
  addDays,
  arabicWeekday,
  DEFAULT_MIDYEAR_SETTINGS,
  isValidDayKey,
  MIDYEAR_SET_SIZE,
  midyearDayState,
  nextScheduledDay,
  normalizeMidyearDays,
  scheduledDaysBetween,
  selectMidyearSet,
  type MidyearCandidate,
  type MidyearDayState,
  type MidyearItemKind,
  type MidyearSettings,
} from "./midyear-break-core";
import { ensureChoiceQuestion, isCorruptChoiceQuestion } from "./quiz-choice-helper";
import { ensureTimesSchema, recordAnswers as recordTimesAnswers } from "./times-tables";

/**
 * Mid-year break light plan (خطة إجازة نصف السنة) — storage + serving.
 *
 * Additive only: two lazy tables. Settings default to enabled, Saturday /
 * Monday / Wednesday, from 8 January 2027 (a Friday, so the first set lands
 * Saturday 9 January), no end date. The default is virtual until a parent
 * opens the parent card or changes something — only an authenticated parent
 * view/action writes the settings row, so deploying this creates nothing.
 *
 * A scheduled day's set is assigned on the child's first view of that day and
 * stored as a snapshot, so re-opening the app never reshuffles it. A missed
 * day creates nothing, costs nothing (no streak/XP is touched anywhere here)
 * and is never made up: the next scheduled day serves its own short set.
 * Answers feed the existing spaced-repetition / word-progress / times-facts
 * records exactly once — completing an already-done day records nothing again.
 */

export const MIDYEAR_DDL = `
  CREATE TABLE IF NOT EXISTS midyear_break_settings (
    child_id TEXT PRIMARY KEY,
    enabled INTEGER NOT NULL DEFAULT 1,
    days_json TEXT NOT NULL DEFAULT '[6,1,3]',
    start_date TEXT NOT NULL DEFAULT '2027-01-08',
    end_date TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS midyear_break_days (
    child_id TEXT NOT NULL,
    day TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'assigned',
    items_json TEXT NOT NULL DEFAULT '[]',
    score INTEGER,
    total INTEGER NOT NULL DEFAULT 0,
    done_at TEXT,
    created_at TEXT NOT NULL,
    PRIMARY KEY (child_id, day)
  );
  CREATE INDEX IF NOT EXISTS idx_midyear_break_days_child ON midyear_break_days(child_id, day);
`;

let schemaReady = false;
export function ensureMidyearSchema() {
  if (schemaReady) return;
  getDb().exec(MIDYEAR_DDL);
  ensureLearningSchema();
  ensureTimesSchema();
  schemaReady = true;
}
function db() {
  ensureMidyearSchema();
  return getDb();
}

const nowIso = () => new Date().toISOString();

export interface MidyearSettingsView extends MidyearSettings {
  /** False while the child is still on the untouched defaults (no row written yet). */
  persisted: boolean;
}

interface SettingsRow {
  enabled: number;
  days_json: string;
  start_date: string;
  end_date: string | null;
}

function parseDays(json: string): number[] {
  try {
    const parsed = JSON.parse(json);
    const normalized = normalizeMidyearDays(parsed);
    if (normalized.ok) return normalized.days;
  } catch {
    /* fall through to defaults */
  }
  return [...DEFAULT_MIDYEAR_SETTINGS.days];
}

/** Current settings; virtual defaults when no row exists yet (writes nothing). */
export function getMidyearSettings(childId: string): MidyearSettingsView {
  const row = db()
    .prepare("SELECT enabled, days_json, start_date, end_date FROM midyear_break_settings WHERE child_id = ?")
    .get(childId) as SettingsRow | undefined;
  if (!row) return { ...DEFAULT_MIDYEAR_SETTINGS, days: [...DEFAULT_MIDYEAR_SETTINGS.days], persisted: false };
  return {
    enabled: row.enabled === 1,
    days: parseDays(row.days_json),
    startDate: isValidDayKey(row.start_date) ? row.start_date : DEFAULT_MIDYEAR_SETTINGS.startDate,
    endDate: isValidDayKey(row.end_date) ? row.end_date : null,
    persisted: true,
  };
}

/** Write the default row if absent. Called only from authenticated parent views/actions. */
export function ensureMidyearSettings(childId: string): MidyearSettingsView {
  const now = nowIso();
  db()
    .prepare(
      `INSERT OR IGNORE INTO midyear_break_settings (child_id, enabled, days_json, start_date, end_date, created_at, updated_at)
       VALUES (?, 1, ?, ?, NULL, ?, ?)`
    )
    .run(childId, JSON.stringify(DEFAULT_MIDYEAR_SETTINGS.days), DEFAULT_MIDYEAR_SETTINGS.startDate, now, now);
  return getMidyearSettings(childId);
}

export type UpdateMidyearResult =
  | { ok: true; settings: MidyearSettingsView }
  | { ok: false; error: "friday" | "count" | "invalid-days" | "invalid-end-date" };

export interface MidyearSettingsPatch {
  enabled?: boolean;
  days?: unknown;
  endDate?: string | null;
}

/** Parent update: enable/disable, pick exactly three non-Friday days, optional end date. */
export function updateMidyearSettings(childId: string, patch: MidyearSettingsPatch): UpdateMidyearResult {
  const current = ensureMidyearSettings(childId);
  let { enabled, days, endDate } = current;
  if (patch.enabled !== undefined) enabled = Boolean(patch.enabled);
  if (patch.days !== undefined) {
    const normalized = normalizeMidyearDays(patch.days);
    if (!normalized.ok) {
      return {
        ok: false,
        error: normalized.error === "invalid" ? "invalid-days" : normalized.error,
      };
    }
    days = normalized.days;
  }
  if (patch.endDate !== undefined) {
    if (patch.endDate === null || patch.endDate === "") {
      endDate = null;
    } else if (isValidDayKey(patch.endDate) && patch.endDate >= current.startDate) {
      endDate = patch.endDate;
    } else {
      return { ok: false, error: "invalid-end-date" };
    }
  }
  db()
    .prepare(
      "UPDATE midyear_break_settings SET enabled = ?, days_json = ?, end_date = ?, updated_at = ? WHERE child_id = ?"
    )
    .run(enabled ? 1 : 0, JSON.stringify(days), endDate, nowIso(), childId);
  return { ok: true, settings: getMidyearSettings(childId) };
}

// ============================================================================ day set

export type MidyearSetItem =
  | {
      kind: "question";
      id: string;
      question_type: string;
      prompt: string;
      options: string[];
      answer: string;
      unit: string;
      source: "weak" | "due" | "even";
    }
  | {
      kind: "word";
      id: string;
      word: string;
      options: string[];
      answer: string;
      unit: string;
      source: "weak" | "due" | "even";
    }
  | {
      kind: "times";
      id: string;
      a: number;
      b: number;
      options: string[];
      answer: string;
      unit: string;
      source: "weak" | "due" | "even";
    };

export interface MidyearDaySet {
  day: string;
  weekday: string;
  status: "assigned" | "done";
  score: number | null;
  items: MidyearSetItem[];
}

export interface MidyearProgress {
  /** Scheduled days completed. */
  doneDays: number;
  /** Scheduled days that passed without a completed set. Neutral: nothing is owed. */
  skippedDays: number;
  /** Scheduled days from the start through today. */
  scheduledSoFar: number;
  lastDoneDay: string | null;
}

export interface MidyearChildPayload {
  child_id: string;
  today: string;
  state: MidyearDayState;
  settings: MidyearSettingsView;
  /** Next scheduled day after today (null when disabled/ended). */
  next_day: string | null;
  set: MidyearDaySet | null;
  progress: MidyearProgress;
}

function progressFor(childId: string, settings: MidyearSettings, today: string): MidyearProgress {
  const scheduled = scheduledDaysBetween(settings, settings.startDate, today);
  const doneRows = db()
    .prepare(
      "SELECT day FROM midyear_break_days WHERE child_id = ? AND status = 'done' AND day <= ? ORDER BY day ASC"
    )
    .all(childId, today) as Array<{ day: string }>;
  const doneSet = new Set(doneRows.map((r) => r.day));
  const pastScheduled = scheduled.filter((d) => d < today);
  return {
    doneDays: scheduled.filter((d) => doneSet.has(d)).length,
    skippedDays: pastScheduled.filter((d) => !doneSet.has(d)).length,
    scheduledSoFar: scheduled.length,
    lastDoneDay: doneRows.length ? doneRows[doneRows.length - 1].day : null,
  };
}

interface SubjectFolders {
  name: string;
  folderIds: string[];
}

/** The child's grade subjects (foundation excluded) with their descendant folders. */
function subjectFolders(childId: string): SubjectFolders[] {
  const folders = visibleFolders(childId);
  return folders
    .filter((f) => f.kind === "subject" && f.child_id !== FOUNDATION_LIBRARY_ID)
    .map((s) => ({ name: s.name, folderIds: descendantsOf(s.id, folders) }));
}

function gatherCandidates(childId: string, day: string): MidyearCandidate[] {
  const d = db();
  const subjects = subjectFolders(childId);
  const subjectOfFolder = new Map<string, string>();
  for (const s of subjects) for (const id of s.folderIds) subjectOfFolder.set(id, s.name);
  const folderIds = [...subjectOfFolder.keys()];

  // Items served in the most recent earlier set are deprioritized.
  const prev = d
    .prepare(
      "SELECT items_json FROM midyear_break_days WHERE child_id = ? AND day < ? ORDER BY day DESC LIMIT 1"
    )
    .get(childId, day) as { items_json: string } | undefined;
  const recent = new Set<string>();
  if (prev) {
    try {
      for (const item of JSON.parse(prev.items_json) as Array<{ kind: string; id: string }>) {
        recent.add(`${item.kind}:${item.id}`);
      }
    } catch {
      /* ignore a corrupt snapshot */
    }
  }

  const candidates: MidyearCandidate[] = [];
  const dueCutoff = new Date(`${addDays(day, 1)}T00:00:00+03:00`).toISOString();

  if (folderIds.length > 0) {
    const ph = placeholders(folderIds.length);
    const questions = d
      .prepare(
        `SELECT q.id, q.folder_id, coalesce(ir.lapses, 0) AS lapses,
                coalesce(ir.last_result, 1) AS last_result, ir.due_at
         FROM questions q
         LEFT JOIN item_reviews ir ON ir.child_id = ? AND ir.item_type = 'question' AND ir.item_id = q.id
         WHERE q.folder_id IN (${ph})`
      )
      .all(childId, ...folderIds) as Array<{
      id: string;
      folder_id: string;
      lapses: number;
      last_result: number;
      due_at: string | null;
    }>;
    for (const q of questions) {
      candidates.push({
        kind: "question",
        id: q.id,
        subject: subjectOfFolder.get(q.folder_id) || "",
        weakness: Number(q.lapses || 0) * 2 + (q.last_result === 0 ? 1 : 0),
        due: Boolean(q.due_at && q.due_at < dueCutoff),
        recentlyAssigned: recent.has(`question:${q.id}`),
      });
    }

    const words = d
      .prepare(
        `SELECT v.id, v.folder_id, coalesce(wp.wrong_count, 0) AS wrongs,
                coalesce(wp.mastery_level, 0) AS mastery, wp.next_review_at
         FROM vocab_words v
         LEFT JOIN word_progress wp ON wp.child_id = ? AND wp.word_id = v.id
         WHERE v.folder_id IN (${ph})`
      )
      .all(childId, ...folderIds) as Array<{
      id: string;
      folder_id: string;
      wrongs: number;
      mastery: number;
      next_review_at: string | null;
    }>;
    for (const w of words) {
      const attempted = w.next_review_at !== null;
      candidates.push({
        kind: "word",
        id: w.id,
        subject: subjectOfFolder.get(w.folder_id) || "",
        weakness: Number(w.wrongs || 0),
        due: Boolean(attempted && w.next_review_at! < dueCutoff && Number(w.mastery || 0) < 5),
        recentlyAssigned: recent.has(`word:${w.id}`),
      });
    }
  }

  const facts = d
    .prepare(
      `SELECT a, b, wrong, review_stage, next_review_at FROM tt_facts
       WHERE child_id = ? AND (wrong > 0 OR review_stage > 0)`
    )
    .all(childId) as Array<{
    a: number;
    b: number;
    wrong: number;
    review_stage: number;
    next_review_at: string;
  }>;
  for (const f of facts) {
    const id = `${f.a}x${f.b}`;
    candidates.push({
      kind: "times",
      id,
      subject: "جدول الضرب",
      weakness: Number(f.wrong || 0),
      due: Boolean(f.review_stage > 0 && f.next_review_at && f.next_review_at < dueCutoff),
      recentlyAssigned: recent.has(`times:${id}`),
    });
  }

  return candidates;
}

function hydrateItems(
  childId: string,
  day: string,
  picked: ReturnType<typeof selectMidyearSet>
): MidyearSetItem[] {
  const d = db();
  const seed = `midyear:${childId}:${day}`;
  const subjects = subjectFolders(childId);
  const folderIds = subjects.flatMap((s) => s.folderIds);
  const items: MidyearSetItem[] = [];

  for (const { candidate, source } of picked) {
    if (candidate.kind === "question") {
      const row = d
        .prepare(
          `SELECT q.id, q.question_type, q.prompt, q.options_json, q.correct_answer, f.name AS unit
           FROM questions q JOIN folders f ON f.id = q.folder_id WHERE q.id = ?`
        )
        .get(candidate.id) as
        | {
            id: string;
            question_type: string;
            prompt: string;
            options_json: string;
            correct_answer: string;
            unit: string;
          }
        | undefined;
      if (!row) continue;
      let options: string[] = [];
      try {
        options = JSON.parse(row.options_json || "[]") as string[];
      } catch {
        options = [];
      }
      if (
        isCorruptChoiceQuestion({
          question_type: row.question_type,
          options,
          correct_answer: row.correct_answer,
        })
      ) {
        continue;
      }
      const pool =
        folderIds.length > 0
          ? (
              d
                .prepare(
                  `SELECT correct_answer FROM questions WHERE folder_id IN (${placeholders(folderIds.length)}) LIMIT 400`
                )
                .all(...folderIds) as Array<{ correct_answer: string }>
            ).map((r) => r.correct_answer)
          : [];
      const ensured = ensureChoiceQuestion(
        {
          id: row.id,
          question_type: row.question_type,
          prompt: row.prompt,
          options,
          correct_answer: row.correct_answer,
        },
        pool,
        `${seed}:${row.id}`
      );
      if (!ensured) continue;
      items.push({
        kind: "question",
        id: row.id,
        question_type: ensured.question_type,
        prompt: row.prompt,
        options: ensured.options,
        answer: row.correct_answer,
        unit: row.unit,
        source,
      });
    } else if (candidate.kind === "word") {
      const row = d
        .prepare(
          `SELECT v.id, v.word, v.meaning_ar, v.folder_id, f.name AS unit
           FROM vocab_words v JOIN folders f ON f.id = v.folder_id WHERE v.id = ?`
        )
        .get(candidate.id) as
        | { id: string; word: string; meaning_ar: string; folder_id: string; unit: string }
        | undefined;
      if (!row || !row.meaning_ar) continue;
      const meanings =
        folderIds.length > 0
          ? (
              d
                .prepare(
                  `SELECT meaning_ar FROM vocab_words WHERE folder_id IN (${placeholders(folderIds.length)}) LIMIT 400`
                )
                .all(...folderIds) as Array<{ meaning_ar: string }>
            ).map((r) => r.meaning_ar)
          : [];
      const rand = seededRandom(`${seed}:word:${row.id}`);
      const distractors = [...new Set(meanings.filter((m) => m && m !== row.meaning_ar))]
        .sort(() => rand() - 0.5)
        .slice(0, 3);
      if (distractors.length === 0) continue;
      const options = [row.meaning_ar, ...distractors].sort(() => rand() - 0.5);
      items.push({
        kind: "word",
        id: row.id,
        word: row.word,
        options,
        answer: row.meaning_ar,
        unit: row.unit,
        source,
      });
    } else {
      const [a, b] = candidate.id.split("x").map(Number);
      if (!a || !b) continue;
      const answer = a * b;
      const rand = seededRandom(`${seed}:tt:${candidate.id}`);
      const options = [...new Set([answer, answer + a, Math.max(1, answer - b), answer + b])]
        .map(String)
        .sort(() => rand() - 0.5);
      items.push({
        kind: "times",
        id: candidate.id,
        a,
        b,
        options,
        answer: String(answer),
        unit: "جدول الضرب",
        source,
      });
    }
  }
  return items;
}

function readDaySet(childId: string, day: string): MidyearDaySet | null {
  const row = db()
    .prepare("SELECT status, items_json, score FROM midyear_break_days WHERE child_id = ? AND day = ?")
    .get(childId, day) as { status: string; items_json: string; score: number | null } | undefined;
  if (!row) return null;
  let items: MidyearSetItem[] = [];
  try {
    items = JSON.parse(row.items_json) as MidyearSetItem[];
  } catch {
    items = [];
  }
  return {
    day,
    weekday: arabicWeekday(day),
    status: row.status === "done" ? "done" : "assigned",
    score: row.score,
    items,
  };
}

/**
 * Assign (or return) today's set. Deterministic per child+date: the first
 * view builds it from the child's weak/due evidence and stores the snapshot;
 * every later view returns that same snapshot.
 */
function assignDaySet(childId: string, day: string): MidyearDaySet {
  const existing = readDaySet(childId, day);
  if (existing) return existing;

  const candidates = gatherCandidates(childId, day);
  // Pick a few spares so corrupt/unhydratable items can be topped up.
  const picked = selectMidyearSet(candidates, day, MIDYEAR_SET_SIZE + 2);
  const items = hydrateItems(childId, day, picked).slice(0, MIDYEAR_SET_SIZE);

  const d = db();
  d.prepare(
    `INSERT OR IGNORE INTO midyear_break_days (child_id, day, status, items_json, score, total, done_at, created_at)
     VALUES (?, ?, 'assigned', ?, NULL, ?, NULL, ?)`
  ).run(childId, day, JSON.stringify(items), items.length, nowIso());
  return (
    readDaySet(childId, day) || {
      day,
      weekday: arabicWeekday(day),
      status: "assigned",
      score: null,
      items,
    }
  );
}

/**
 * The child's plan view for today (Asia/Riyadh). Upcoming / Friday / rest /
 * disabled / ended days serve no set and create no day row; a scheduled day
 * assigns its short set on first view.
 */
export function getMidyearForChild(childId: string, nowMs = Date.now()): MidyearChildPayload {
  const today = dayKey(nowMs);
  const settings = getMidyearSettings(childId);
  const state = midyearDayState(settings, today);
  return {
    child_id: childId,
    today,
    state,
    settings,
    next_day: nextScheduledDay(settings, today),
    set: state === "scheduled" ? assignDaySet(childId, today) : null,
    progress: progressFor(childId, settings, today),
  };
}

export interface MidyearAnswer {
  kind: MidyearItemKind;
  id: string;
  chosen: string;
}

export type CompleteMidyearResult =
  | { ok: true; alreadyDone: boolean; score: number; total: number }
  | { ok: false; error: "not-scheduled" | "not-assigned" | "incomplete" };

/**
 * Record a finished set through the existing review systems, exactly once.
 * Correctness is recomputed server-side from the stored snapshot; answers
 * for items that were not assigned are ignored, and every assigned item must
 * be answered. A repeat submission returns the stored score and records
 * nothing again. Only today's scheduled set can be completed — a missed day
 * stays skipped forever, with no penalty and no catch-up.
 */
export function completeMidyearDay(
  childId: string,
  answers: MidyearAnswer[],
  nowMs = Date.now()
): CompleteMidyearResult {
  const today = dayKey(nowMs);
  const settings = getMidyearSettings(childId);
  if (midyearDayState(settings, today) !== "scheduled") return { ok: false, error: "not-scheduled" };
  const set = readDaySet(childId, today);
  if (!set) return { ok: false, error: "not-assigned" };
  if (set.status === "done") {
    return { ok: true, alreadyDone: true, score: set.score ?? 0, total: set.items.length };
  }

  const chosenByKey = new Map<string, string>();
  for (const answer of answers || []) {
    if (!answer || typeof answer.id !== "string") continue;
    chosenByKey.set(`${answer.kind}:${answer.id}`, String(answer.chosen ?? ""));
  }
  const graded = set.items.map((item) => {
    const chosen = chosenByKey.get(`${item.kind}:${item.id}`);
    return { item, chosen, correct: chosen !== undefined && isRightAnswer(chosen, item.answer) };
  });
  if (graded.some((g) => g.chosen === undefined || g.chosen.trim() === "")) {
    return { ok: false, error: "incomplete" };
  }
  const score = graded.filter((g) => g.correct).length;

  for (const { item, correct } of graded) {
    if (item.kind === "question") recordItemReview(childId, "question", item.id, correct, "midyear-break");
    else if (item.kind === "word") recordWordProgress(item.id, correct, "midyear-break", childId);
  }
  const times = graded.filter((g) => g.item.kind === "times");
  if (times.length > 0) {
    recordTimesAnswers(
      childId,
      times.map(({ item, correct }) => {
        const t = item as Extract<MidyearSetItem, { kind: "times" }>;
        return { a: t.a, b: t.b, given: correct ? t.a * t.b : null, correct, ms: 0 };
      }),
      { review: true, deliberate: true }
    );
  }

  db()
    .prepare(
      `UPDATE midyear_break_days SET status = 'done', score = ?, total = ?, done_at = ?
       WHERE child_id = ? AND day = ? AND status = 'assigned'`
    )
    .run(score, set.items.length, nowIso(), childId, today);
  return { ok: true, alreadyDone: false, score, total: set.items.length };
}

// ============================================================================ parent view

export interface ParentMidyearChild {
  child: { id: string; name: string; avatar: string; color: string; grade_level: string };
  settings: MidyearSettingsView;
  state: MidyearDayState;
  next_day: string | null;
  today_status: "done" | "pending" | null;
  progress: MidyearProgress;
}

/**
 * Every child of this parent with their plan settings/status. This is an
 * authenticated parent view, so default settings rows are created lazily here
 * (and only here / on parent update) — never by deploying or by a child view.
 * Reading the parent view never assigns a day set.
 */
export function getMidyearForParent(
  parentId: string,
  nowMs = Date.now()
): { today: string; children: ParentMidyearChild[] } {
  const today = dayKey(nowMs);
  const kids = db()
    .prepare(
      "SELECT id, name, avatar, color, grade_level FROM children WHERE parent_id = ? ORDER BY sort_order ASC, created_at ASC"
    )
    .all(parentId) as Array<{
    id: string;
    name: string;
    avatar: string;
    color: string;
    grade_level: string;
  }>;
  return {
    today,
    children: kids.map((child) => {
      const settings = ensureMidyearSettings(child.id);
      const state = midyearDayState(settings, today);
      const todaySet = state === "scheduled" ? readDaySet(child.id, today) : null;
      return {
        child,
        settings,
        state,
        next_day: nextScheduledDay(settings, today),
        today_status:
          state === "scheduled" ? (todaySet?.status === "done" ? "done" : "pending") : null,
        progress: progressFor(child.id, settings, today),
      };
    }),
  };
}
