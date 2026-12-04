/**
 * Automatic content validation.
 *
 * Before generating: book plans (units, lessons, review/exam pages) are detected once per book and
 * stored; every PDF source range is checked against them and auto-trimmed.
 * After generating: new questions/cards/words are queued, then checked in batches:
 *   1) free checks (broken MCQ, empty answer, duplicates in the same unit),
 *   2) one cheap-model call per batch that checks topic vs the subject's units/lessons and answers.
 * Items that clearly belong to another unit are moved; wrong or uncertain ones are quarantined
 * (hidden from the student, restorable by the parent). Everything is logged for the parent report.
 */
import crypto from "node:crypto";
import { Type } from "@google/genai";
import { getDb } from "./db";
import { generateContentWithRetry } from "./gemini";
import { enqueueFactCheck, factCheckDisabled, nextFactCheckDelay, pendingFactChecks, runFactCheck } from "./fact-check";

export type VerifyItemType = "questions" | "study_cards" | "vocab_words";
const ITEM_TYPES: VerifyItemType[] = ["questions", "study_cards", "vocab_words"];
const TEXT_COL: Record<VerifyItemType, string> = {
  questions: "prompt",
  study_cards: "front",
  vocab_words: "word",
};

let schemaReady = false;

/** New tables only (IF NOT EXISTS), created lazily. Nothing existing is altered. */
export function ensureVerifySchema() {
  if (schemaReady) return;
  getDb().exec(`
    CREATE TABLE IF NOT EXISTS content_quarantine (
      id TEXT PRIMARY KEY, child_id TEXT NOT NULL DEFAULT '', item_type TEXT NOT NULL, item_id TEXT NOT NULL,
      folder_id TEXT NOT NULL DEFAULT '', row_json TEXT NOT NULL, reason TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '',
      origin TEXT NOT NULL DEFAULT 'auto', created_at TEXT NOT NULL, restored_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_cq_child ON content_quarantine(child_id, created_at);
    CREATE TABLE IF NOT EXISTS verify_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT, child_id TEXT NOT NULL DEFAULT '', item_type TEXT NOT NULL DEFAULT '',
      item_id TEXT NOT NULL DEFAULT '', action TEXT NOT NULL, from_folder TEXT NOT NULL DEFAULT '', to_folder TEXT NOT NULL DEFAULT '',
      reason TEXT NOT NULL DEFAULT '', snippet TEXT NOT NULL DEFAULT '', origin TEXT NOT NULL DEFAULT 'auto', created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_vl_child ON verify_log(child_id, created_at);
    CREATE TABLE IF NOT EXISTS book_plans (
      id TEXT PRIMARY KEY, parent_id TEXT NOT NULL, book_key TEXT NOT NULL, book_name TEXT NOT NULL,
      subject_type TEXT NOT NULL DEFAULT 'other', total_pages INTEGER NOT NULL DEFAULT 0,
      plan_json TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
      UNIQUE(parent_id, book_key)
    );
    CREATE TABLE IF NOT EXISTS verify_queue (
      item_type TEXT NOT NULL, item_id TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
      enqueued_at TEXT NOT NULL, PRIMARY KEY (item_type, item_id)
    );
  `);
  schemaReady = true;
}

// ---------------------------------------------------------------- helpers

