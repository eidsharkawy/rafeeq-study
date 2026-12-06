#!/usr/bin/env node
/**
 * Bulk generator for lesson summaries (all subjects). Runs ON the server next to the live DB and uses the
 * app's own Gemini configuration in place (keys are read in-process and never printed).
 *
 *   node --experimental-strip-types generate-lesson-summaries.mjs --db data/rafeeq.db --env .env \
 *        --child child-default [--dry] [--only fld-xxx[,fld-yyy]] [--exclude fld-subject[,..]] \
 *        [--subjects english,science,...] [--force] [--limit N]
 *   node ... --db data/rafeeq.db --copy-from ch-4b858222 --copy-to ch-39551847
 *
 * - Only the strong model is used. On 429/503 it waits and retries (several rounds over all keys).
 * - Never touches cards or questions; it only reads them and writes lesson_summaries.
 * - --exclude takes subject (or any) folder ids whose whole subtree is skipped.
 */
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import {
  buildLessonContext,
  buildSummaryPrompt,
  findUngroundedQuotes,
  LESSON_SUMMARIES_DDL,
  minContextChars,
  isUnitEligibleForSummary,
  normalizeSummary,
  parseSourceChunks,
  pickSourceChunks,
  resolveSummaryKind,
  SUMMARY_RESPONSE_SCHEMA,
  summaryArithmeticErrors,
} from "../src/lib/lesson-summary-core.ts";
import { gradeLibraryId } from "../src/lib/grades.ts";

const argv = process.argv.slice(2);
const arg = (n, d = "") => { const i = argv.indexOf(`--${n}`); return i >= 0 ? (argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : "1") : d; };
const DB_PATH = arg("db", "data/rafeeq.db");
const ENV_PATH = arg("env", ".env");
const DRY = argv.includes("--dry");
const FORCE = argv.includes("--force");
const LIMIT = Number(arg("limit", "0")) || 0;
const ONLY = new Set(arg("only").split(",").map((x) => x.trim()).filter(Boolean));
const EXCLUDE = new Set(arg("exclude").split(",").map((x) => x.trim()).filter(Boolean));
const SUBJECTS = new Set(arg("subjects").split(",").map((x) => x.trim()).filter(Boolean));
const RETRY_WAITS_S = [15, 30, 45, 60, 90, 120];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
  const load = (child) => { const k = db.prepare("SELECT grade_level FROM children WHERE id = ?").get(child); const own = k ? [child, gradeLibraryId(k.grade_level)] : [child]; const rows = db.prepare(`SELECT * FROM folders WHERE child_id IN (${own.map(() => "?").join(",")})`).all(...own); const byId = new Map(rows.map((r) => [r.id, r])); return { rows, byId }; };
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
console.log(`keys=${keys.length} smart_model=${smart} dry=${DRY}`);

// Content lives in the shared grade library ("lib:..."); --child may be a child id or a library id.
const kidRow = db.prepare("SELECT grade_level FROM children WHERE id = ?").get(child);
const owners = kidRow ? [child, gradeLibraryId(kidRow.grade_level)] : [child];
const all = db.prepare(`SELECT * FROM folders WHERE child_id IN (${owners.map(() => "?").join(",")}) ORDER BY sort_order, name`).all(...owners);
const byId = new Map(all.map((f) => [f.id, f]));
const hasKids = new Set(all.map((f) => f.parent_id).filter(Boolean));
function ancestry(f) { const out = []; const seen = new Set(); let c = f; while (c && !seen.has(c.id)) { seen.add(c.id); out.push(c); c = c.parent_id ? byId.get(c.parent_id) : null; } return out; }
function kindOf(f) {
  const chain = ancestry(f);
  const subject = chain.find((x) => x.kind === "subject");
  return resolveSummaryKind(f.subject_type, subject ? subject.name : f.name);
}
const directCountStmt = db.prepare(`
  SELECT (
    (SELECT COUNT(*) FROM study_cards WHERE folder_id = ?) +
    (SELECT COUNT(*) FROM questions WHERE folder_id = ?) +
    (SELECT COUNT(*) FROM vocab_words WHERE folder_id = ?) +
    (SELECT COUNT(*) FROM lesson_sources WHERE folder_id = ? AND TRIM(COALESCE(summary_text, '')) != '')
  ) AS n
`);
const lessons = all.filter((f) => {
  const directItems = f.kind === "unit" ? (directCountStmt.get(f.id, f.id, f.id, f.id)?.n || 0) : 0;
  if (
    !isUnitEligibleForSummary({
      kind: f.kind,
      subject_type: f.subject_type,
      hasChildren: hasKids.has(f.id),
      directItems,
    })
  ) {
    return false;
  }
  if (ONLY.size && !ONLY.has(f.id)) return false;
  if (ancestry(f).some((x) => EXCLUDE.has(x.id))) return false;
  if (SUBJECTS.size && !SUBJECTS.has(kindOf(f))) return false;
  return true;
});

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
  const vocab = db.prepare("SELECT word, meaning_ar, example_en FROM vocab_words WHERE folder_id = ? ORDER BY COALESCE(source_page, 999999), created_at").all(f.id);
  const text = buildLessonContext({ cards, questions: qs, chunks: pickSourceChunks(chunks, min, max), vocab });
  return { text, cards: cards.length, qs: qs.length, words: vocab.length, range: min == null ? "-" : `${min}-${max}` };
}

