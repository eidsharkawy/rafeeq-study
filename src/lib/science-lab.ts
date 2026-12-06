import crypto from "node:crypto";
import { getDb, getSetting, setSetting } from "./db";
import { awardActivityXp } from "./gamification";
import { normalizeAnswer } from "./learn-shared";
import { seededRandom, shuffle } from "./learning";

/**
 * Science Lab (مختبر العلوم): one safe, household-tools practical experiment per leaf science lesson.
 *
 * Additive only: two new tables (`science_labs`, `science_lab_progress`), created lazily with
 * CREATE TABLE IF NOT EXISTS so existing schemas stay untouched.
 *
 * Feature flag: visible to the owner account (and owner's children) until `SCIENCE_LAB_ALL=1` or
 * app setting `science_lab_all` = "1" switches it on for everyone.
 */

export const SCIENCE_LAB_DDL = `
  CREATE TABLE IF NOT EXISTS science_labs (
    id TEXT PRIMARY KEY,
    library_id TEXT NOT NULL,
    subject_folder_id TEXT NOT NULL,
    unit_folder_id TEXT NOT NULL UNIQUE,
    chapter_folder_id TEXT NOT NULL DEFAULT '',
    title TEXT NOT NULL,
    goal TEXT NOT NULL,
    tools_json TEXT NOT NULL DEFAULT '[]',
    steps_json TEXT NOT NULL DEFAULT '[]',
    observe TEXT NOT NULL DEFAULT '',
    explanation TEXT NOT NULL DEFAULT '',
    safety_note TEXT NOT NULL DEFAULT '',
    needs_adult INTEGER NOT NULL DEFAULT 0,
    predict_prompt TEXT NOT NULL DEFAULT '',
    predict_reveal TEXT NOT NULL DEFAULT '',
    checks_json TEXT NOT NULL DEFAULT '[]',
    sim_json TEXT NOT NULL DEFAULT '',
    source_pages TEXT NOT NULL DEFAULT '',
    book_id TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_science_labs_subject ON science_labs(subject_folder_id);
  CREATE INDEX IF NOT EXISTS idx_science_labs_unit ON science_labs(unit_folder_id);

  CREATE TABLE IF NOT EXISTS science_lab_progress (
    child_id TEXT NOT NULL,
    lab_id TEXT NOT NULL,
    predicted INTEGER NOT NULL DEFAULT 0,
    revealed INTEGER NOT NULL DEFAULT 0,
    checks_correct INTEGER NOT NULL DEFAULT 0,
    checks_total INTEGER NOT NULL DEFAULT 0,
    completed INTEGER NOT NULL DEFAULT 0,
    completed_at TEXT,
    xp INTEGER NOT NULL DEFAULT 0,
    answers_json TEXT NOT NULL DEFAULT '{}',
    updated_at TEXT NOT NULL,
    PRIMARY KEY (child_id, lab_id)
  );
`;

let schemaReady = false;
export function ensureScienceLabSchema() {
  if (schemaReady) return;
  getDb().exec(SCIENCE_LAB_DDL);
  schemaReady = true;
}

function db() {
  ensureScienceLabSchema();
  return getDb();
}

const nowIso = () => new Date().toISOString();

// ============================================================================ feature flag

export const SCIENCE_LAB_SETTING = "science_lab_all";

/** True when Science Lab is enabled for all parents and children (env var or app setting). */
export function scienceLabForEveryone(): boolean {
  const env = (process.env.SCIENCE_LAB_ALL || "").trim().toLowerCase();
  if (env === "1" || env === "true") return true;
  return getSetting(SCIENCE_LAB_SETTING) === "1";
}

export function scienceLabFlagSource(): "env" | "setting" | "off" {
  const env = (process.env.SCIENCE_LAB_ALL || "").trim().toLowerCase();
  if (env === "1" || env === "true") return "env";
  return getSetting(SCIENCE_LAB_SETTING) === "1" ? "setting" : "off";
}