export function normalizeText(s: string | null | undefined): string {
  return String(s || "")
    .replace(/\[ص\s*\d+\]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/[\u064B-\u0652\u0640]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

function nowIso() {
  return new Date().toISOString();
}

interface FolderRow {
  id: string;
  parent_id: string | null;
  child_id: string;
  name: string;
  kind: string;
  subject_type: string;
  grade_level: string;
}

function folderById(id: string | null | undefined): FolderRow | undefined {
  if (!id) return undefined;
  return getDb().prepare("SELECT * FROM folders WHERE id = ?").get(id) as unknown as FolderRow | undefined;
}

function childFolders(id: string): FolderRow[] {
  return getDb()
    .prepare("SELECT * FROM folders WHERE parent_id = ? ORDER BY sort_order, name")
    .all(id) as unknown as FolderRow[];
}

/** Closest ancestor (or self) of kind 'subject'. */
export function subjectOf(folderId: string): FolderRow | undefined {
  let f = folderById(folderId);
  for (let i = 0; f && i < 12; i++) {
    if (f.kind === "subject") return f;
    f = folderById(f.parent_id);
  }
  return undefined;
}

/** The unit (direct child of the subject) that contains the folder. */
function unitOf(folderId: string, subjectId: string): FolderRow | undefined {
  let f = folderById(folderId);
  for (let i = 0; f && i < 12; i++) {
    if (f.parent_id === subjectId) return f;
    f = folderById(f.parent_id);
  }
  return undefined;
}

function treeIds(folderId: string): string[] {
  const out = [folderId];
  for (const c of childFolders(folderId)) out.push(...treeIds(c.id));
  return out;
}

const RANGE_RE = /^(.*?)\s*\(ص\s*(\d+)\s*-\s*(\d+)\)/;
export function parseSourceRange(name: string): { book: string; start: number; end: number } | null {
  const m = RANGE_RE.exec(name || "");
  if (!m) return null;
  return { book: m[1].trim(), start: Number(m[2]), end: Number(m[3]) };
}

function log(
  childId: string,
  itemType: string,
  itemId: string,
  action: "moved" | "quarantined" | "duplicate" | "range_fixed" | "restored",
  from: string,
  to: string,
  reason: string,
  snippet: string,
  origin = "auto"
) {
  getDb()
    .prepare(
      `INSERT INTO verify_log (child_id,item_type,item_id,action,from_folder,to_folder,reason,snippet,origin,created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?)`
    )
    .run(childId, itemType, itemId, action, from || "", to || "", reason, (snippet || "").slice(0, 160), origin, nowIso());
}

// ---------------------------------------------------------------- book plans

export interface PlanRange {
  start_page: number;
  end_page: number;
}
export interface StoredPlanUnit extends PlanRange {
  title: string;
  lessons: Array<PlanRange & { title: string }>;
}
export interface StoredPlan {
  book_title: string;
  detected_grade?: string;
  subject_type: string;
  total_pages: number;
  page_offset: number;
  units: StoredPlanUnit[];
  review_ranges: Array<PlanRange & { kind: string }>;
  issues: string[];
}

export function bookKey(bookName: string, totalPages: number): string {
  const base = String(bookName || "")
    .replace(/\.pdf$/i, "")
    .replace(/[_\-–—\s]+/g, " ")
    .trim()
    .toLowerCase();
  return `${base}|${Math.round(totalPages) || 0}`;
}

function inRange(p: number, r: PlanRange) {
  return p >= r.start_page && p <= r.end_page;
}

/**
 * Clean up a detected TOC: sort units, make ranges non-overlapping, and cut review/exam pages
 * off the units they were swallowed into. Returns the issues it fixed.
 */
export function normalizePlan(raw: {
  book_title?: string;
  detected_subject?: string;
  detected_grade?: string;
  page_offset?: number;
  units: Array<{ title: string; start_page: number; end_page: number; lessons?: Array<{ title: string; start_page: number; end_page: number }> }>;
  review_ranges?: Array<{ start_page: number; end_page: number; kind?: string }>;
}, totalPages: number): StoredPlan {
  const issues: string[] = [];
  const clamp = (n: number) => Math.max(1, Math.min(totalPages || 9999, Math.round(Number(n) || 1)));
  const review = (raw.review_ranges || [])
    .map((r) => ({ start_page: clamp(r.start_page), end_page: clamp(r.end_page), kind: String(r.kind || "review") }))
    .filter((r) => r.end_page >= r.start_page)
    .sort((a, b) => a.start_page - b.start_page);
  const units = [...(raw.units || [])]
    .map((u) => ({
      title: String(u.title || "").trim(),
      start_page: clamp(u.start_page),
      end_page: clamp(u.end_page),
      lessons: (u.lessons || []).map((l) => ({ title: String(l.title || "").trim(), start_page: clamp(l.start_page), end_page: clamp(l.end_page) })),
    }))
    .filter((u) => u.title)
    .sort((a, b) => a.start_page - b.start_page);

  for (let i = 0; i < units.length; i++) {
    const u = units[i];
    const next = units[i + 1];
    if (next && u.end_page >= next.start_page) {
      issues.push(`«${u.title}» كانت داخلة في «${next.title}» (ص ${next.start_page}-${u.end_page}) واتقصت`);
      u.end_page = Math.max(u.start_page, next.start_page - 1);
    }
    // Cut review/exam pages from the unit's tail (and from its head, rarely).
    for (const r of review) {
      if (r.start_page <= u.end_page && r.end_page >= u.start_page) {
        if (r.start_page > u.start_page) {
          issues.push(`«${u.title}»: صفحات ${r.kind === "exam" ? "امتحانات" : "مراجعة"} ص ${r.start_page}-${Math.min(r.end_page, u.end_page)} اتشالت من الوحدة`);
          u.end_page = r.start_page - 1;
        } else if (r.end_page < u.end_page) {
          issues.push(`«${u.title}»: صفحات مراجعة في أولها ص ${u.start_page}-${r.end_page} اتشالت`);
          u.start_page = r.end_page + 1;
        }
      }
    }
    if (u.end_page < u.start_page) u.end_page = u.start_page;
    u.lessons = u.lessons
      .map((l) => ({ ...l, start_page: Math.max(u.start_page, l.start_page), end_page: Math.min(u.end_page, l.end_page) }))
      .filter((l) => l.end_page >= l.start_page);
  }
  return {
    book_title: String(raw.book_title || "").trim(),
    detected_grade: String(raw.detected_grade || "").trim(),
    subject_type: String(raw.detected_subject || "other"),
    total_pages: totalPages,
    page_offset: Math.round(Number(raw.page_offset) || 0),
    units,
    review_ranges: review,
    issues,
  };
}

export function getStoredPlan(parentId: string, key: string): StoredPlan | null {
  ensureVerifySchema();
  const row = getDb()
    .prepare("SELECT plan_json FROM book_plans WHERE parent_id = ? AND book_key = ?")
    .get(parentId, key) as { plan_json: string } | undefined;
  if (!row) return null;
  try {
    return JSON.parse(row.plan_json) as StoredPlan;
  } catch {
    return null;
  }
}

export function savePlan(parentId: string, bookName: string, totalPages: number, plan: StoredPlan) {
  ensureVerifySchema();
  const key = bookKey(bookName, totalPages);
  const now = nowIso();
  getDb()
    .prepare(
      `INSERT INTO book_plans (id,parent_id,book_key,book_name,subject_type,total_pages,plan_json,created_at,updated_at)
       VALUES (?,?,?,?,?,?,?,?,?)
       ON CONFLICT(parent_id, book_key) DO UPDATE SET plan_json=excluded.plan_json, updated_at=excluded.updated_at`
    )
    .run(`bp-${crypto.randomUUID().slice(0, 10)}`, parentId, key, bookName, plan.subject_type, totalPages, JSON.stringify(plan), now, now);
}

/** Latest plan for a book file name (any page count), for the parent. */
function planForBook(parentId: string, bookName: string): StoredPlan | null {
  ensureVerifySchema();
  const base = bookKey(bookName, 0).replace(/\|0$/, "");
  const rows = getDb()
    .prepare("SELECT book_key, plan_json FROM book_plans WHERE parent_id = ? ORDER BY updated_at DESC")
    .all(parentId) as Array<{ book_key: string; plan_json: string }>;
  const hit = rows.find((r) => r.book_key.split("|")[0] === base);
  if (!hit) return null;
  try {
    return JSON.parse(hit.plan_json) as StoredPlan;
  } catch {
    return null;
  }
}

const ORDINALS: Array<[RegExp, number]> = [
  [/الاول|الأول|الاولي|الأولى|\b1\b|one/i, 1],
  [/الثاني|الثانيه|الثانية|\b2\b|two/i, 2],
  [/الثالث|الثالثه|الثالثة|\b3\b|three/i, 3],
  [/الرابع|الرابعه|الرابعة|\b4\b|four/i, 4],
  [/الخامس|الخامسه|الخامسة|\b5\b|five/i, 5],
  [/السادس|السادسه|السادسة|\b6\b|six/i, 6],
  [/السابع|السابعه|السابعة|\b7\b|seven/i, 7],
  [/الثامن|الثامنه|الثامنة|\b8\b|eight/i, 8],
];
function ordinalOf(title: string): number | null {
  const head = title.split(/[:：\-–]/)[0];
  for (const [re, n] of ORDINALS) if (re.test(head)) return n;
  return null;
}

function matchPlanUnit(plan: StoredPlan, unitName: string): number {
  const n = normalizeText(unitName);
  let idx = plan.units.findIndex((u) => normalizeText(u.title) === n);
  if (idx >= 0) return idx;
  idx = plan.units.findIndex((u) => {
    const t = normalizeText(u.title);
    return t.length > 4 && (t.includes(n) || n.includes(t));
  });
  if (idx >= 0) return idx;
  const ord = ordinalOf(unitName);
  if (ord && plan.units[ord - 1]) return ord - 1;
  return -1;
}

export interface RangeCheck {
  ok: boolean;
  start: number;
  end: number;
  newName?: string;
  issues: string[];
}

/** Validate a source's "(ص a-b)" range against the stored book plan for the folder's unit. */
export function checkSourceRange(parentId: string, folderId: string, sourceName: string): RangeCheck | null {
  const r = parseSourceRange(sourceName);
  if (!r) return null;
  const plan = planForBook(parentId, r.book);
  if (!plan) return null;
  const subj = subjectOf(folderId);
  if (!subj) return null;
  const unit = unitOf(folderId, subj.id);
  if (!unit) return null;
  const ui = matchPlanUnit(plan, unit.name);
  if (ui < 0) return null;
  const pu = plan.units[ui];
  const issues: string[] = [];
  let start = Math.max(r.start, pu.start_page);
  let end = Math.min(r.end, pu.end_page);
  if (r.start < pu.start_page || r.end > pu.end_page) {
    const other = plan.units.find((u, i) => i !== ui && r.start <= u.end_page && r.end >= u.start_page);
    issues.push(
      other
        ? `النطاق ص ${r.start}-${r.end} داخل في «${other.title}»`
        : `النطاق ص ${r.start}-${r.end} برّه حدود الوحدة (ص ${pu.start_page}-${pu.end_page})`
    );
  }
  for (const rv of plan.review_ranges) {
    if (rv.start_page <= end && rv.end_page >= start) {
      issues.push(`فيه صفحات ${rv.kind === "exam" ? "امتحانات" : "مراجعة"} ص ${rv.start_page}-${rv.end_page}`);
      if (rv.start_page > start) end = Math.min(end, rv.start_page - 1);
      else start = Math.max(start, rv.end_page + 1);
    }
  }
  if (end < start) {
    return { ok: false, start: r.start, end: r.end, issues: [...issues, "المصدر كله برّه الوحدة"] };
  }
  const ok = start === r.start && end === r.end;
  return {
    ok,
    start,
    end,
    newName: ok ? undefined : sourceName.replace(RANGE_RE, `${r.book} (ص ${start}-${end})`),
    issues,
  };
}

/**
 * Trim a summary built from "(ص a-b): ..." blocks to [start, end].
 * Returns kept text and the removed blocks (so they can be saved elsewhere, not lost).
 */
export function splitSummaryByRange(summary: string, start: number, end: number): { kept: string; removed: string } {
  const re = /\(ص\s*(\d+)\s*-\s*(\d+)\)/g;
  const marks: Array<{ at: number; a: number; b: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(summary))) marks.push({ at: m.index, a: Number(m[1]), b: Number(m[2]) });
  if (marks.length === 0) return { kept: summary, removed: "" };
  const kept: string[] = [];
  const removed: string[] = [];
  const pre = summary.slice(0, marks[0].at).trim();
  if (pre) kept.push(pre);
  marks.forEach((mk, i) => {
    const text = summary.slice(mk.at, i + 1 < marks.length ? marks[i + 1].at : summary.length).trim();
    (mk.a <= end && mk.b >= start ? kept : removed).push(text);
  });
  return { kept: kept.join("\n"), removed: removed.join("\n") };
}

/**
 * Called when a PDF source is saved: if the plan says the range spills into another unit or into
 * review/exam pages, trim it. Removed summary blocks go to a "مراجعات" source on the subject.
 */
export function autoFixSourceOnSave(
  parentId: string,
  folderId: string,
  sourceName: string,
  summary: string
): { name: string; summary: string; issues: string[]; overflow?: { folderId: string; name: string; summary: string } } {
  try {
    ensureVerifySchema();
    const check = checkSourceRange(parentId, folderId, sourceName);
    if (!check || check.ok || !check.newName) return { name: sourceName, summary, issues: check?.issues || [] };
    const { kept, removed } = splitSummaryByRange(summary, check.start, check.end);
    const subj = subjectOf(folderId);
    const folder = folderById(folderId);
    log(folder?.child_id || "", "source", "", "range_fixed", folderId, "", `${sourceName} → ${check.newName} (${check.issues.join("، ")})`, check.newName);
    const overflow =
      removed.trim() && subj
        ? {
            folderId: subj.id,
            name: `${parseSourceRange(sourceName)?.book || "مصدر"} — صفحات اتشالت من «${folder?.name || ""}»`,
            summary: removed,
          }
        : undefined;
    return { name: check.newName, summary: kept || summary, issues: check.issues, overflow };
  } catch (err) {
    console.error("autoFixSourceOnSave", err);
    return { name: sourceName, summary, issues: [] };
  }
}

// ---------------------------------------------------------------- quarantine

export function quarantineItem(
  itemType: VerifyItemType,
  itemId: string,
  reason: "duplicate" | "wrong_answer" | "uncertain" | "off_topic" | "broken",
  detail: string,
  origin = "auto"
): boolean {
  ensureVerifySchema();
  const db = getDb();
  const row = db.prepare(`SELECT * FROM ${itemType} WHERE id = ?`).get(itemId) as Record<string, unknown> | undefined;
  if (!row) return false;
  const folder = folderById(String(row.folder_id));
  db.prepare(
    `INSERT INTO content_quarantine (id,child_id,item_type,item_id,folder_id,row_json,reason,detail,origin,created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?)`
  ).run(
    `cq-${crypto.randomUUID().slice(0, 12)}`,
    folder?.child_id || "",
    itemType,
    itemId,
    String(row.folder_id || ""),
    JSON.stringify(row),
    reason,
    detail.slice(0, 300),
    origin,
    nowIso()
  );
  db.prepare(`DELETE FROM ${itemType} WHERE id = ?`).run(itemId);
  log(folder?.child_id || "", itemType, itemId, reason === "duplicate" ? "duplicate" : "quarantined", String(row.folder_id || ""), "", detail, String(row[TEXT_COL[itemType]] || ""), origin);
  return true;
}

export function restoreQuarantined(qid: string): { ok: boolean; error?: string } {
  ensureVerifySchema();
  const db = getDb();
  const q = db.prepare("SELECT * FROM content_quarantine WHERE id = ? AND restored_at IS NULL").get(qid) as
    | { item_type: VerifyItemType; item_id: string; row_json: string; folder_id: string; child_id: string }
    | undefined;
  if (!q || !(ITEM_TYPES.includes(q.item_type) || (q.item_type as string) === "lesson_summaries")) return { ok: false, error: "العنصر مش موجود" };
  const pk = (q.item_type as string) === "lesson_summaries" ? "folder_id" : "id";
  if (!folderById(q.folder_id)) return { ok: false, error: "المجلد بتاعه اتمسح" };
  const row = JSON.parse(q.row_json) as Record<string, unknown>;
  const cols = (db.prepare(`PRAGMA table_info(${q.item_type})`).all() as Array<{ name: string }>).map((c) => c.name);
  const use = cols.filter((c) => c in row);
  const exists = db.prepare(`SELECT 1 FROM ${q.item_type} WHERE ${pk} = ?`).get(q.item_id);
  if (!exists) {
    db.prepare(`INSERT INTO ${q.item_type} (${use.join(",")}) VALUES (${use.map(() => "?").join(",")})`).run(
      ...use.map((c) => row[c] as string | number | null)
    );
  }
  db.prepare("UPDATE content_quarantine SET restored_at = ? WHERE id = ?").run(nowIso(), qid);
  db.prepare("DELETE FROM verify_queue WHERE item_type = ? AND item_id = ?").run(q.item_type, q.item_id);
  log(q.child_id, q.item_type, q.item_id, "restored", "", q.folder_id, "ولي الأمر رجّعه", quarantineSnippet(q.item_type, row), "parent");
  return { ok: true };
}

// ---------------------------------------------------------------- queue

let timer: NodeJS.Timeout | null = null;
let running = false;

export function enqueueForVerification(itemType: VerifyItemType, ids: string[]) {
  if (!ids.length) return;
  try {
    ensureVerifySchema();
    const stmt = getDb().prepare(
      "INSERT OR IGNORE INTO verify_queue (item_type,item_id,attempts,enqueued_at) VALUES (?,?,0,?)"
    );
    const now = nowIso();
    for (const id of ids) stmt.run(itemType, id, now);
    if (itemType !== "vocab_words") enqueueFactCheck(itemType, ids);
    scheduleVerification();
  } catch (err) {
    console.error("enqueueForVerification", err);
  }
}

export function scheduleVerification(delayMs = Number(process.env.RAFEEQ_VERIFY_DELAY_MS || 20000)) {
  if (process.env.RAFEEQ_VERIFY_DISABLED === "1") return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    void runVerification().catch((err) => console.error("verification run", err));
  }, delayMs);
  timer.unref?.();
}

