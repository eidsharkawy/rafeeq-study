#!/usr/bin/env node
/**
 * One-off bulk generator for lesson summaries. Runs ON the server next to the live DB and uses the
 * app's own Gemini configuration in place (keys are read in-process and never printed).
 *
 *   node --experimental-strip-types generate-math-summaries.mjs --db data/rafeeq.db --env .env \
 *        --child ch-4b858222 [--dry] [--only fld-xxx] [--force] [--limit N]
 *   node ... --db data/rafeeq.db --copy-from ch-4b858222 --copy-to ch-39551847
 *
 * Never touches cards or questions; it only reads them and writes lesson_summaries.
 */
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import {
  buildLessonContext,
  buildSummaryPrompt,
  LESSON_SUMMARIES_DDL,
  normalizeSummary,
  parseSourceChunks,
  pickSourceChunks,
  SUMMARY_RESPONSE_SCHEMA,
  summaryArithmeticErrors,
} from "../src/lib/lesson-summary-core.ts";

const argv = process.argv.slice(2);
const arg = (n, d = "") => { const i = argv.indexOf(`--${n}`); return i >= 0 ? (argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : "1") : d; };
const DB_PATH = arg("db", "data/rafeeq.db");
const ENV_PATH = arg("env", ".env");
const DRY = argv.includes("--dry");
const FORCE = argv.includes("--force");
const LIMIT = Number(arg("limit", "0")) || 0;
const ONLY = arg("only");
const FALLBACK_MODELS = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.5-flash"];

const db = new DatabaseSync(DB_PATH);
db.exec("PRAGMA busy_timeout = 30000; PRAGMA foreign_keys = ON;");
db.exec(LESSON_SUMMARIES_DDL);

function setting(k) { const r = db.prepare("SELECT value FROM app_settings WHERE key = ?").get(k); return r ? String(r.value) : ""; }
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
  } catch { /* no env file */ }
  return out;
}

// ---------- copy mode ----------
function pathOf(f, byId) { const names = []; let c = f; while (c) { names.unshift(`${c.kind}:${c.name}`); c = c.parent_id ? byId.get(c.parent_id) : null; } return names.join(" / "); }
if (argv.includes("--copy-from")) {
  const from = arg("copy-from"), to = arg("copy-to");
  const load = (child) => { const rows = db.prepare("SELECT * FROM folders WHERE child_id = ?").all(child); const byId = new Map(rows.map((r) => [r.id, r])); return { rows, byId }; };
  const A = load(from), B = load(to);
  const target = new Map(); for (const r of B.rows) target.set(pathOf(r, B.byId), r.id);
  let copied = 0, skipped = 0, missing = 0;
  for (const r of A.rows) {
    const s = db.prepare("SELECT * FROM lesson_summaries WHERE folder_id = ?").get(r.id);
    if (!s) continue;
    const tid = target.get(pathOf(r, A.byId));
    if (!tid) { missing++; console.log(`NO_MATCH ${r.name}`); continue; }
    const had = db.prepare("SELECT 1 FROM lesson_summaries WHERE folder_id = ?").get(tid);
    if (had && !FORCE) { skipped++; continue; }
    db.prepare(`INSERT INTO lesson_summaries (folder_id, content_json, model, source_chars, generated_by, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(folder_id) DO UPDATE SET content_json=excluded.content_json, model=excluded.model, source_chars=excluded.source_chars, generated_by=excluded.generated_by, updated_at=excluded.updated_at`)
      .run(tid, s.content_json, s.model, s.source_chars, `copy:${from}`, s.created_at, new Date().toISOString());
    copied++;
  }
  console.log(`COPY_DONE copied=${copied} skipped_existing=${skipped} no_match=${missing}`);
  process.exit(missing ? 2 : 0);
}

// ---------- generate mode ----------
const child = arg("child");
if (!child) { console.error("--child required"); process.exit(1); }
const env = loadEnv(ENV_PATH);
const keys = [...new Set([...parseKeys(setting("gemini_api_keys")), ...parseKeys(setting("gemini_api_key")), ...parseKeys(env.GEMINI_API_KEYS), ...parseKeys(env.GEMINI_API_KEY)])];
const smart = setting("gemini_smart_model").trim() || (env.GEMINI_SMART_MODEL || "").trim() || "gemini-4-hydrogen";
const models = [smart, ...FALLBACK_MODELS.filter((m) => m !== smart)];
console.log(`keys=${keys.length} smart_model=${smart} dry=${DRY}`);

const folders = db.prepare("SELECT * FROM folders WHERE child_id = ? AND subject_type = 'math' AND kind = 'unit' ORDER BY sort_order, name").all(child);
const hasKids = new Set(folders.map((f) => f.parent_id).filter(Boolean));
const byId = new Map(db.prepare("SELECT * FROM folders WHERE child_id = ?").all(child).map((f) => [f.id, f]));
const lessons = folders.filter((f) => !hasKids.has(f.id) && (!ONLY || f.id === ONLY));

