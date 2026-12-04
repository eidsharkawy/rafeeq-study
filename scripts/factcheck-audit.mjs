#!/usr/bin/env node
/**
 * One-off book-page fact-check audit of EXISTING questions, cards and lesson summaries.
 * Runs on the server next to the live DB; uses the app's Gemini keys in-process (never printed) and only
 * the cheap flash-lite models. Same logic as src/lib/fact-check.ts (contradicted -> quarantined with reason
 * fact_wrong, restorable from the parent report; unsupported -> logged only).
 *
 *   node --experimental-strip-types scripts/factcheck-audit.mjs --db data/rafeeq.db --env .env \
 *        [--dry] [--unit fld-xxx] [--limit 200] [--max-calls 10] [--types questions,study_cards,lesson_summaries] [--recheck]
 *
 * --require-full  only check items whose page (±1) has stored full book text (skip the rest, they stay unchecked).
 * --no-hide    do not quarantine: contradicted items are stored as pending in factcheck_findings (spot-check first).
 * --apply-pending [--except id,id]  quarantine the pending findings (no model calls) except the listed item ids.
 * --dry        no model calls; prints the estimated request count for what would be checked.
 * --unit       only items inside this folder's tree.
 * --limit      at most N items this run (resumable: items already checked are skipped unless --recheck).
 * --max-calls  stop after N model calls.
 * On a quota (429) answer from every key/model it stops and prints how far it got.
 */
import { DatabaseSync } from "node:sqlite";
import crypto from "node:crypto";
import fs from "node:fs";
import {
  batchByPageSpan,
  buildFactPrompt,
  buildUnitTexts,
  FACT_BATCH,
  FACT_MIN_PAGE_CHARS,
  FACT_RESPONSE_SCHEMA,
  factDetail,
  factItemText,
  parseFactVerdicts,
  selectPageText,
  summaryClaims,
} from "../src/lib/fact-check-core.ts";

const argv = process.argv.slice(2);
const arg = (n, d = "") => { const i = argv.indexOf(`--${n}`); return i >= 0 ? (argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : "1") : d; };
const DB_PATH = arg("db", "data/rafeeq.db");
const ENV_PATH = arg("env", ".env");
const DRY = argv.includes("--dry");
const RECHECK = argv.includes("--recheck");
const REQUIRE_FULL = argv.includes("--require-full");
const NO_HIDE = argv.includes("--no-hide");
const APPLY = argv.includes("--apply-pending");
const EXCEPT = new Set(arg("except").split(",").map((x) => x.trim()).filter(Boolean));
const UNIT = arg("unit");
const LIMIT = Number(arg("limit", "0")) || 0;
const MAX_CALLS = Number(arg("max-calls", "0")) || 0;
const TYPES = arg("types", "questions,study_cards,lesson_summaries").split(",").map((s) => s.trim()).filter(Boolean);
const MODELS = (arg("models", "gemini-3.5-flash-lite,gemini-3.1-flash-lite")).split(",").map((s) => s.trim()).filter(Boolean);
const ORIGIN = "audit";
const nowIso = () => new Date().toISOString();

const db = new DatabaseSync(DB_PATH);
db.exec("PRAGMA busy_timeout = 30000; PRAGMA foreign_keys = ON;");
db.exec(`
  CREATE TABLE IF NOT EXISTS content_quarantine (
    id TEXT PRIMARY KEY, child_id TEXT NOT NULL DEFAULT '', item_type TEXT NOT NULL, item_id TEXT NOT NULL,
    folder_id TEXT NOT NULL DEFAULT '', row_json TEXT NOT NULL, reason TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '',
    origin TEXT NOT NULL DEFAULT 'auto', created_at TEXT NOT NULL, restored_at TEXT
  );
  CREATE TABLE IF NOT EXISTS verify_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT, child_id TEXT NOT NULL DEFAULT '', item_type TEXT NOT NULL DEFAULT '',
    item_id TEXT NOT NULL DEFAULT '', action TEXT NOT NULL, from_folder TEXT NOT NULL DEFAULT '', to_folder TEXT NOT NULL DEFAULT '',
    reason TEXT NOT NULL DEFAULT '', snippet TEXT NOT NULL DEFAULT '', origin TEXT NOT NULL DEFAULT 'auto', created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS factcheck_findings (
    item_type TEXT NOT NULL, item_id TEXT NOT NULL, detail TEXT NOT NULL, line TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL, PRIMARY KEY (item_type, item_id)
  );
  CREATE TABLE IF NOT EXISTS factcheck_done (
    item_type TEXT NOT NULL, item_id TEXT NOT NULL, verdict TEXT NOT NULL DEFAULT 'ok',
    origin TEXT NOT NULL DEFAULT 'auto', checked_at TEXT NOT NULL, PRIMARY KEY (item_type, item_id)
  );
`);