export function setScienceLabForEveryone(on: boolean) {
  setSetting(SCIENCE_LAB_SETTING, on ? "1" : "0");
}

/** Visible to the owner account, or to any parent once the flag is on for everyone. */
export function scienceLabEnabledFor(parent: { role: string } | null | undefined): boolean {
  if (!parent) return false;
  return parent.role === "owner" || scienceLabForEveryone();
}

/** A child may access Science Lab if the flag is on or the child belongs to the owner account. */
export function scienceLabEnabledForChild(childId: string | null | undefined): boolean {
  if (scienceLabForEveryone()) return true;
  if (!childId) return false;
  const row = db()
    .prepare("SELECT p.role AS role FROM children c JOIN parents p ON p.id = c.parent_id WHERE c.id = ?")
    .get(childId) as { role?: string } | undefined;
  return row?.role === "owner";
}

// ============================================================================ types

export interface ScienceLabStep {
  text: string;
  adult?: boolean;
}

export interface ScienceLabCheck {
  prompt: string;
  options: string[];
  correct: string;
  explanation: string;
}

export type ScienceLabSimType =
  | "shadow"
  | "temp-state"
  | "sound-wave"
  | "light-reflect"
  | "lens-focus"
  | "wind-car"
  | "rubber-band"
  | "soil-water"
  | "tectonic-plates"
  | "equation-balance"
  | "heat-transfer"
  | "photosynthesis"
  | "thermal-systems";

export interface ScienceLabSimSpec {
  type: ScienceLabSimType;
  title?: string;
  caption?: string;
}

const VALID_SIM_TYPES = new Set<ScienceLabSimType>([
  "shadow",
  "temp-state",
  "sound-wave",
  "light-reflect",
  "lens-focus",
  "wind-car",
  "rubber-band",
  "soil-water",
  "tectonic-plates",
  "equation-balance",
  "heat-transfer",
  "photosynthesis",
  "thermal-systems",
]);

export interface ScienceLabUpsertInput {
  id?: string;
  library_id: string;
  subject_folder_id: string;
  unit_folder_id: string;
  chapter_folder_id?: string;
  title: string;
  goal: string;
  tools: string[];
  steps: ScienceLabStep[];
  observe: string;
  explanation: string;
  safety_note: string;
  needs_adult: boolean;
  predict_prompt: string;
  predict_reveal: string;
  checks: ScienceLabCheck[];
  sim?: ScienceLabSimSpec | null;
  source_pages?: string;
  book_id?: string;
}

interface LabRow {
  id: string;
  library_id: string;
  subject_folder_id: string;
  unit_folder_id: string;
  chapter_folder_id: string;
  title: string;
  goal: string;
  tools_json: string;
  steps_json: string;
  observe: string;
  explanation: string;
  safety_note: string;
  needs_adult: number;
  predict_prompt: string;
  predict_reveal: string;
  checks_json: string;
  sim_json: string;
  source_pages: string;
  book_id: string;
  created_at: string;
}

interface ProgressRow {
  child_id: string;
  lab_id: string;
  predicted: number;
  revealed: number;
  checks_correct: number;
  checks_total: number;
  completed: number;
  completed_at: string | null;
  xp: number;
  answers_json: string;
  updated_at: string;
}

interface StoredProgressAnswers {
  predict?: string;
  checks?: Record<string, string>;
}

export interface ScienceLabProgressSummary {
  predicted: boolean;
  revealed: boolean;
  checks_correct: number;
  checks_total: number;
  completed: boolean;
  completed_at: string | null;
  xp: number;
  predict_text: string;
}

export interface ScienceLabSummary {
  id: string;
  library_id: string;
  subject_folder_id: string;
  unit_folder_id: string;
  chapter_folder_id: string;
  unit_name: string;
  chapter_name: string;
  title: string;
  goal: string;
  needs_adult: boolean;
  has_sim: boolean;
  checks_count: number;
  source_pages: string;
  progress: ScienceLabProgressSummary | null;
}