function sourcesFor(f) {
  const out = []; const seen = new Set(); let c = f;
  while (c && !seen.has(c.id)) { seen.add(c.id); for (const s of db.prepare("SELECT summary_text FROM lesson_sources WHERE folder_id = ?").all(c.id)) out.push(s.summary_text || ""); c = c.parent_id ? byId.get(c.parent_id) : null; }
  return out;
}
function contextFor(f) {
  const cards = db.prepare("SELECT front, back, source_page FROM study_cards WHERE folder_id = ? ORDER BY COALESCE(source_page, 999999), created_at").all(f.id);
  const qs = db.prepare("SELECT prompt, correct_answer, explanation_ar, source_page FROM questions WHERE folder_id = ? ORDER BY COALESCE(source_page, 999999), created_at").all(f.id);
  const pages = [...cards, ...qs].map((x) => x.source_page).filter((n) => typeof n === "number" && n > 0);
  const min = pages.length ? Math.min(...pages) : null, max = pages.length ? Math.max(...pages) : null;
  const chunks = sourcesFor(f).flatMap((t) => parseSourceChunks(t));
  const text = buildLessonContext({ cards, questions: qs, chunks: pickSourceChunks(chunks, min, max) });
  return { text, cards: cards.length, qs: qs.length, range: min == null ? "-" : `${min}-${max}` };
}

class Quota extends Error {}
async function callGemini(prompt) {
  let sawQuota = false, lastErr = "";
  for (const model of models) {
    for (const key of keys) {
      let res;
      try {
        res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": key },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.3, responseMimeType: "application/json", responseSchema: SUMMARY_RESPONSE_SCHEMA },
          }),
          signal: AbortSignal.timeout(150000),
        });
      } catch (e) { lastErr = `${model}: ${e?.name || "network"}`; continue; }
      if (process.env.SUMM_DEBUG && !res.ok) console.error(`  ${model} -> HTTP ${res.status}`);
      if (res.status === 429) { sawQuota = true; lastErr = `${model}: 429`; continue; }
      if (res.status === 400 || res.status === 403) { lastErr = `${model}: ${res.status}`; continue; }
      if (res.status === 404) { lastErr = `${model}: 404`; break; }
      if (!res.ok) { lastErr = `${model}: ${res.status}`; continue; }
      const j = await res.json().catch(() => null);
      const text = j?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
      if (text) return { text, model };
      lastErr = `${model}: empty`;
    }
  }
  if (sawQuota) throw new Quota(`quota exhausted (${lastErr})`);
  throw new Error(`gemini failed (${lastErr})`);
}

let done = 0, skipped = 0, failed = 0, calls = 0;
console.log(`lessons=${lessons.length}`);
for (const f of lessons) {
  if (LIMIT && done >= LIMIT) break;
  const ctx = contextFor(f);
  const tag = `${f.id} | ${f.name} | cards=${ctx.cards} q=${ctx.qs} pages=${ctx.range} ctx=${ctx.text.length}`;
  const existing = db.prepare("SELECT 1 FROM lesson_summaries WHERE folder_id = ?").get(f.id);
  if (existing && !FORCE) { skipped++; console.log(`SKIP_EXISTS ${tag}`); continue; }
  if (ctx.text.length < 200) { skipped++; console.log(`SKIP_THIN ${tag}`); continue; }
  if (DRY) { console.log(`DRY ${tag}`); continue; }
  let content = null, model = "", reason = "";
  for (let attempt = 1; attempt <= 2 && !content; attempt++) {
    try {
      calls++;
      const r = await callGemini(buildSummaryPrompt({ title: f.name, gradeLevel: f.grade_level, contextText: ctx.text }));
      let parsed = null; try { parsed = JSON.parse(r.text); } catch { reason = "bad json"; continue; }
      const c = normalizeSummary(parsed);
      if (!c) { reason = "incomplete summary"; continue; }
      const errs = summaryArithmeticErrors(c);
      if (errs.length) { reason = `arithmetic: ${errs.slice(0, 2).join(" ; ")}`; console.log(`RETRY_ARITH ${f.name}: ${reason}`); continue; }
      content = c; model = r.model;
    } catch (e) {
      if (e instanceof Quota) { console.log(`STOP_QUOTA after ${done} done: ${e.message}`); console.log(`SUMMARY done=${done} skipped=${skipped} failed=${failed} calls=${calls}`); process.exit(3); }
      reason = String(e?.message || e);
    }
  }
  if (!content) { failed++; console.log(`FAIL ${tag} :: ${reason}`); if (failed >= 2) { console.log("STOP_TWO_FAILURES"); break; } continue; }
  const now = new Date().toISOString();
  db.prepare(`INSERT INTO lesson_summaries (folder_id, content_json, model, source_chars, generated_by, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(folder_id) DO UPDATE SET content_json=excluded.content_json, model=excluded.model, source_chars=excluded.source_chars, generated_by=excluded.generated_by, updated_at=excluded.updated_at`)
    .run(f.id, JSON.stringify(content), model, ctx.text.length, "script:bulk", now, now);
  done++;
  console.log(`OK ${tag} model=${model} examples=${content.examples.length} rules=${content.rules.length} check=${content.check.length}`);
}
console.log(`SUMMARY done=${done} skipped=${skipped} failed=${failed} calls=${calls}`);