interface ItemRow {
  id: string;
  folder_id: string;
  source_page: number | null;
  created_at: string;
  [k: string]: unknown;
}

function itemSnippet(t: VerifyItemType, r: ItemRow): string {
  if (t === "questions") {
    let opts: string[] = [];
    try {
      opts = JSON.parse(String(r.options_json || "[]"));
    } catch {
      /* ignore */
    }
    return `سؤال: ${String(r.prompt).slice(0, 220)}${opts.length ? ` | الاختيارات: ${opts.join(" / ").slice(0, 160)}` : ""} | الإجابة: ${String(r.correct_answer).slice(0, 80)}`;
  }
  if (t === "study_cards") return `بطاقة: ${String(r.front).slice(0, 180)} => ${String(r.back).slice(0, 160)}`;
  return `كلمة: ${String(r.word)} => ${String(r.meaning_ar).slice(0, 60)}`;
}

/** Free structural checks. Returns a reason when the item is broken. */
export function structuralProblem(t: VerifyItemType, r: ItemRow): string | null {
  if (t === "questions") {
    const ans = String(r.correct_answer || "").trim();
    if (!String(r.prompt || "").trim() || !ans) return "سؤال من غير نص أو إجابة";
    let opts: string[] = [];
    try {
      opts = (JSON.parse(String(r.options_json || "[]")) as unknown[]).map((o) => String(o).trim());
    } catch {
      return "اختيارات تالفة";
    }
    if (r.question_type === "mcq") {
      const uniq = new Set(opts.map(normalizeText));
      if (opts.length < 2 || uniq.size < opts.length) return "اختيارات ناقصة أو مكررة";
      if (!opts.some((o) => normalizeText(o) === normalizeText(ans))) return "الإجابة الصحيحة مش من ضمن الاختيارات";
    }
    if (r.question_type === "true_false" && !["صح", "خطأ", "صحيح", "خطا", "true", "false"].includes(ans.toLowerCase()))
      return "إجابة صح/خطأ مش واضحة";
  }
  if (t === "study_cards" && (!String(r.front || "").trim() || !String(r.back || "").trim())) return "بطاقة ناقصة";
  if (t === "vocab_words" && (!String(r.word || "").trim() || !String(r.meaning_ar || "").trim())) return "كلمة من غير معنى";
  return null;
}