export interface ScienceLabClientCheck {
  index: number;
  prompt: string;
  options: string[];
  student_answer: string;
  is_correct: boolean | null;
  correct?: string;
  explanation?: string;
}

export interface ScienceLabClientView {
  id: string;
  library_id: string;
  subject_folder_id: string;
  unit_folder_id: string;
  chapter_folder_id: string;
  subject_name: string;
  chapter_name: string;
  unit_name: string;
  title: string;
  goal: string;
  tools: string[];
  steps: ScienceLabStep[];
  safety_note: string;
  needs_adult: boolean;
  predict_prompt: string;
  predict_reveal: string | null;
  observe: string | null;
  explanation: string | null;
  checks: ScienceLabClientCheck[];
  sim: ScienceLabSimSpec | null;
  source_pages: string;
  readOnly: boolean;
  progress: ScienceLabProgressSummary;
}

// ============================================================================ helpers

function safeJson<T>(raw: string, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function parseSteps(raw: string): ScienceLabStep[] {
  const arr = safeJson<unknown[]>(raw, []);
  if (!Array.isArray(arr)) return [];
  const out: ScienceLabStep[] = [];
  for (const item of arr) {
    if (typeof item === "string") {
      if (item.trim()) out.push({ text: item.trim() });
    } else if (item && typeof item === "object") {
      const text = String((item as { text?: unknown }).text || "").trim();
      const adult = Boolean((item as { adult?: unknown }).adult);
      if (text) out.push(adult ? { text, adult: true } : { text });
    }
  }
  return out;
}

function parseChecks(raw: string): ScienceLabCheck[] {
  const arr = safeJson<unknown[]>(raw, []);
  if (!Array.isArray(arr)) return [];
  const out: ScienceLabCheck[] = [];
  for (const item of arr) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const prompt = String(obj.prompt || "").trim();
    const options = Array.isArray(obj.options) ? obj.options.map((o) => String(o || "").trim()).filter(Boolean) : [];
    const correct = String(obj.correct || "").trim();
    const explanation = String(obj.explanation || "").trim();
    if (prompt && options.length >= 2 && correct) {
      out.push({ prompt, options, correct, explanation });
    }
  }
  return out;
}

function parseSim(raw: string): ScienceLabSimSpec | null {
  if (!raw || !raw.trim()) return null;
  const parsed = safeJson<Record<string, unknown> | null>(raw, null);
  if (!parsed || typeof parsed !== "object") return null;
  const t = parsed.type;
  if (typeof t !== "string" || !VALID_SIM_TYPES.has(t as ScienceLabSimType)) return null;
  return {
    type: t as ScienceLabSimType,
    title: typeof parsed.title === "string" ? parsed.title : undefined,
    caption: typeof parsed.caption === "string" ? parsed.caption : undefined,
  };
}

function parseProgressAnswers(raw: string): StoredProgressAnswers {
  const parsed = safeJson<Record<string, unknown>>(raw, {});
  const predict = typeof parsed.predict === "string" ? parsed.predict : "";
  const checks: Record<string, string> = {};
  if (parsed.checks && typeof parsed.checks === "object" && !Array.isArray(parsed.checks)) {
    for (const [k, v] of Object.entries(parsed.checks as Record<string, unknown>)) {
      if (typeof v === "string") checks[k] = v;
    }
  }
  return { predict, checks };
}

function toProgressSummary(row: ProgressRow | undefined, checksTotalFallback: number): ScienceLabProgressSummary {
  if (!row) {
    return {
      predicted: false,
      revealed: false,
      checks_correct: 0,
      checks_total: checksTotalFallback,
      completed: false,
      completed_at: null,
      xp: 0,
      predict_text: "",
    };
  }
  const answers = parseProgressAnswers(row.answers_json);
  return {
    predicted: Boolean(row.predicted),
    revealed: Boolean(row.revealed),
    checks_correct: Number(row.checks_correct || 0),
    checks_total: Number(row.checks_total || checksTotalFallback),
    completed: Boolean(row.completed),
    completed_at: row.completed_at || null,
    xp: Number(row.xp || 0),
    predict_text: answers.predict || "",
  };
}

