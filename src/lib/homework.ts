import crypto from "node:crypto";
import { ensureCompetitionActivitySchema } from "./competition-activity";
import { getDb } from "./db";
import { awardHomeworkXp } from "./gamification";
import type { HomeworkAnnotations } from "./annotations";

export type HomeworkMode = "guided" | "solo";
export type HomeworkStatus = "new" | "ready" | "done";
export type HomeworkSubject = "arabic" | "english" | "math" | "science" | "social" | "religion" | "other";
export type QuestionKind = "mcq" | "fill" | "short" | "math" | "essay" | "other";
export type Verdict = "correct" | "partial" | "wrong";

export interface HomeworkImage {
  file: string;
  mime: string;
  bytes: number;
  kind: "page" | "answer";
}

/** Full question as stored server-side. Solution and hints never reach the kid until earned. */
export interface HomeworkQuestion {
  text: string;
  kind: QuestionKind;
  choices: string[];
  solution_steps: string[];
  final_answer: string;
  hints: string[];
}

export interface ChatTurn {
  role: "rafeeq" | "kid";
  text: string;
}

export interface HomeworkChatState {
  threads: Record<string, ChatTurn[]>;
  solved: number[];
  revealed: number[];
  hints: Record<string, number>;
}

export interface HomeworkResultItem {
  index: number;
  verdict: Verdict;
  feedback: string;
}

export interface HomeworkResult {
  items: HomeworkResultItem[];
  summary: string;
  correct: number;
}

export interface HomeworkSession {
  id: string;
  child_id: string;
  parent_id: string;
  title: string;
  subject: HomeworkSubject;
  mode: HomeworkMode | null;
  status: HomeworkStatus;
  images: HomeworkImage[];
  image_bytes: number;
  questions: HomeworkQuestion[];
  chat: HomeworkChatState;
  answers: Record<string, string>;
  result: HomeworkResult | null;
  annotations: HomeworkAnnotations;
  hints_used: number;
  solutions_shown: number;
  score: number | null;
  total: number | null;
  created_at: string;
  updated_at: string;
}

interface Row {
  annotations_json?: string;
  id: string;
  child_id: string;
  parent_id: string;
  title: string;
  subject: string;
  mode: string | null;
  status: string;
  images_json: string;
  image_bytes: number;
  questions_json: string;
  chat_json: string;
  answers_json: string;
  result_json: string;
  hints_used: number;
  solutions_shown: number;
  score: number | null;
  total: number | null;
  created_at: string;
  updated_at: string;
}

function parseJson<T>(raw: string, fallback: T): T {
  if (!raw) return fallback;
  try {
    return (JSON.parse(raw) as T) ?? fallback;
  } catch {
    return fallback;
  }
}

function emptyChat(): HomeworkChatState {
  return { threads: {}, solved: [], revealed: [], hints: {} };
}

function fromRow(r: Row): HomeworkSession {
  return {
    id: r.id,
    child_id: r.child_id,
    parent_id: r.parent_id,
    title: r.title,
    subject: (r.subject || "other") as HomeworkSubject,
    mode: (r.mode as HomeworkMode | null) || null,
    status: (r.status || "new") as HomeworkStatus,
    images: parseJson<HomeworkImage[]>(r.images_json, []),
    image_bytes: Number(r.image_bytes || 0),
    questions: parseJson<HomeworkQuestion[]>(r.questions_json, []),
    chat: { ...emptyChat(), ...parseJson<Partial<HomeworkChatState>>(r.chat_json, {}) },
    answers: parseJson<Record<string, string>>(r.answers_json, {}),
    result: parseJson<HomeworkResult | null>(r.result_json, null),
    annotations: { v: 1, pages: {}, ...parseJson<Partial<HomeworkAnnotations>>(r.annotations_json || "", {}) } as HomeworkAnnotations,
    hints_used: Number(r.hints_used || 0),
    solutions_shown: Number(r.solutions_shown || 0),
    score: r.score === null || r.score === undefined ? null : Number(r.score),
    total: r.total === null || r.total === undefined ? null : Number(r.total),
    created_at: r.created_at,
    updated_at: r.updated_at,
  };
}

export function newHomeworkId(): string {
  return `hw_${crypto.randomBytes(9).toString("hex")}`;
}