function dupKey(t: VerifyItemType, r: ItemRow): string {
  if (t === "study_cards") return `${normalizeText(String(r.front))}|${normalizeText(String(r.back)).slice(0, 40)}`;
  if (t === "vocab_words") return `${normalizeText(String(r.word))}|${normalizeText(String(r.part_of_speech || ""))}`;
  return normalizeText(String(r.prompt));
}

interface TocEntry {
  code: string; // "F2" (unit) or "F2.3" (lesson)
  folderId: string;
  unitId: string;
  label: string;
}

function buildToc(subjectId: string, parentId: string | null): { toc: TocEntry[]; text: string; unitRanges: Map<string, PlanRange[]> } {
  const db = getDb();
  const toc: TocEntry[] = [];
  const lines: string[] = [];
  const unitRanges = new Map<string, PlanRange[]>();
  childFolders(subjectId).forEach((u, ui) => {
    const code = `F${ui + 1}`;
    const ranges: PlanRange[] = [];
    const srcs = db
      .prepare(
        `SELECT source_name, summary_text FROM lesson_sources WHERE folder_id IN (${treeIds(u.id).map(() => "?").join(",")})`
      )
      .all(...treeIds(u.id)) as Array<{ source_name: string; summary_text: string }>;
    for (const s of srcs) {
      const r = parseSourceRange(s.source_name);
      if (r && !/مراجع/.test(s.source_name)) ranges.push({ start_page: r.start, end_page: r.end });
    }
    unitRanges.set(u.id, ranges);
    const topic = srcs
      .map((s) => String(s.summary_text || "").replace(/\(ص\s*\d+\s*-\s*\d+\)\s*:?/g, " "))
      .join(" ")
      .replace(/\s+/g, " ")
      .slice(0, 260);
    toc.push({ code, folderId: u.id, unitId: u.id, label: u.name });
    lines.push(`${code}: ${u.name}${ranges.length ? ` (صفحات ${ranges.map((r) => `${r.start_page}-${r.end_page}`).join("، ")})` : ""}${topic ? ` — ${topic}` : ""}`);
    childFolders(u.id).forEach((l, li) => {
      toc.push({ code: `${code}.${li + 1}`, folderId: l.id, unitId: u.id, label: l.name });
      lines.push(`  ${code}.${li + 1}: ${l.name}`);
    });
  });
  void parentId;
  return { toc, text: lines.join("\n"), unitRanges };
}