export function deterministicLabId(unitFolderId: string): string {
  const clean = unitFolderId.replace(/^fld-/, "").replace(/[^a-zA-Z0-9_-]/g, "");
  return clean ? `lab-${clean}` : `lab-${crypto.randomUUID().slice(0, 12)}`;
}

// ============================================================================ queries & mutations

export function upsertScienceLab(input: ScienceLabUpsertInput): { id: string } {
  const d = db();
  const id = input.id || deterministicLabId(input.unit_folder_id);
  const simJson = input.sim ? JSON.stringify(input.sim) : "";
  const created = nowIso();
  d.prepare(
    `INSERT INTO science_labs (
       id, library_id, subject_folder_id, unit_folder_id, chapter_folder_id,
       title, goal, tools_json, steps_json, observe, explanation,
       safety_note, needs_adult, predict_prompt, predict_reveal,
       checks_json, sim_json, source_pages, book_id, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(unit_folder_id) DO UPDATE SET
       library_id = excluded.library_id,
       subject_folder_id = excluded.subject_folder_id,
       chapter_folder_id = excluded.chapter_folder_id,
       title = excluded.title,
       goal = excluded.goal,
       tools_json = excluded.tools_json,
       steps_json = excluded.steps_json,
       observe = excluded.observe,
       explanation = excluded.explanation,
       safety_note = excluded.safety_note,
       needs_adult = excluded.needs_adult,
       predict_prompt = excluded.predict_prompt,
       predict_reveal = excluded.predict_reveal,
       checks_json = excluded.checks_json,
       sim_json = excluded.sim_json,
       source_pages = excluded.source_pages,
       book_id = excluded.book_id`
  ).run(
    id,
    input.library_id,
    input.subject_folder_id,
    input.unit_folder_id,
    input.chapter_folder_id || "",
    input.title.trim(),
    input.goal.trim(),
    JSON.stringify(input.tools || []),
    JSON.stringify(input.steps || []),
    input.observe.trim(),
    input.explanation.trim(),
    input.safety_note.trim(),
    input.needs_adult ? 1 : 0,
    input.predict_prompt.trim(),
    input.predict_reveal.trim(),
    JSON.stringify(input.checks || []),
    simJson,
    input.source_pages || "",
    input.book_id || "",
    created
  );
  const row = d.prepare("SELECT id FROM science_labs WHERE unit_folder_id = ?").get(input.unit_folder_id) as { id: string };
  return { id: row.id };
}

function collectDescendantIds(rootId: string): string[] {
  const all = db()
    .prepare("SELECT id, parent_id FROM folders")
    .all() as Array<{ id: string; parent_id: string | null }>;
  const byParent = new Map<string, string[]>();
  for (const r of all) {
    if (!r.parent_id) continue;
    const arr = byParent.get(r.parent_id) || [];
    arr.push(r.id);
    byParent.set(r.parent_id, arr);
  }
  const seen = new Set<string>([rootId]);
  const queue = [rootId];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const child of byParent.get(cur) || []) {
      if (!seen.has(child)) {
        seen.add(child);
        queue.push(child);
      }
    }
  }
  return Array.from(seen);
}