function setting(k) { try { const r = db.prepare("SELECT value FROM app_settings WHERE key = ?").get(k); return r ? String(r.value) : ""; } catch { return ""; } }
function parseKeys(raw) { return [...new Set((raw || "").split(/[\r\n,;]+/).map((s) => s.trim()).filter(Boolean))]; }
function loadEnv(p) {
  const out = {};
  try {
    for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
      const t = line.trim(); if (!t || t.startsWith("#")) continue;
      const i = t.indexOf("="); if (i <= 0) continue;
      let v = t.slice(i + 1); if (/^(".*"|'.*')$/.test(v)) v = v.slice(1, -1);
      out[t.slice(0, i).trim()] = v;
    }
  } catch { /* none */ }
  return out;
}
const env = loadEnv(ENV_PATH);
const keys = [...new Set([...parseKeys(setting("gemini_api_keys")), ...parseKeys(setting("gemini_api_key")), ...parseKeys(env.GEMINI_API_KEYS), ...parseKeys(env.GEMINI_API_KEY)])];

// ---------- folders
const folders = new Map(db.prepare("SELECT id,parent_id,child_id,name,kind,grade_level FROM folders").all().map((f) => [f.id, f]));
const kids = new Map();
for (const f of folders.values()) if (f.parent_id) kids.set(f.parent_id, [...(kids.get(f.parent_id) || []), f.id]);
const tree = (id) => [id, ...(kids.get(id) || []).flatMap(tree)];
function locate(folderId) {
  let f = folders.get(folderId), prev;
  for (let i = 0; f && i < 12; i++) { if (f.kind === "subject") return { subject: f, unit: prev || f }; prev = f; f = folders.get(f.parent_id); }
  return {};
}
db.exec("CREATE TABLE IF NOT EXISTS book_pages (book_key TEXT NOT NULL, page INTEGER NOT NULL, text TEXT NOT NULL, method TEXT NOT NULL DEFAULT 'ocr', book_id TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, PRIMARY KEY (book_key, page))");
const pageStmt = db.prepare("SELECT page, text FROM book_pages WHERE book_key = ? AND page BETWEEN ? AND ? ORDER BY page");
const srcByFolder = new Map();
for (const s of db.prepare("SELECT folder_id, source_name, summary_text FROM lesson_sources ORDER BY created_at").all()) {
  srcByFolder.set(s.folder_id, [...(srcByFolder.get(s.folder_id) || []), { source_name: s.source_name, summary_text: String(s.summary_text || "") }]);
}
const unitTexts = (unitId, subjectId) =>
  buildUnitTexts((unitId === subjectId ? [subjectId] : [...tree(unitId), subjectId]).flatMap((id) => srcByFolder.get(id) || []), (k, a, b) => pageStmt.all(k, a, b));
const scope = UNIT ? new Set(tree(UNIT)) : null;
const done = new Set(RECHECK ? [] : db.prepare("SELECT item_type || '|' || item_id AS k FROM factcheck_done").all().map((r) => r.k));

// ---------- items
const items = [];
for (const t of TYPES) {
  if (t === "lesson_summaries") {
    for (const r of db.prepare("SELECT folder_id, content_json FROM lesson_summaries").all()) {
      if (scope && !scope.has(r.folder_id)) continue;
      if (done.has(`${t}|${r.folder_id}`)) continue;
      let claims = [];
      try { claims = summaryClaims(JSON.parse(r.content_json)); } catch { continue; }
      if (!claims.length) continue;
      const pages = db.prepare("SELECT source_page p FROM questions WHERE folder_id = ? AND source_page > 0 UNION ALL SELECT source_page FROM study_cards WHERE folder_id = ? AND source_page > 0").all(r.folder_id, r.folder_id).map((x) => Number(x.p));
      items.push({ t, id: r.folder_id, folderId: r.folder_id, pages, lines: claims });
    }
  } else if (t === "questions" || t === "study_cards") {
    for (const r of db.prepare(`SELECT * FROM ${t}`).all()) {
      if (scope && !scope.has(r.folder_id)) continue;
      if (done.has(`${t}|${r.id}`)) continue;
      const p = Number(r.source_page);
      items.push({ t, id: r.id, folderId: r.folder_id, pages: p > 0 ? [p] : [], lines: [factItemText(t, r)] });
    }
  }
}
const picked = LIMIT ? items.slice(0, LIMIT) : items;