function verifyModel(): string {
  return process.env.RAFEEQ_VERIFY_MODEL?.trim() || "gemini-3.5-flash-lite";
}

const BATCH = 60;

interface Verdict {
  i: number;
  folder: string;
  verdict: "fits" | "move" | "off_topic" | "unsure";
  answer_ok: "yes" | "no" | "na";
  note?: string;
}

async function aiCheck(subject: FolderRow, tocText: string, items: Array<{ t: VerifyItemType; r: ItemRow; code: string; pageNote: string }>): Promise<Verdict[]> {
  if (["ok", "1", "true"].includes((process.env.RAFEEQ_AI_MOCK || "").trim().toLowerCase())) {
    // Deterministic mock for tests: text containing "[[move:F2]]" moves, "[[wrong]]" is wrong, "[[unsure]]" is unsure.
    return items.map((it, i) => {
      const txt = itemSnippet(it.t, it.r);
      const mv = /\[\[move:(F[\d.]+)\]\]/.exec(txt);
      if (mv) return { i, folder: mv[1], verdict: "move", answer_ok: "na" };
      if (txt.includes("[[wrong]]")) return { i, folder: it.code, verdict: "fits", answer_ok: "no", note: "الإجابة غلط" };
      if (txt.includes("[[unsure]]")) return { i, folder: "NONE", verdict: "unsure", answer_ok: "na" };
      return { i, folder: it.code, verdict: "fits", answer_ok: "yes" };
    });
  }
  const lines = items.map((it, i) => `[${i}] (موجود في ${it.code}${it.pageNote}) ${itemSnippet(it.t, it.r)}`).join("\n");
  const prompt = `أنت مراجع محتوى تعليمي لمادة «${subject.name}» (${subject.grade_level || ""}).
فهرس المادة (وحدات ودروس، مع صفحات الكتاب وملخص قصير):
${tocText}

لكل عنصر تحت قرّر:
- folder: رمز الوحدة أو الدرس الذي يختبره العنصر فعلاً (مثل F2 أو F2.1). اكتب NONE لو لا ينتمي لأي وحدة في هذه المادة.
- verdict: "fits" لو مكانه الحالي صحيح (نفس الوحدة)، "move" لو واضح جداً أنه تبع وحدة أخرى، "off_topic" لو ليس من المادة، "unsure" لو لا يمكن الحكم أو النص ناقص/غير مفهوم. الأسئلة العامة التي تصلح لأكثر من وحدة اعتبرها fits.
- answer_ok: للأسئلة والبطاقات: "no" فقط لو الإجابة خاطئة علمياً أو حسابياً بشكل مؤكد، "yes" لو صحيحة، "na" للكلمات.
- note: سبب قصير بالعربي (أقل من 12 كلمة) عند move أو no أو unsure.

العناصر:
${lines}`;
  const { text } = await generateContentWithRetry(
    verifyModel(),
    {
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      config: {
        temperature: 0.1,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            r: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  i: { type: Type.INTEGER },
                  folder: { type: Type.STRING },
                  verdict: { type: Type.STRING },
                  answer_ok: { type: Type.STRING },
                  note: { type: Type.STRING },
                },
                required: ["i", "folder", "verdict", "answer_ok"],
              },
            },
          },
          required: ["r"],
        },
      },
    },
    60000,
    ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.5-flash"]
  );
  if (!text) throw new Error("empty verification response");
  return ((JSON.parse(text) as { r?: Verdict[] }).r || []).filter((v) => Number.isInteger(v.i));
}