export function listLabsForFolder(folderId: string, childId?: string | null): ScienceLabSummary[] {
  const d = db();
  const ids = collectDescendantIds(folderId);
  if (ids.length === 0) return [];
  const ph = ids.map(() => "?").join(",");
  const rows = d
    .prepare(
      `SELECT l.*,
              u.name AS unit_name,
              u.sort_order AS unit_sort,
              u.created_at AS unit_created,
              ch.name AS chapter_name,
              ch.sort_order AS chapter_sort,
              ch.created_at AS chapter_created
       FROM science_labs l
       LEFT JOIN folders u ON u.id = l.unit_folder_id
       LEFT JOIN folders ch ON ch.id = l.chapter_folder_id
       WHERE l.unit_folder_id IN (${ph}) OR l.subject_folder_id = ? OR l.chapter_folder_id = ?
       ORDER BY COALESCE(ch.sort_order, 0) ASC, COALESCE(ch.created_at, '') ASC,
                COALESCE(u.sort_order, 0) ASC, COALESCE(u.created_at, '') ASC, l.created_at ASC`
    )
    .all(...ids, folderId, folderId) as unknown as Array<
    LabRow & { unit_name: string | null; chapter_name: string | null }
  >;

  if (rows.length === 0) return [];

  const progressMap = new Map<string, ProgressRow>();
  if (childId) {
    const labIds = rows.map((r) => r.id);
    const lph = labIds.map(() => "?").join(",");
    const progRows = d
      .prepare(`SELECT * FROM science_lab_progress WHERE child_id = ? AND lab_id IN (${lph})`)
      .all(childId, ...labIds) as unknown as ProgressRow[];
    for (const p of progRows) progressMap.set(p.lab_id, p);
  }

  return rows.map((r) => {
    const checks = parseChecks(r.checks_json);
    const sim = parseSim(r.sim_json);
    const prog = childId ? toProgressSummary(progressMap.get(r.id), checks.length) : null;
    return {
      id: r.id,
      library_id: r.library_id,
      subject_folder_id: r.subject_folder_id,
      unit_folder_id: r.unit_folder_id,
      chapter_folder_id: r.chapter_folder_id,
      unit_name: r.unit_name || r.title,
      chapter_name: r.chapter_name || "",
      title: r.title,
      goal: r.goal,
      needs_adult: Boolean(r.needs_adult),
      has_sim: Boolean(sim),
      checks_count: checks.length,
      source_pages: r.source_pages,
      progress: prog,
    };
  });
}

function shuffleCheckOptions(options: string[], labId: string, idx: number): string[] {
  return shuffle(options, seededRandom(`${labId}:${idx}`));
}

export function getLabById(
  labId: string,
  opts: { childId?: string | null; isStudent: boolean }
): ScienceLabClientView | null {
  const d = db();
  const row = d
    .prepare(
      `SELECT l.*,
              s.name AS subject_name,
              ch.name AS chapter_name,
              u.name AS unit_name
       FROM science_labs l
       LEFT JOIN folders s ON s.id = l.subject_folder_id
       LEFT JOIN folders ch ON ch.id = l.chapter_folder_id
       LEFT JOIN folders u ON u.id = l.unit_folder_id
       WHERE l.id = ?`
    )
    .get(labId) as unknown as
    | (LabRow & { subject_name: string | null; chapter_name: string | null; unit_name: string | null })
    | undefined;
  if (!row) return null;

  const tools = safeJson<string[]>(row.tools_json, []).filter((t) => typeof t === "string" && t.trim().length > 0);
  const steps = parseSteps(row.steps_json);
  const checks = parseChecks(row.checks_json);
  const sim = parseSim(row.sim_json);

  const progRow = opts.childId
    ? (d
        .prepare("SELECT * FROM science_lab_progress WHERE child_id = ? AND lab_id = ?")
        .get(opts.childId, labId) as unknown as ProgressRow | undefined)
    : undefined;
  const answers = progRow ? parseProgressAnswers(progRow.answers_json) : { predict: "", checks: {} };
  const progress = toProgressSummary(progRow, checks.length);
  const canSeeSpoilers = !opts.isStudent || progress.revealed;

  const clientChecks: ScienceLabClientCheck[] = checks.map((c, idx) => {
    const studentAnswer = answers.checks?.[String(idx)] || "";
    const answered = studentAnswer.trim().length > 0;
    const showAnswer = !opts.isStudent || (progress.revealed && (answered || progress.completed));
    const isCorrect = answered ? normalizeAnswer(studentAnswer) === normalizeAnswer(c.correct) : null;
    return {
      index: idx,
      prompt: c.prompt,
      options: shuffleCheckOptions(c.options, row.id, idx),
      student_answer: studentAnswer,
      is_correct: isCorrect,
      ...(showAnswer ? { correct: c.correct, explanation: c.explanation } : {}),
    };
  });

  return {
    id: row.id,
    library_id: row.library_id,
    subject_folder_id: row.subject_folder_id,
    unit_folder_id: row.unit_folder_id,
    chapter_folder_id: row.chapter_folder_id,
    subject_name: row.subject_name || "العلوم",
    chapter_name: row.chapter_name || "",
    unit_name: row.unit_name || row.title,
    title: row.title,
    goal: row.goal,
    tools,
    steps,
    safety_note: row.safety_note,
    needs_adult: Boolean(row.needs_adult),
    predict_prompt: row.predict_prompt,
    predict_reveal: canSeeSpoilers ? row.predict_reveal : null,
    observe: canSeeSpoilers ? row.observe : null,
    explanation: canSeeSpoilers ? row.explanation : null,
    checks: clientChecks,
    sim,
    source_pages: row.source_pages,
    readOnly: !opts.isStudent,
    progress,
  };
}