export function createHomeworkSession(params: {
  id: string;
  childId: string;
  parentId: string;
  images: HomeworkImage[];
}): HomeworkSession {
  const db = getDb();
  const now = new Date().toISOString();
  const bytes = params.images.reduce((s, i) => s + i.bytes, 0);
  db.prepare(
    `INSERT INTO homework_sessions (id, child_id, parent_id, images_json, image_bytes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(params.id, params.childId, params.parentId, JSON.stringify(params.images), bytes, now, now);
  return getHomeworkSession(params.id)!;
}

export function getHomeworkSession(id: string): HomeworkSession | null {
  const db = getDb();
  const row = db.prepare("SELECT * FROM homework_sessions WHERE id = ?").get(id) as unknown as Row | undefined;
  return row ? fromRow(row) : null;
}

export function listHomeworkSessions(childId: string, limit = 50): HomeworkSession[] {
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM homework_sessions WHERE child_id = ? ORDER BY created_at DESC LIMIT ?")
    .all(childId, limit) as unknown as Row[];
  return rows.map(fromRow);
}

export function saveHomeworkSession(s: HomeworkSession) {
  const db = getDb();
  db.prepare(
    `UPDATE homework_sessions SET title = ?, subject = ?, mode = ?, status = ?, images_json = ?, image_bytes = ?,
       questions_json = ?, chat_json = ?, answers_json = ?, result_json = ?, hints_used = ?, solutions_shown = ?,
       score = ?, total = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    s.title.slice(0, 120),
    s.subject,
    s.mode,
    s.status,
    JSON.stringify(s.images),
    s.images.reduce((sum, i) => sum + i.bytes, 0),
    JSON.stringify(s.questions),
    JSON.stringify(s.chat),
    JSON.stringify(s.answers),
    s.result ? JSON.stringify(s.result) : "",
    s.hints_used,
    s.solutions_shown,
    s.score,
    s.total,
    new Date().toISOString(),
    s.id
  );
}

/** Annotations are saved on their own (autosave), never through saveHomeworkSession. */
export function saveHomeworkAnnotations(id: string, ann: HomeworkAnnotations) {
  getDb()
    .prepare("UPDATE homework_sessions SET annotations_json = ?, updated_at = ? WHERE id = ?")
    .run(JSON.stringify(ann), new Date().toISOString(), id);
}

export function deleteHomeworkSession(id: string): string[] {
  const s = getHomeworkSession(id);
  if (!s) return [];
  getDb().prepare("DELETE FROM homework_sessions WHERE id = ?").run(id);
  return s.images.map((i) => i.file).filter(Boolean);
}

/** What the kid (or parent) sees: solutions/hints only once earned, plus progress counters. */
export function toPublicSession(s: HomeworkSession, opts: { full?: boolean } = {}) {
  const done = s.status === "done";
  return {
    id: s.id,
    title: s.title,
    subject: s.subject,
    mode: s.mode,
    status: s.status,
    images: s.images.map((img, i) => ({ index: i, kind: img.kind })),
    questions: s.questions.map((q, i) => {
      const key = String(i);
      const revealed = opts.full || done || s.chat.revealed.includes(i);
      const hintCount = Math.min(s.chat.hints[key] || 0, q.hints.length);
      return {
        index: i,
        text: q.text,
        kind: q.kind,
        choices: q.choices,
        hints_total: q.hints.length,
        hints_shown: q.hints.slice(0, opts.full ? q.hints.length : hintCount),
        solution: revealed ? { steps: q.solution_steps, final_answer: q.final_answer } : null,
        revealed: s.chat.revealed.includes(i),
        solved: s.chat.solved.includes(i),
        thread: s.chat.threads[key] || [],
      };
    }),
    answers: s.answers,
    annotations: s.annotations,
    result: s.result,
    hints_used: s.hints_used,
    solutions_shown: s.solutions_shown,
    score: s.score,
    total: s.total,
    created_at: s.created_at,
    updated_at: s.updated_at,
  };
}

export type PublicHomeworkSession = ReturnType<typeof toPublicSession>;

export function toListItem(s: HomeworkSession) {
  return {
    id: s.id,
    title: s.title,
    subject: s.subject,
    mode: s.mode,
    status: s.status,
    questions_count: s.questions.length,
    solved_count: s.chat.solved.length,
    hints_used: s.hints_used,
    solutions_shown: s.solutions_shown,
    score: s.score,
    total: s.total,
    correct: s.result?.correct ?? null,
    annotated: Object.values(s.annotations.pages).some((l) => l.length > 0),
    created_at: s.created_at,
  };
}

export type HomeworkListItem = ReturnType<typeof toListItem>;

export function scoreFromItems(items: HomeworkResultItem[], total: number): { score: number; correct: number } {
  if (total <= 0) return { score: 0, correct: 0 };
  let points = 0;
  let correct = 0;
  for (const it of items) {
    if (it.verdict === "correct") {
      points += 1;
      correct += 1;
    } else if (it.verdict === "partial") {
      points += 0.5;
    }
  }
  return { score: Math.round((points / total) * 100), correct };
}

/**
 * Mark a homework finished: stamp finished_at once (competition day),
 * save, and grant XP by result (once per homework). Returns XP granted.
 */
export function finishHomeworkSession(s: HomeworkSession): number {
  ensureCompetitionActivitySchema(); // adds finished_at column if needed
  saveHomeworkSession(s);
  getDb()
    .prepare(
      "UPDATE homework_sessions SET finished_at = COALESCE(finished_at, ?) WHERE id = ?"
    )
    .run(new Date().toISOString(), s.id);
  return awardHomeworkXp(s.child_id, s.id, s.score ?? 0, s.total ?? 0);
}