// ---------- batches per unit
const groups = new Map();
for (const it of picked) {
  const loc = locate(it.folderId);
  if (!loc.subject) continue;
  const g = groups.get(loc.unit.id) || { subject: loc.subject, unit: loc.unit, items: [] };
  g.items.push(it);
  groups.set(loc.unit.id, g);
}
const batches = [];
let noText = 0, skippedUncovered = 0;
for (const g of groups.values()) {
  const ut = unitTexts(g.unit.id, g.subject.id);
  const texts = ut.texts;
  const eligible = REQUIRE_FULL ? g.items.filter((it) => it.pages.length > 0 && it.pages.every((p) => ut.pageSet.has(p) || ut.pageSet.has(p - 1) || ut.pageSet.has(p + 1))) : g.items;
  skippedUncovered += g.items.length - eligible.length;
  for (const cur of batchByPageSpan(eligible)) {
    const pageText = selectPageText(texts, cur.flatMap((x) => x.pages));
    if (pageText.length < FACT_MIN_PAGE_CHARS) noText += cur.length;
    else batches.push({ g, items: cur, pageText });
  }
}
const byType = picked.reduce((m, it) => ((m[it.t] = (m[it.t] || 0) + 1), m), {});
const inChars = batches.reduce((s, b) => s + b.pageText.length + b.items.reduce((x, it) => x + it.lines.join("\n").length, 0) + 900, 0);
console.log(JSON.stringify({ items: picked.length, byType, units: groups.size, requests: batches.length, itemsWithoutPageText: noText, skippedUncovered, approxInputTokens: Math.round(inChars / 3.2), keys: keys.length, models: MODELS, dry: DRY }));
if (DRY) process.exit(0);
if (!keys.length) { console.error("no Gemini keys configured"); process.exit(2); }

// ---------- model call (REST, flash-lite only, key rotation; 429 -> next key/model)
let keyCursor = 0;
async function callModel(prompt) {
  let saw429 = false, lastErr = "";
  for (const model of MODELS) {
    for (let k = 0; k < keys.length; k++) {
      const key = keys[(keyCursor + k) % keys.length];
      try {
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": key },
          body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { temperature: 0, responseMimeType: "application/json", responseSchema: FACT_RESPONSE_SCHEMA } }),
          signal: AbortSignal.timeout(90000),
        });
        if (res.status === 429) { saw429 = true; continue; }
        if (!res.ok) { lastErr = `HTTP ${res.status}`; if (res.status === 404) break; continue; }
        const j = await res.json();
        keyCursor = (keyCursor + k + 1) % keys.length;
        return { text: j?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "", model };
      } catch (e) { lastErr = e?.name || "network"; }
    }
  }
  const err = new Error(saw429 ? "quota" : lastErr || "failed");
  err.quota = saw429;
  throw err;
}

function quarantine(it, detail) {
  const pk = it.t === "lesson_summaries" ? "folder_id" : "id";
  const row = db.prepare(`SELECT * FROM ${it.t} WHERE ${pk} = ?`).get(it.id);
  if (!row) return false;
  const f = folders.get(String(row.folder_id));
  db.prepare(`INSERT INTO content_quarantine (id,child_id,item_type,item_id,folder_id,row_json,reason,detail,origin,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)`)
    .run(`cq-${crypto.randomUUID().slice(0, 12)}`, f?.child_id || "", it.t, it.id, String(row.folder_id), JSON.stringify(row), "fact_wrong", detail.slice(0, 300), ORIGIN, nowIso());
  db.prepare(`DELETE FROM ${it.t} WHERE ${pk} = ?`).run(it.id);
  db.prepare(`INSERT INTO verify_log (child_id,item_type,item_id,action,from_folder,to_folder,reason,snippet,origin,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)`)
    .run(f?.child_id || "", it.t, it.id, "quarantined", String(row.folder_id), "", detail.slice(0, 300), it.lines[0].slice(0, 160), ORIGIN, nowIso());
  return true;
}