export interface VerifySummary {
  checked: number;
  moved: number;
  quarantined: number;
  duplicates: number;
  pending: number;
  aiCalls: number;
  factChecked?: number;
  factWrong?: number;
  factUnsupported?: number;
}

/** Process the queue: group by subject, free checks first, then one cheap AI call per batch. */
export async function runVerification(maxItems = 600): Promise<VerifySummary> {
  ensureVerifySchema();
  const summary: VerifySummary = { checked: 0, moved: 0, quarantined: 0, duplicates: 0, pending: 0, aiCalls: 0 };
  if (running) return summary;
  running = true;
  const db = getDb();
  try {
    const queued = db
      .prepare("SELECT item_type, item_id, attempts FROM verify_queue ORDER BY enqueued_at LIMIT ?")
      .all(maxItems) as Array<{ item_type: VerifyItemType; item_id: string; attempts: number }>;
    const bySubject = new Map<string, Array<{ t: VerifyItemType; r: ItemRow; attempts: number }>>();
    const dequeue = db.prepare("DELETE FROM verify_queue WHERE item_type = ? AND item_id = ?");
    for (const q of queued) {
      if (!ITEM_TYPES.includes(q.item_type)) {
        dequeue.run(q.item_type, q.item_id);
        continue;
      }
      const r = db.prepare(`SELECT * FROM ${q.item_type} WHERE id = ?`).get(q.item_id) as ItemRow | undefined;
      const subj = r ? subjectOf(r.folder_id) : undefined;
      if (!r || !subj) {
        dequeue.run(q.item_type, q.item_id);
        continue;
      }
      const list = bySubject.get(subj.id) || [];
      list.push({ t: q.item_type, r, attempts: q.attempts });
      bySubject.set(subj.id, list);
    }

    for (const [subjectId, list] of bySubject) {
      const subject = folderById(subjectId)!;
      const { toc, text: tocText, unitRanges } = buildToc(subjectId, null);
      const codeOf = new Map(toc.map((e) => [e.folderId, e]));
      const forAi: Array<{ t: VerifyItemType; r: ItemRow; code: string; pageNote: string; unitId: string; attempts: number }> = [];

      for (const it of list) {
        summary.checked++;
        const problem = structuralProblem(it.t, it.r);
        if (problem) {
          quarantineItem(it.t, it.r.id, "broken", problem);
          summary.quarantined++;
          dequeue.run(it.t, it.r.id);
          continue;
        }
        const unit = unitOf(it.r.folder_id, subjectId);
        const unitId = unit?.id || it.r.folder_id;
        // Duplicate inside the same unit tree: keep the older one.
        const ids = treeIds(unitId);
        const key = dupKey(it.t, it.r);
        const twins = (db
          .prepare(`SELECT * FROM ${it.t} WHERE folder_id IN (${ids.map(() => "?").join(",")}) AND id <> ?`)
          .all(...ids, it.r.id) as ItemRow[]).filter((o) => dupKey(it.t, o) === key && (o.created_at < it.r.created_at || (o.created_at === it.r.created_at && o.id < it.r.id)));
        if (key.length >= 2 && twins.length > 0) {
          quarantineItem(it.t, it.r.id, "duplicate", `مكرر من عنصر موجود في نفس الوحدة`);
          summary.duplicates++;
          dequeue.run(it.t, it.r.id);
          continue;
        }
        // Words with a page inside their own unit's range don't need an AI look.
        const ranges = unitRanges.get(unitId) || [];
        const page = it.r.source_page;
        const pageInUnit = page != null && ranges.some((r) => inRange(page, r));
        if (it.t === "vocab_words" && (pageInUnit || ranges.length === 0)) {
          dequeue.run(it.t, it.r.id);
          continue;
        }
        const pageNote =
          page != null && ranges.length > 0 && !pageInUnit ? `، صفحة ${page} برّه صفحات الوحدة` : page != null ? `، صفحة ${page}` : "";
        forAi.push({ ...it, code: codeOf.get(it.r.folder_id)?.code || codeOf.get(unitId)?.code || "?", pageNote, unitId });
      }

      for (let s = 0; s < forAi.length; s += BATCH) {
        const batch = forAi.slice(s, s + BATCH);
        let verdicts: Verdict[];
        try {
          verdicts = await aiCheck(subject, tocText, batch);
          summary.aiCalls++;
        } catch (err) {
          console.error("verification AI batch failed", err instanceof Error ? err.message : err);
          const bump = db.prepare("UPDATE verify_queue SET attempts = attempts + 1 WHERE item_type = ? AND item_id = ?");
          for (const it of batch) {
            if (it.attempts >= 5) dequeue.run(it.t, it.r.id);
            else bump.run(it.t, it.r.id);
          }
          summary.pending += batch.length;
          continue;
        }
        const byI = new Map(verdicts.map((v) => [v.i, v]));
        for (let i = 0; i < batch.length; i++) {
          const it = batch[i];
          const v = byI.get(i);
          dequeue.run(it.t, it.r.id);
          if (!v) continue;
          const snippet = String(it.r[TEXT_COL[it.t]] || "");
          if (v.answer_ok === "no" && it.t !== "vocab_words") {
            quarantineItem(it.t, it.r.id, "wrong_answer", v.note || "الإجابة شكلها غلط");
            summary.quarantined++;
            continue;
          }
          if (v.verdict === "off_topic" || v.verdict === "unsure") {
            quarantineItem(it.t, it.r.id, v.verdict === "off_topic" ? "off_topic" : "uncertain", v.note || (v.verdict === "off_topic" ? "مش من المادة دي" : "مش واضح مكانه"));
            summary.quarantined++;
            continue;
          }
          if (v.verdict === "move") {
            const target = toc.find((e) => e.code === String(v.folder).trim());
            if (target && target.unitId !== it.unitId) {
              db.prepare(`UPDATE ${it.t} SET folder_id = ? WHERE id = ?`).run(target.folderId, it.r.id);
              log(subject.child_id, it.t, it.r.id, "moved", it.r.folder_id, target.folderId, v.note || `تبع «${target.label}»`, snippet);
              summary.moved++;
            }
          }
        }
      }
    }
    summary.pending += (db.prepare("SELECT COUNT(*) AS n FROM verify_queue").get() as { n: number }).n;
    if (summary.pending > 0) scheduleVerification(10 * 60 * 1000);
    // Book-page fact check on whatever survived the checks above.
    if (!factCheckDisabled()) {
      try {
        const fc = await runFactCheck();
        summary.factChecked = fc.checked;
        summary.factWrong = fc.contradicted;
        summary.factUnsupported = fc.unsupported;
        summary.aiCalls += fc.aiCalls;
        const delay = nextFactCheckDelay();
        if (summary.pending === 0 && delay != null) scheduleVerification(delay);
      } catch (err) {
        console.error("fact check run", err);
      }
    }
  } finally {
    running = false;
  }
  return summary;
}