class Quota extends Error {}
/** One strong-model call. 429/503/network errors are retried in rounds (waiting between rounds); never another model. */
async function callGemini(prompt) {
  let lastErr = "";
  for (let round = 0; round <= RETRY_WAITS_S.length; round++) {
    let transient = false;
    for (const key of keys) {
      let res;
      try {
        res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(smart)}:generateContent`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": key },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.3, responseMimeType: "application/json", responseSchema: SUMMARY_RESPONSE_SCHEMA },
          }),
          signal: AbortSignal.timeout(150000),
        });
      } catch (e) { lastErr = `${e?.name || "network"}`; transient = true; continue; }
      if (process.env.SUMM_DEBUG && !res.ok) console.error(`  ${smart} -> HTTP ${res.status}`);
      if (res.status === 429 || res.status === 503 || res.status === 500 || res.status === 504) { lastErr = `HTTP ${res.status}`; transient = true; continue; }
      if (!res.ok) { lastErr = `HTTP ${res.status}`; continue; }
      const j = await res.json().catch(() => null);
      const text = j?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
      if (text) return { text, model: smart };
      lastErr = "empty"; transient = true;
    }
    if (!transient || round === RETRY_WAITS_S.length) break;
    const wait = RETRY_WAITS_S[round];
    console.log(`  wait ${wait}s (${lastErr}) round ${round + 1}`);
    await sleep(wait * 1000);
  }
  throw new Quota(`strong model unavailable (${lastErr})`);
}

async function generateOne(f, ctx, kind) {
  let reason = "", note = "";
  for (let attempt = 1; attempt <= 2; attempt++) {
    calls++;
    const r = await callGemini(buildSummaryPrompt({ title: f.name, gradeLevel: f.grade_level, contextText: ctx.text, kind }) + note);
    let parsed = null; try { parsed = JSON.parse(r.text); } catch { reason = "bad json"; continue; }
    const c = normalizeSummary(parsed, kind);
    if (!c) { reason = "incomplete summary"; continue; }
    const errs = summaryArithmeticErrors(c);
    if (errs.length) { reason = `arithmetic: ${errs.slice(0, 2).join(" ; ")}`; console.log(`RETRY_ARITH ${f.name}: ${reason}`); continue; }
    if (kind === "religion") {
      const bad = findUngroundedQuotes(c, ctx.text);
      if (bad.length) {
        reason = `quotes not in material: ${bad.slice(0, 2).join(" | ")}`;
        console.log(`RETRY_QUOTES ${f.name}: ${reason}`);
        note = `\n\nتنبيه مهم: الاقتباسات التالية في إجابتك السابقة غير موجودة في محتوى الدرس فلا تذكرها، ولا تذكر أي آية أو حديث غير مكتوب في المحتوى حرفياً:\n${bad.map((q) => `- ${q}`).join("\n")}`;
        continue;
      }
    }
    return { content: c, model: r.model };
  }
  throw new Error(reason || "failed");
}

let done = 0, skipped = 0, failed = 0, calls = 0, consecutiveDeferred = 0;
const deferred = [];
const saveSummary = (f, content, model, chars) => {
  const now = new Date().toISOString();
  db.prepare(`INSERT INTO lesson_summaries (folder_id, content_json, model, source_chars, generated_by, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(folder_id) DO UPDATE SET content_json=excluded.content_json, model=excluded.model, source_chars=excluded.source_chars, generated_by=excluded.generated_by, updated_at=excluded.updated_at`)
    .run(f.id, JSON.stringify(content), model, chars, "script:allsum", now, now);
};
console.log(`lessons=${lessons.length}`);

async function runOne(f, isRetry) {
  const kind = kindOf(f);
  const ctx = contextFor(f);
  const tag = `${f.id} | ${kind} | ${f.name} | cards=${ctx.cards} q=${ctx.qs} words=${ctx.words} pages=${ctx.range} ctx=${ctx.text.length}`;
  const existing = db.prepare("SELECT 1 FROM lesson_summaries WHERE folder_id = ?").get(f.id);
  if (existing && !FORCE) { skipped++; console.log(`SKIP_EXISTS ${tag}`); return "skip"; }
  if (ctx.text.length < minContextChars(kind)) { skipped++; console.log(`SKIP_THIN ${tag}`); return "skip"; }
  if (DRY) { console.log(`DRY ${tag}`); return "dry"; }
  try {
    const { content, model } = await generateOne(f, ctx, kind);
    saveSummary(f, content, model, ctx.text.length);
    done++; consecutiveDeferred = 0;
    console.log(`OK ${tag} model=${model} vocab=${(content.vocab || []).length} examples=${content.examples.length} rules=${content.rules.length} check=${content.check.length}`);
    return "ok";
  } catch (e) {
    const msg = String(e?.message || e);
    console.log(`${isRetry ? "FAIL" : "DEFER"} ${tag} :: ${msg}`);
    if (!isRetry) deferred.push(f);
    else failed++;
    consecutiveDeferred++;
    return "fail";
  }
}

for (const f of lessons) {
  if (LIMIT && done >= LIMIT) break;
  await runOne(f, false);
  if (consecutiveDeferred >= 6) { console.log("STOP_SIX_CONSECUTIVE_FAILURES"); break; }
}
if (deferred.length && consecutiveDeferred < 6) {
  console.log(`RETRY_PASS deferred=${deferred.length}`);
  for (const f of deferred) await runOne(f, true);
}
console.log(`SUMMARY done=${done} skipped=${skipped} failed=${failed} calls=${calls}`);