export function recordLabProgress(
  childId: string,
  labId: string,
  body: {
    predicted?: boolean;
    predictText?: string;
    reveal?: boolean;
    checks?: Array<{ index: number; answer: string }>;
  }
): { lab: ScienceLabClientView; progress: ScienceLabProgressSummary; xpAwarded: number } | { error: string; status: 400 } | null {
  const d = db();
  const labRow = d.prepare("SELECT * FROM science_labs WHERE id = ?").get(labId) as unknown as LabRow | undefined;
  if (!labRow) return null;

  const checks = parseChecks(labRow.checks_json);
  const existing = d
    .prepare("SELECT * FROM science_lab_progress WHERE child_id = ? AND lab_id = ?")
    .get(childId, labId) as unknown as ProgressRow | undefined;

  const answers = existing ? parseProgressAnswers(existing.answers_json) : { predict: "", checks: {} };
  const checkMap: Record<string, string> = { ...(answers.checks || {}) };

  let predictText = answers.predict || "";
  if (typeof body.predictText === "string") {
    predictText = body.predictText.replace(/\s+/g, " ").trim().slice(0, 300);
  }

  let predicted = Boolean(existing?.predicted) || Boolean(body.predicted) || predictText.length > 0;
  const revealed = Boolean(existing?.revealed) || Boolean(body.reveal);
  if (revealed) predicted = true;

  if (Array.isArray(body.checks) && body.checks.length > 0 && !revealed) {
    return { error: "اكشف نتيجة التجربة أولاً قبل الإجابة على أسئلة الفهم", status: 400 };
  }

  if (Array.isArray(body.checks)) {
    for (const item of body.checks) {
      if (!item || typeof item !== "object") continue;
      const idx = Math.round(Number(item.index));
      if (!Number.isInteger(idx) || idx < 0 || idx >= checks.length) continue;
      const ans = String(item.answer ?? "").trim().slice(0, 200);
      if (ans) {
        checkMap[String(idx)] = ans;
      }
    }
  }

  let checksCorrect = 0;
  let answeredCount = 0;
  checks.forEach((c, idx) => {
    const ans = checkMap[String(idx)] || "";
    if (ans.trim().length > 0) {
      answeredCount += 1;
      if (normalizeAnswer(ans) === normalizeAnswer(c.correct)) {
        checksCorrect += 1;
      }
    }
  });

  const checksTotal = checks.length;
  const completedNow = checksTotal > 0 ? answeredCount >= checksTotal : revealed;
  const wasCompleted = Boolean(existing?.completed);
  const completed = wasCompleted || completedNow;

  let xpAwarded = 0;
  let totalXp = Number(existing?.xp || 0);
  let completedAt = existing?.completed_at || null;
  const now = nowIso();

  if (!wasCompleted && completed) {
    const targetXp = checksTotal > 0 && checksCorrect === checksTotal ? 20 : 15;
    xpAwarded = awardActivityXp(childId, "science_lab", targetXp, labId, 60);
    totalXp = xpAwarded;
    completedAt = now;
  }

  const nextAnswersJson = JSON.stringify({ predict: predictText, checks: checkMap });
  d.prepare(
    `INSERT INTO science_lab_progress (
       child_id, lab_id, predicted, revealed, checks_correct, checks_total,
       completed, completed_at, xp, answers_json, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(child_id, lab_id) DO UPDATE SET
       predicted = excluded.predicted,
       revealed = excluded.revealed,
       checks_correct = excluded.checks_correct,
       checks_total = excluded.checks_total,
       completed = excluded.completed,
       completed_at = COALESCE(science_lab_progress.completed_at, excluded.completed_at),
       xp = CASE WHEN science_lab_progress.completed = 1 THEN science_lab_progress.xp ELSE excluded.xp END,
       answers_json = excluded.answers_json,
       updated_at = excluded.updated_at`
  ).run(
    childId,
    labId,
    predicted ? 1 : 0,
    revealed ? 1 : 0,
    checksCorrect,
    checksTotal,
    completed ? 1 : 0,
    completedAt,
    totalXp,
    nextAnswersJson,
    now
  );

  const lab = getLabById(labId, { childId, isStudent: true })!;
  return { lab, progress: lab.progress, xpAwarded };
}

