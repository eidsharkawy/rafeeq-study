import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { getDb, getLessonSummary } from "./db";
import { GRADE_OPTIONS } from "./grades";
import {
  REPORT_HOURLY_LIMIT,
  REPORT_ITEM_LABELS,
  REPORT_REASON_LABELS,
  resolveReportTarget,
  type ContentReport,
  type ReportItemType,
  type ReportReason,
  type ReportStatus,
} from "./content-reports-core";

interface ReportRow {
  id: string;
  item_type: string;
  item_id: string;
  library: string;
  folder_id: string;
  child_id: string;
  reason: string;
  text: string;
  audio_path: string;
  status: string;
  github_issue_number: number | null;
  github_error: string;
  item_snapshot: string;
  created_at: string;
  updated_at: string;
}

export function getReportAudioDir(): string {
  const dbPath = process.env.DATABASE_PATH || path.join(process.cwd(), "data", "rafeeq.db");
  const dir = path.join(path.dirname(dbPath), "report-audio");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

// ---------------------------------------------------------------- GitHub config

export interface GithubConfig {
  token: string;
  repo: string;
}

/** Null when GITHUB_REPORTS_TOKEN or GITHUB_REPORTS_REPO is missing/invalid (reports then stay in the DB only). */
export function getGithubConfig(): GithubConfig | null {
  const token = (process.env.GITHUB_REPORTS_TOKEN || "").trim();
  const repo = (process.env.GITHUB_REPORTS_REPO || "").trim();
  if (!token || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) return null;
  return { token, repo };
}

/** Test-only override (a local mock); production leaves it unset. */
function githubApi(): string {
  return (process.env.GITHUB_REPORTS_API_URL || "https://api.github.com").replace(/\/+$/, "");
}

function issueUrl(repo: string, n: number): string {
  return `https://github.com/${repo}/issues/${n}`;
}

function toReport(row: ReportRow): ContentReport {
  const cfg = getGithubConfig();
  return {
    id: row.id,
    item_type: row.item_type as ReportItemType,
    item_id: row.item_id,
    library: row.library,
    folder_id: row.folder_id,
    child_id: row.child_id,
    reason: row.reason as ReportReason,
    text: row.text,
    has_audio: Boolean(row.audio_path),
    status: row.status as ReportStatus,
    github_issue_number: row.github_issue_number,
    github_issue_url: row.github_issue_number && cfg ? issueUrl(cfg.repo, row.github_issue_number) : null,
    github_error: row.github_error,
    item_snapshot: row.item_snapshot,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

// ---------------------------------------------------------------- item lookup

export interface ReportedItem {
  /** Effective type/id after resolving synthetic game ids to the real row. */
  type: ReportItemType;
  id: string;
  folderId: string;
  ownerId: string;
  /** Plain text of the item as the student saw it (question + options + answer, card front/back, ...). */
  text: string;
}

const SUMMARY_MAX_CHARS = 3500;

function lookupByType(type: ReportItemType, id: string): Omit<ReportedItem, "type" | "id"> | null {
  const db = getDb();
  if (type === "question") {
    const q = db
      .prepare(
        `SELECT q.*, f.child_id AS owner FROM questions q JOIN folders f ON f.id = q.folder_id WHERE q.id = ?`
      )
      .get(id) as
      | {
          folder_id: string;
          owner: string;
          question_type: string;
          prompt: string;
          options_json: string;
          correct_answer: string;
          explanation_ar: string;
          source_page: number | null;
        }
      | undefined;
    if (!q) return null;
    let options: string[] = [];
    try {
      options = JSON.parse(q.options_json) as string[];
    } catch {
      options = [];
    }
    const lines = [`السؤال: ${q.prompt}`];
    if (options.length) lines.push(`الاختيارات: ${options.join(" | ")}`);
    lines.push(`الإجابة المسجلة: ${q.correct_answer}`);
    if (q.explanation_ar) lines.push(`الشرح: ${q.explanation_ar}`);
    if (q.source_page != null) lines.push(`صفحة المصدر: ${q.source_page}`);
    return { folderId: q.folder_id, ownerId: q.owner, text: lines.join("\n") };
  }
  if (type === "card") {
    const c = db
      .prepare(`SELECT c.*, f.child_id AS owner FROM study_cards c JOIN folders f ON f.id = c.folder_id WHERE c.id = ?`)
      .get(id) as
      | { folder_id: string; owner: string; front: string; back: string; hint: string; source_page: number | null }
      | undefined;
    if (!c) return null;
    const lines = [`وجه البطاقة: ${c.front}`, `الإجابة (ظهر البطاقة): ${c.back}`];
    if (c.hint) lines.push(`التلميح: ${c.hint}`);
    if (c.source_page != null) lines.push(`صفحة المصدر: ${c.source_page}`);
    return { folderId: c.folder_id, ownerId: c.owner, text: lines.join("\n") };
  }
  if (type === "word") {
    const w = db
      .prepare(`SELECT w.*, f.child_id AS owner FROM vocab_words w JOIN folders f ON f.id = w.folder_id WHERE w.id = ?`)
      .get(id) as
      | {
          folder_id: string;
          owner: string;
          word: string;
          meaning_ar: string;
          phonetic_ar: string;
          syllables: string;
          part_of_speech: string;
          example_en: string;
          example_ar: string;
          source_page: number | null;
        }
      | undefined;
    if (!w) return null;
    const lines = [`الكلمة: ${w.word}`, `المعنى: ${w.meaning_ar}`];
    if (w.part_of_speech) lines.push(`نوع الكلمة: ${w.part_of_speech}`);
    if (w.syllables) lines.push(`المقاطع: ${w.syllables}`);
    if (w.phonetic_ar) lines.push(`النطق: ${w.phonetic_ar}`);
    if (w.example_en) lines.push(`مثال: ${w.example_en}`);
    if (w.example_ar) lines.push(`ترجمة المثال: ${w.example_ar}`);
    if (w.source_page != null) lines.push(`صفحة المصدر: ${w.source_page}`);
    return { folderId: w.folder_id, ownerId: w.owner, text: lines.join("\n") };
  }
  // summary: the item id is the lesson (unit) folder id
  const f = db.prepare("SELECT id, child_id FROM folders WHERE id = ?").get(id) as
    | { id: string; child_id: string }
    | undefined;
  if (!f) return null;
  const s = getLessonSummary(id);
  let body = s ? JSON.stringify(s.content, null, 1) : "(لا يوجد ملخص محفوظ)";
  if (body.length > SUMMARY_MAX_CHARS) body = `${body.slice(0, SUMMARY_MAX_CHARS)}\n... (مقطوع، المحتوى الكامل في قاعدة البيانات: lesson_summaries.folder_id = ${id})`;
  return { folderId: f.id, ownerId: f.child_id, text: body };
}

/**
 * Resolve a reported item, tolerating synthetic game ids (`card:…`, `q:…`,
 * `synth-w-…`, `synth-c-…`) and a mislabelled type: if the declared type
 * misses, the same id is tried against the other item tables before 404.
 */
export function lookupReportedItem(type: ReportItemType, id: string): ReportedItem | null {
  const target = resolveReportTarget(type, id);
  const order: ReportItemType[] = [
    target.itemType,
    ...(["question", "card", "word", "summary"] as ReportItemType[]).filter((t) => t !== target.itemType),
  ];
  for (const t of order) {
    const found = lookupByType(t, target.itemId);
    if (found) return { type: t, id: target.itemId, ...found };
  }
  return null;
}

interface FolderPath {
  names: string[];
  subjectType: string;
}

function folderPath(folderId: string): FolderPath {
  const db = getDb();
  const names: string[] = [];
  let subjectType = "";
  let cur: string | null = folderId;
  for (let i = 0; i < 8 && cur; i++) {
    const row = db.prepare("SELECT parent_id, name, kind, subject_type FROM folders WHERE id = ?").get(cur) as
      | { parent_id: string | null; name: string; kind: string; subject_type: string }
      | undefined;
    if (!row) break;
    names.unshift(row.name);
    if (row.kind === "subject" || !subjectType) subjectType = row.subject_type;
    cur = row.parent_id;
  }
  return { names, subjectType };
}

export function libraryLabel(library: string): string {
  const m = /^lib:([a-z0-9]+)(?::(.*))?$/.exec(library);
  if (!m) return library || "غير محدد";
  const opt = GRADE_OPTIONS.find((o) => o.key === m[1]);
  const base = opt ? opt.value : m[1];
  return m[2] ? `${base} (${m[2]})` : base;
}

// ---------------------------------------------------------------- create / list

export class ReportRateLimitError extends Error {}

export function countRecentReports(childId: string, sinceMs: number): number {
  const since = new Date(Date.now() - sinceMs).toISOString();
  const row = getDb()
    .prepare("SELECT COUNT(*) AS n FROM reports WHERE child_id = ? AND created_at >= ?")
    .get(childId, since) as { n: number };
  return row.n;
}

export function findOpenDuplicate(childId: string, type: ReportItemType, itemId: string): ContentReport | null {
  const row = getDb()
    .prepare(
      `SELECT * FROM reports WHERE child_id = ? AND item_type = ? AND item_id = ?
         AND status IN ('new','open') AND created_at >= ? ORDER BY created_at DESC LIMIT 1`
    )
    .get(childId, type, itemId, new Date(Date.now() - 24 * 3600 * 1000).toISOString()) as ReportRow | undefined;
  return row ? toReport(row) : null;
}

export function createReport(input: {
  type: ReportItemType;
  itemId: string;
  item: ReportedItem;
  childId: string;
  reason: ReportReason;
  text: string;
  audio: { buffer: Buffer; ext: string } | null;
}): ContentReport {
  if (countRecentReports(input.childId, 3600 * 1000) >= REPORT_HOURLY_LIMIT) {
    throw new ReportRateLimitError("too many reports");
  }
  const id = `rep-${crypto.randomBytes(6).toString("hex")}`;
  let audioPath = "";
  if (input.audio) {
    audioPath = `${id}.${input.audio.ext.replace(/[^a-z0-9]/g, "") || "webm"}`;
    fs.writeFileSync(path.join(getReportAudioDir(), audioPath), input.audio.buffer, { flag: "wx" });
  }
  const now = new Date().toISOString();
  getDb()
    .prepare(
      `INSERT INTO reports (id, item_type, item_id, library, folder_id, child_id, reason, text, audio_path, status,
                            github_issue_number, github_error, item_snapshot, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', NULL, '', ?, ?, ?)`
    )
    .run(
      id,
      input.type,
      input.itemId,
      input.item.ownerId,
      input.item.folderId,
      input.childId,
      input.reason,
      input.text,
      audioPath,
      input.item.text,
      now,
      now
    );
  return getReport(id)!;
}

export function getReport(id: string): ContentReport | null {
  const row = getDb().prepare("SELECT * FROM reports WHERE id = ?").get(id) as ReportRow | undefined;
  return row ? toReport(row) : null;
}

export function getReportAudioFile(id: string): { file: string; ext: string } | null {
  const row = getDb().prepare("SELECT audio_path FROM reports WHERE id = ?").get(id) as
    | { audio_path: string }
    | undefined;
  if (!row || !row.audio_path) return null;
  const safe = path.basename(row.audio_path);
  const full = path.join(getReportAudioDir(), safe);
  if (!fs.existsSync(full)) return null;
  return { file: full, ext: path.extname(safe).slice(1).toLowerCase() };
}

export function listReports(opts: { status?: string; limit?: number } = {}): ContentReport[] {
  const limit = Math.min(Math.max(opts.limit || 200, 1), 500);
  const rows = opts.status && opts.status !== "all"
    ? (getDb()
        .prepare("SELECT * FROM reports WHERE status = ? ORDER BY created_at DESC LIMIT ?")
        .all(opts.status, limit) as unknown as ReportRow[])
    : (getDb().prepare("SELECT * FROM reports ORDER BY created_at DESC LIMIT ?").all(limit) as unknown as ReportRow[]);
  return rows.map(toReport);
}

export function countReportsByStatus(): Record<string, number> {
  const rows = getDb().prepare("SELECT status, COUNT(*) AS n FROM reports GROUP BY status").all() as Array<{
    status: string;
    n: number;
  }>;
  const out: Record<string, number> = {};
  for (const r of rows) out[r.status] = r.n;
  return out;
}

export function setReportStatus(id: string, status: ReportStatus): boolean {
  const res = getDb()
    .prepare("UPDATE reports SET status = ?, updated_at = ? WHERE id = ?")
    .run(status, new Date().toISOString(), id);
  return Number(res.changes) > 0;
}

// ---------------------------------------------------------------- GitHub issue

function fence(text: string): string {
  // Longest backtick run inside the text decides the fence length so item text can never break out.
  const longest = (text.match(/`+/g) || []).reduce((m, s) => Math.max(m, s.length), 0);
  const f = "`".repeat(Math.max(3, longest + 1));
  return `${f}text\n${text}\n${f}`;
}

function shortTitleSnippet(snapshot: string): string {
  const first = snapshot.split("\n")[0].replace(/^[^:]+:\s*/, "").replace(/\s+/g, " ").trim();
  return first.length > 50 ? `${first.slice(0, 50)}…` : first;
}

export function buildIssue(report: ContentReport, baseUrl: string): { title: string; body: string } {
  const kind = REPORT_ITEM_LABELS[report.item_type];
  const reason = REPORT_REASON_LABELS[report.reason];
  const fp = folderPath(report.folder_id);
  const snippet =
    report.item_type === "summary" ? fp.names[fp.names.length - 1] || "" : shortTitleSnippet(report.item_snapshot);
  const title = `بلاغ: ${reason} في ${kind}${snippet ? ` - ${snippet}` : ""}`.slice(0, 120);
  const base = baseUrl.replace(/\/+$/, "");
  const lines = [
    `**نوع العنصر:** ${kind} (\`${report.item_type}\`)`,
    `**معرّف العنصر:** \`${report.item_id}\``,
    `**المكتبة / الصف:** ${libraryLabel(report.library)} (\`${report.library}\`)`,
    `**المادة والوحدة:** ${fp.names.join(" ‹ ") || "-"}`,
    `**نوع المادة:** \`${fp.subjectType || "-"}\``,
    `**معرّف المجلد:** \`${report.folder_id}\``,
    `**معرّف الطالب:** \`${report.child_id}\``,
    `**سبب البلاغ:** ${reason}`,
    "",
    "### ملاحظة الطالب",
    report.text ? fence(report.text) : "_(لم يكتب ملاحظة)_",
    "",
    "### المحتوى الحالي في التطبيق",
    fence(report.item_snapshot || "-"),
    "",
    "### التسجيل الصوتي",
    report.has_audio
      ? `${base}/api/content-reports/${report.id}/audio (يحتاج تسجيل دخول المالك)`
      : "_(لا يوجد تسجيل)_",
    "",
    "---",
    `رقم البلاغ في التطبيق: \`${report.id}\` · لوحة البلاغات: ${base}/parent?tab=reports`,
  ];
  return { title, body: lines.join("\n") };
}

const GH_HEADERS = (token: string) => ({
  Accept: "application/vnd.github+json",
  Authorization: `Bearer ${token}`,
  "X-GitHub-Api-Version": "2022-11-28",
  "User-Agent": "rafeeq-study-reports",
  "Content-Type": "application/json",
});

/** Creates the issue for a report that has none yet. Never throws; records the error on the row. */
export async function pushReportToGithub(reportId: string, baseUrl: string): Promise<ContentReport | null> {
  const report = getReport(reportId);
  if (!report) return null;
  if (report.github_issue_number) return report;
  const cfg = getGithubConfig();
  if (!cfg) return report;
  const { title, body } = buildIssue(report, baseUrl);
  const db = getDb();
  try {
    const res = await fetch(`${githubApi()}/repos/${cfg.repo}/issues`, {
      method: "POST",
      headers: GH_HEADERS(cfg.token),
      body: JSON.stringify({ title, body, labels: ["content-report"], assignees: ["eidsharkawy"] }),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      const msg = `GitHub ${res.status}`;
      db.prepare("UPDATE reports SET github_error = ?, updated_at = ? WHERE id = ?").run(
        msg,
        new Date().toISOString(),
        reportId
      );
      return getReport(reportId);
    }
    const json = (await res.json()) as { number?: number };
    if (typeof json.number === "number") {
      db.prepare(
        "UPDATE reports SET github_issue_number = ?, status = 'open', github_error = '', updated_at = ? WHERE id = ? AND status = 'new'"
      ).run(json.number, new Date().toISOString(), reportId);
    }
  } catch (e) {
    const msg = e instanceof Error ? e.name : "error";
    db.prepare("UPDATE reports SET github_error = ?, updated_at = ? WHERE id = ?").run(
      `network: ${msg}`,
      new Date().toISOString(),
      reportId
    );
  }
  return getReport(reportId);
}

/** Pushes every report without an issue (e.g. after the token was added later). Returns how many got one. */
export async function pushPendingReports(baseUrl: string): Promise<number> {
  if (!getGithubConfig()) return 0;
  const rows = getDb()
    .prepare("SELECT id FROM reports WHERE github_issue_number IS NULL AND status = 'new' ORDER BY created_at LIMIT 30")
    .all() as Array<{ id: string }>;
  let n = 0;
  for (const r of rows) {
    const out = await pushReportToGithub(r.id, baseUrl);
    if (out?.github_issue_number) n += 1;
  }
  return n;
}

declare global {
  var __rafeeqReportSyncAt: number | undefined;
}

/** Closed issue => report is fixed (or dismissed when closed as "not planned"). Throttled to once a minute. */
export async function syncReportStatuses(force = false): Promise<void> {
  const cfg = getGithubConfig();
  if (!cfg) return;
  const now = Date.now();
  if (!force && globalThis.__rafeeqReportSyncAt && now - globalThis.__rafeeqReportSyncAt < 60_000) return;
  globalThis.__rafeeqReportSyncAt = now;
  const rows = getDb()
    .prepare("SELECT id, github_issue_number AS n FROM reports WHERE status = 'open' AND github_issue_number IS NOT NULL LIMIT 50")
    .all() as Array<{ id: string; n: number }>;
  for (const r of rows) {
    try {
      const res = await fetch(`${githubApi()}/repos/${cfg.repo}/issues/${r.n}`, {
        headers: GH_HEADERS(cfg.token),
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) continue;
      const j = (await res.json()) as { state?: string; state_reason?: string | null };
      if (j.state === "closed") {
        setReportStatus(r.id, j.state_reason === "not_planned" ? "dismissed" : "fixed");
      }
    } catch {
      // try again on the next sync
    }
  }
}
