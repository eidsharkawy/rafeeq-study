/**
 * Book-page fact check (runs after every generation, right after the structural/topic check).
 * Items are queued in factcheck_queue; each batch of one unit gets the unit's saved page text and one
 * cheap model call. Contradicted items are quarantined (hidden, restorable by the parent);
 * unsupported ones are only logged. On quota errors the queue waits and retries later.
 */
import crypto from "node:crypto";
import { getDb } from "./db";
import { GeminiQuotaError, generateContentWithRetry } from "./gemini";
import {
  batchByPageSpan,
  buildFactPrompt,
  buildUnitTexts,
  FACT_BATCH,
  FACT_ITEM_TYPES,
  FACT_MIN_PAGE_CHARS,
  FACT_MODELS,
  FACT_RESPONSE_SCHEMA,
  factDetail,
  factItemText,
  mockFactVerdicts,
  parseFactVerdicts,
  selectPageText,
  summaryClaims,
  type FactItemType,
  type FactVerdict,
} from "./fact-check-core";

let schemaReady = false;
export function ensureFactSchema() {
  if (schemaReady) return;
  getDb().exec(`
    CREATE TABLE IF NOT EXISTS factcheck_queue (
      item_type TEXT NOT NULL, item_id TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
      enqueued_at TEXT NOT NULL, not_before TEXT NOT NULL DEFAULT '', PRIMARY KEY (item_type, item_id)
    );
    CREATE TABLE IF NOT EXISTS factcheck_done (
      item_type TEXT NOT NULL, item_id TEXT NOT NULL, verdict TEXT NOT NULL DEFAULT 'ok',
      origin TEXT NOT NULL DEFAULT 'auto', checked_at TEXT NOT NULL, PRIMARY KEY (item_type, item_id)
    );
  `);
  schemaReady = true;
}

const nowIso = () => new Date().toISOString();

export function factCheckDisabled(): boolean {
  return process.env.RAFEEQ_FACTCHECK_DISABLED === "1";
}

export function enqueueFactCheck(itemType: FactItemType, ids: string[]) {
  if (!ids.length || factCheckDisabled() || !FACT_ITEM_TYPES.includes(itemType)) return;
  try {
    ensureFactSchema();
    const stmt = getDb().prepare(
      "INSERT INTO factcheck_queue (item_type,item_id,attempts,enqueued_at,not_before) VALUES (?,?,0,?,'') ON CONFLICT(item_type,item_id) DO UPDATE SET attempts=0, not_before=''"
    );
    const now = nowIso();
    for (const id of ids) stmt.run(itemType, id, now);
  } catch (err) {
    console.error("enqueueFactCheck", err);
  }
}

export function pendingFactChecks(): number {
  ensureFactSchema();
  return (getDb().prepare("SELECT COUNT(*) AS n FROM factcheck_queue").get() as { n: number }).n;
}

interface FolderLite {
  id: string;
  parent_id: string | null;
  child_id: string;
  name: string;
  kind: string;
  grade_level: string;
}

function folderById(id: string | null | undefined): FolderLite | undefined {
  if (!id) return undefined;
  return getDb().prepare("SELECT id,parent_id,child_id,name,kind,grade_level FROM folders WHERE id = ?").get(id) as unknown as
    | FolderLite
    | undefined;
}

/** subject folder and the top-level unit (direct child of the subject) containing folderId. */
function locate(folderId: string): { subject?: FolderLite; unit?: FolderLite } {
  let f = folderById(folderId);
  let prev: FolderLite | undefined;
  for (let i = 0; f && i < 12; i++) {
    if (f.kind === "subject") return { subject: f, unit: prev || f };
    prev = f;
    f = folderById(f.parent_id);
  }
  return {};
}

function treeIds(folderId: string): string[] {
  const out = [folderId];
  const kids = getDb().prepare("SELECT id FROM folders WHERE parent_id = ?").all(folderId) as Array<{ id: string }>;
  for (const k of kids) out.push(...treeIds(k.id));
  return out;
}