if (APPLY) {
  let applied = 0, rejected = 0;
  for (const f of db.prepare("SELECT * FROM factcheck_findings WHERE status = 'pending'").all()) {
    if (EXCEPT.has(f.item_id)) { db.prepare("UPDATE factcheck_findings SET status='rejected' WHERE item_type=? AND item_id=?").run(f.item_type, f.item_id); rejected++; continue; }
    if (quarantine({ t: f.item_type, id: f.item_id, lines: [f.line] }, f.detail)) applied++;
    db.prepare("UPDATE factcheck_findings SET status='applied' WHERE item_type=? AND item_id=?").run(f.item_type, f.item_id);
  }
  console.log(JSON.stringify({ applied, rejected }));
  process.exit(0);
}
const stats = { calls: 0, checked: 0, contradicted: 0, unsupported: 0, failedBatches: 0, stoppedOnQuota: false };
const findings = [];
const markDone = db.prepare("INSERT INTO factcheck_done (item_type,item_id,verdict,origin,checked_at) VALUES (?,?,?,?,?) ON CONFLICT(item_type,item_id) DO UPDATE SET verdict=excluded.verdict, origin=excluded.origin, checked_at=excluded.checked_at");
for (const b of batches) {
  if (MAX_CALLS && stats.calls >= MAX_CALLS) break;
  const lines = [], owner = [];
  b.items.forEach((it, bi) => it.lines.forEach((l) => { lines.push(l); owner.push(bi); }));
  const prompt = buildFactPrompt({ subjectName: b.g.subject.name, gradeLevel: b.g.subject.grade_level, pageText: b.pageText, items: lines });
  let verdicts;
  try {
    const { text } = await callModel(prompt);
    stats.calls++;
    verdicts = parseFactVerdicts(text, lines.length, b.pageText);
  } catch (e) {
    if (e.quota) { stats.stoppedOnQuota = true; break; }
    stats.failedBatches++;
    continue;
  }
  const per = new Map();
  for (const v of verdicts) per.set(owner[v.i], [...(per.get(owner[v.i]) || []), v]);
  b.items.forEach((it, bi) => {
    stats.checked++;
    const vs = per.get(bi) || [];
    const bad = vs.filter((v) => v.verdict === "contradicted");
    markDone.run(it.t, it.id, bad.length ? "contradicted" : vs.length ? "unsupported" : "ok", ORIGIN, nowIso());
    if (bad.length) {
      const detail = it.t === "lesson_summaries"
        ? `${bad.length} معلومة مخالفة للكتاب: ${bad.map((v) => `«${lines[v.i].slice(0, 60)}» ${factDetail(v)}`).join(" | ")}`
        : factDetail(bad[0]);
      if (NO_HIDE) {
        db.prepare("INSERT INTO factcheck_findings (item_type,item_id,detail,line,status,created_at) VALUES (?,?,?,?,'pending',?) ON CONFLICT(item_type,item_id) DO UPDATE SET detail=excluded.detail, line=excluded.line, status='pending'").run(it.t, it.id, detail, lines[bad[0].i].slice(0, 400), nowIso());
        stats.contradicted++; findings.push({ type: it.t, id: it.id, item: lines[bad[0].i].slice(0, 140), why: detail.slice(0, 160) });
      } else if (quarantine(it, detail)) { stats.contradicted++; findings.push({ type: it.t, id: it.id, item: lines[bad[0].i].slice(0, 140), why: detail.slice(0, 160) }); }
      return;
    }
    for (const v of vs) {
      const f = folders.get(it.folderId);
      db.prepare(`INSERT INTO verify_log (child_id,item_type,item_id,action,from_folder,to_folder,reason,snippet,origin,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)`)
        .run(f?.child_id || "", it.t, it.id, "fact_unsupported", it.folderId, "", factDetail(v), (lines[v.i] || "").slice(0, 160), ORIGIN, nowIso());
      stats.unsupported++;
    }
  });
}
console.log(JSON.stringify({ ...stats, remainingRequests: batches.length - stats.calls - stats.failedBatches }));
for (const f of findings) console.log("CONTRADICTED", JSON.stringify(f));