// ---------------------------------------------------------------- report

function quarantineSnippet(itemType: string, row: Record<string, unknown>): string {
  if (itemType === "lesson_summaries") {
    try {
      return `ملخص الدرس: ${String((JSON.parse(String(row.content_json || "{}")) as { idea?: string }).idea || "")}`;
    } catch {
      return "ملخص الدرس";
    }
  }
  return String(row[TEXT_COL[itemType as VerifyItemType]] || "");
}

export interface VerifyReport {
  days: number;
  counts: { moved: number; quarantined: number; duplicates: number; ranges: number; restored: number; fact_wrong: number; fact_unsupported: number };
  recent: Array<{ id: number; action: string; item_type: string; snippet: string; reason: string; from: string; to: string; created_at: string; origin: string }>;
  quarantine: Array<{ id: string; item_type: string; snippet: string; reason: string; detail: string; folder: string; created_at: string }>;
  pending: number;
}

function folderLabel(id: string): string {
  const f = folderById(id);
  if (!f) return "";
  const p = folderById(f.parent_id);
  return p && p.kind !== "subject" && p.kind !== "grade" ? `${p.name} › ${f.name}` : f.name;
}

export function getVerifyReport(childIds: string[], days = 14): VerifyReport {
  ensureVerifySchema();
  const db = getDb();
  const since = new Date(Date.now() - days * 86400000).toISOString();
  const ph = childIds.map(() => "?").join(",") || "''";
  const countRows = db
    .prepare(`SELECT action, COUNT(*) AS n FROM verify_log WHERE child_id IN (${ph}) AND created_at >= ? GROUP BY action`)
    .all(...childIds, since) as Array<{ action: string; n: number }>;
  const c = Object.fromEntries(countRows.map((r) => [r.action, r.n])) as Record<string, number>;
  const factWrong = (db
    .prepare(`SELECT COUNT(*) AS n FROM content_quarantine WHERE child_id IN (${ph}) AND reason = 'fact_wrong' AND created_at >= ?`)
    .get(...childIds, since) as { n: number }).n;
  const recent = (db
    .prepare(
      `SELECT * FROM verify_log WHERE child_id IN (${ph}) AND created_at >= ? AND action IN ('moved','quarantined','range_fixed','restored')
       ORDER BY id DESC LIMIT 12`
    )
    .all(...childIds, since) as Array<Record<string, string | number>>).map((r) => ({
    id: Number(r.id),
    action: String(r.action),
    item_type: String(r.item_type),
    snippet: String(r.snippet),
    reason: String(r.reason),
    from: folderLabel(String(r.from_folder)),
    to: folderLabel(String(r.to_folder)),
    created_at: String(r.created_at),
    origin: String(r.origin),
  }));
  const quarantine = (db
    .prepare(
      `SELECT id,item_type,row_json,reason,detail,folder_id,created_at FROM content_quarantine
       WHERE child_id IN (${ph}) AND restored_at IS NULL AND reason <> 'duplicate' ORDER BY created_at DESC LIMIT 20`
    )
    .all(...childIds) as Array<Record<string, string>>).map((r) => {
    let snippet = "";
    try {
      const row = JSON.parse(r.row_json) as Record<string, unknown>;
      snippet = quarantineSnippet(r.item_type, row);
    } catch {
      /* ignore */
    }
    return {
      id: r.id,
      item_type: r.item_type,
      snippet: snippet.slice(0, 140),
      reason: r.reason,
      detail: r.detail,
      folder: folderLabel(r.folder_id),
      created_at: r.created_at,
    };
  });
  const pending =
    (db.prepare("SELECT COUNT(*) AS n FROM verify_queue").get() as { n: number }).n + (factCheckDisabled() ? 0 : pendingFactChecks());
  return {
    days,
    counts: {
      moved: c.moved || 0,
      quarantined: c.quarantined || 0,
      duplicates: c.duplicate || 0,
      ranges: c.range_fixed || 0,
      restored: c.restored || 0,
      fact_wrong: factWrong,
      fact_unsupported: c.fact_unsupported || 0,
    },
    recent,
    quarantine,
    pending,
  };
}