/** Book text for a unit: stored full per-page text where it exists, otherwise the saved page summaries. */
export function unitSourceTexts(unitId: string, subjectId: string): string[] {
  const db = getDb();
  const ids = unitId === subjectId ? [subjectId] : [...treeIds(unitId), subjectId];
  const rows = db
    .prepare(`SELECT source_name, summary_text FROM lesson_sources WHERE folder_id IN (${ids.map(() => "?").join(",")}) ORDER BY created_at`)
    .all(...ids) as Array<{ source_name: string; summary_text: string }>;
  ensureBookPagesSchema();
  const pageStmt = db.prepare("SELECT page, text FROM book_pages WHERE book_key = ? AND page BETWEEN ? AND ? ORDER BY page");
  return buildUnitTexts(rows, (key, a, b) => pageStmt.all(key, a, b) as Array<{ page: number; text: string }>).texts;
}

export function ensureBookPagesSchema() {
  getDb().exec(`
    CREATE TABLE IF NOT EXISTS book_pages (
      book_key TEXT NOT NULL, page INTEGER NOT NULL, text TEXT NOT NULL, method TEXT NOT NULL DEFAULT 'ocr',
      book_id TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, PRIMARY KEY (book_key, page)
    );
  `);
}

function summaryPages(folderId: string): number[] {
  const rows = getDb()
    .prepare(
      "SELECT source_page AS p FROM questions WHERE folder_id = ? AND source_page > 0 UNION ALL SELECT source_page FROM study_cards WHERE folder_id = ? AND source_page > 0"
    )
    .all(folderId, folderId) as Array<{ p: number }>;
  return rows.map((r) => Number(r.p));
}

function logFact(childId: string, itemType: string, itemId: string, action: string, folderId: string, reason: string, snippet: string, origin: string) {
  getDb()
    .prepare(
      `INSERT INTO verify_log (child_id,item_type,item_id,action,from_folder,to_folder,reason,snippet,origin,created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?)`
    )
    .run(childId, itemType, itemId, action, folderId, "", reason.slice(0, 300), snippet.slice(0, 160), origin, nowIso());
}

/** Hide an item (or a whole lesson summary) the page text contradicts. Restorable from the parent report. */
function quarantineFact(t: FactItemType, id: string, detail: string, origin: string): boolean {
  const db = getDb();
  const pk = t === "lesson_summaries" ? "folder_id" : "id";
  const row = db.prepare(`SELECT * FROM ${t} WHERE ${pk} = ?`).get(id) as Record<string, unknown> | undefined;
  if (!row) return false;
  const folderId = String(row.folder_id || "");
  const folder = folderById(folderId);
  db.prepare(
    `INSERT INTO content_quarantine (id,child_id,item_type,item_id,folder_id,row_json,reason,detail,origin,created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?)`
  ).run(`cq-${crypto.randomUUID().slice(0, 12)}`, folder?.child_id || "", t, id, folderId, JSON.stringify(row), "fact_wrong", detail.slice(0, 300), origin, nowIso());
  db.prepare(`DELETE FROM ${t} WHERE ${pk} = ?`).run(id);
  let snippet = String(row.prompt || row.front || "");
  if (t === "lesson_summaries") {
    try {
      snippet = `ملخص: ${String((JSON.parse(String(row.content_json)) as { idea?: string }).idea || "")}`;
    } catch {
      snippet = "ملخص الدرس";
    }
  }
  logFact(folder?.child_id || "", t, id, "quarantined", folderId, detail, snippet, origin);
  return true;
}

export interface FactCheckSummary {
  checked: number;
  contradicted: number;
  unsupported: number;
  skippedNoText: number;
  aiCalls: number;
  pending: number;
  quotaHit: boolean;
}

interface QueuedFact {
  t: FactItemType;
  id: string;
  attempts: number;
  folderId: string;
  pages: number[];
  /** model-facing lines; summaries have several claims */
  lines: string[];
  snippet: string;
}