export interface ScienceLabWeeklyStats {
  labsCompletedThisWeek: number;
  totalLabsCompleted: number;
  checksCorrect: number;
  checksTotal: number;
  xpThisWeek: number;
  titlesThisWeek: string[];
}

/** Read-only weekly Science Lab summary for parent reports (never creates/alters tables). */
export function getScienceLabWeeklyStats(
  childId: string,
  startIso: string,
  endIso: string
): ScienceLabWeeklyStats | null {
  try {
    const d = getDb();
    const tables = new Set(
      (
        d
          .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('science_labs','science_lab_progress')")
          .all() as Array<{ name: string }>
      ).map((r) => r.name)
    );
    if (!tables.has("science_labs") || !tables.has("science_lab_progress")) return null;

    const tot = d
      .prepare("SELECT COUNT(CASE WHEN completed = 1 THEN 1 END) AS done_total FROM science_lab_progress WHERE child_id = ?")
      .get(childId) as { done_total: number };

    const weekRows = d
      .prepare(
        `SELECT p.checks_correct, p.checks_total, p.xp, p.completed, l.title
         FROM science_lab_progress p
         JOIN science_labs l ON l.id = p.lab_id
         WHERE p.child_id = ? AND COALESCE(p.completed_at, p.updated_at) >= ? AND COALESCE(p.completed_at, p.updated_at) < ?`
      )
      .all(childId, startIso, endIso) as Array<{
      checks_correct: number;
      checks_total: number;
      xp: number;
      completed: number;
      title: string;
    }>;

    const totalLabsCompleted = Number(tot.done_total || 0);
    const labsCompletedThisWeek = weekRows.filter((r) => Number(r.completed) === 1).length;
    if (totalLabsCompleted === 0 && labsCompletedThisWeek === 0 && weekRows.length === 0) {
      return null;
    }

    let checksCorrect = 0;
    let checksTotal = 0;
    let xpThisWeek = 0;
    const titlesThisWeek: string[] = [];
    for (const r of weekRows) {
      checksCorrect += Number(r.checks_correct || 0);
      checksTotal += Number(r.checks_total || 0);
      xpThisWeek += Number(r.xp || 0);
      if (Number(r.completed) === 1 && r.title) titlesThisWeek.push(r.title);
    }

    return {
      labsCompletedThisWeek,
      totalLabsCompleted,
      checksCorrect,
      checksTotal,
      xpThisWeek,
      titlesThisWeek: titlesThisWeek.slice(0, 6),
    };
  } catch {
    return null;
  }
}