function loadQueued(t: FactItemType, id: string, attempts: number): QueuedFact | null {
  const db = getDb();
  if (t === "lesson_summaries") {
    const r = db.prepare("SELECT folder_id, content_json FROM lesson_summaries WHERE folder_id = ?").get(id) as
      | { folder_id: string; content_json: string }
      | undefined;
    if (!r) return null;
    let claims: string[] = [];
    try {
      claims = summaryClaims(JSON.parse(r.content_json));
    } catch {
      return null;
    }
    if (!claims.length) return null;
    return { t, id, attempts, folderId: r.folder_id, pages: summaryPages(r.folder_id), lines: claims, snippet: claims[0] };
  }
  const r = db.prepare(`SELECT * FROM ${t} WHERE id = ?`).get(id) as Record<string, unknown> | undefined;
  if (!r) return null;
  const p = Number(r.source_page);
  const line = factItemText(t, r);
  return { t, id, attempts, folderId: String(r.folder_id), pages: p > 0 ? [p] : [], lines: [line], snippet: String(r.prompt || r.front || "") };
}

function aiMock(): "" | "ok" | "quota" {
  const v = (process.env.RAFEEQ_AI_MOCK || "").trim().toLowerCase();
  if (v === "quota") return "quota";
  return v === "ok" || v === "1" || v === "true" ? "ok" : "";
}

async function callModel(subject: FolderLite, pageText: string, lines: string[]): Promise<FactVerdict[]> {
  const mock = aiMock();
  if (mock === "quota") throw new GeminiQuotaError("mock quota", Date.now() + 60 * 60 * 1000);
  if (mock === "ok") return mockFactVerdicts(lines);
  const prompt = buildFactPrompt({ subjectName: subject.name, gradeLevel: subject.grade_level, pageText, items: lines });
  const { text } = await generateContentWithRetry(
    process.env.RAFEEQ_FACTCHECK_MODEL?.trim() || FACT_MODELS[0],
    {
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      config: { temperature: 0, responseMimeType: "application/json", responseSchema: FACT_RESPONSE_SCHEMA },
    },
    60000,
    FACT_MODELS
  );
  return parseFactVerdicts(text, lines.length, pageText);
}

let running = false;

/**
 * Process the fact-check queue. Returns counts. Stops early (keeping the rest queued) on a quota error.
 * `onlyIds` restricts the run to specific queued items (used by tests).
 */
export async function runFactCheck(maxItems = 400, origin = "auto"): Promise<FactCheckSummary> {
  const summary: FactCheckSummary = { checked: 0, contradicted: 0, unsupported: 0, skippedNoText: 0, aiCalls: 0, pending: 0, quotaHit: false };
  if (factCheckDisabled()) return summary;
  ensureFactSchema();
  if (running) return summary;
  running = true;
  const db = getDb();
  const dequeue = db.prepare("DELETE FROM factcheck_queue WHERE item_type = ? AND item_id = ?");
  try {
    const now = nowIso();
    const queued = db
      .prepare("SELECT item_type, item_id, attempts FROM factcheck_queue WHERE not_before = '' OR not_before <= ? ORDER BY enqueued_at LIMIT ?")
      .all(now, maxItems) as Array<{ item_type: FactItemType; item_id: string; attempts: number }>;

    // group by unit
    const groups = new Map<string, { subject: FolderLite; unit: FolderLite; items: QueuedFact[] }>();
    for (const q of queued) {
      const it = FACT_ITEM_TYPES.includes(q.item_type) ? loadQueued(q.item_type, q.item_id, q.attempts) : null;
      const loc = it ? locate(it.folderId) : {};
      if (!it || !loc.subject || !loc.unit) {
        dequeue.run(q.item_type, q.item_id);
        continue;
      }
      const g = groups.get(loc.unit.id) || { subject: loc.subject, unit: loc.unit, items: [] };
      g.items.push(it);
      groups.set(loc.unit.id, g);
    }

    outer: for (const g of groups.values()) {
      const texts = unitSourceTexts(g.unit.id, g.subject.id);
      const batches = batchByPageSpan(g.items);

      for (const batch of batches) {
        const pageText = selectPageText(texts, batch.flatMap((b) => b.pages));
        if (pageText.length < FACT_MIN_PAGE_CHARS) {
          for (const it of batch) dequeue.run(it.t, it.id);
          summary.skippedNoText += batch.length;
          continue;
        }
        const lines: string[] = [];
        const owner: number[] = [];
        batch.forEach((it, bi) => it.lines.forEach((l) => (lines.push(l), owner.push(bi))));
        let verdicts: FactVerdict[];
        try {
          verdicts = await callModel(g.subject, pageText, lines);
          summary.aiCalls++;
        } catch (err) {
          const quota = err instanceof GeminiQuotaError;
          console.error("fact-check batch failed", quota ? "quota" : err instanceof Error ? err.message : err);
          const wait = quota ? Math.max(30 * 60 * 1000, (err as GeminiQuotaError).retryAt - Date.now()) : 15 * 60 * 1000;
          const nb = new Date(Date.now() + wait).toISOString();
          const bump = db.prepare("UPDATE factcheck_queue SET attempts = attempts + 1, not_before = ? WHERE item_type = ? AND item_id = ?");
          for (const it of batch) {
            if (it.attempts >= 6) dequeue.run(it.t, it.id);
            else bump.run(nb, it.t, it.id);
          }
          if (quota) {
            summary.quotaHit = true;
            // leave every other queued item for later too
            db.prepare("UPDATE factcheck_queue SET not_before = ? WHERE not_before = '' OR not_before <= ?").run(nb, nowIso());
            break outer;
          }
          continue;
        }
        const perItem = new Map<number, FactVerdict[]>();
        for (const v of verdicts) {
          const bi = owner[v.i];
          perItem.set(bi, [...(perItem.get(bi) || []), v]);
        }
        const done = db.prepare(
          "INSERT INTO factcheck_done (item_type,item_id,verdict,origin,checked_at) VALUES (?,?,?,?,?) ON CONFLICT(item_type,item_id) DO UPDATE SET verdict=excluded.verdict, origin=excluded.origin, checked_at=excluded.checked_at"
        );
        batch.forEach((it, bi) => {
          summary.checked++;
          dequeue.run(it.t, it.id);
          const vs = perItem.get(bi) || [];
          const bad = vs.filter((v) => v.verdict === "contradicted");
          done.run(it.t, it.id, bad.length ? "contradicted" : vs.length ? "unsupported" : "ok", origin, nowIso());
          const folder = folderById(it.folderId);
          if (bad.length) {
            const detail =
              it.t === "lesson_summaries"
                ? `${bad.length} معلومة مخالفة للكتاب: ${bad.map((v) => `«${lines[v.i].slice(0, 60)}» ${factDetail(v)}`).join(" | ")}`
                : factDetail(bad[0]);
            if (quarantineFact(it.t, it.id, detail, origin)) summary.contradicted++;
            return;
          }
          for (const v of vs.filter((x) => x.verdict === "unsupported")) {
            logFact(folder?.child_id || "", it.t, it.id, "fact_unsupported", it.folderId, factDetail(v), lines[v.i] || it.snippet, origin);
            summary.unsupported++;
          }
        });
      }
    }
  } finally {
    running = false;
  }
  summary.pending = pendingFactChecks();
  return summary;
}

/** Earliest time a waiting item may run (ms from now), or null when nothing is queued. */
export function nextFactCheckDelay(): number | null {
  ensureFactSchema();
  const r = getDb().prepare("SELECT MIN(not_before) AS nb, COUNT(*) AS n FROM factcheck_queue").get() as { nb: string | null; n: number };
  if (!r.n) return null;
  const t = r.nb ? Date.parse(r.nb) : 0;
  return Math.max(20000, (Number.isFinite(t) ? t : 0) - Date.now());
}
