#!/usr/bin/env node
/**
 * OCR of scanned book pages with Gemini flash (vision). Runs ON the server next to the live DB; keys are read
 * in-process from the app settings and never printed. Resumable: output is written after every request.
 *
 *   node scripts/ocr-book-pages.mjs --db data/rafeeq.db --env .env --dir /opt/rafeeq-tools/factcheck/img \
 *        --out /opt/rafeeq-tools/factcheck/ocr [--batch 6] [--max-calls 80] [--slug <book>] [--models gemini-3.5-flash,gemini-3.5-flash-lite]
 *
 * <dir>/<slug>/<page>.jpg  ->  <out>/<slug>.json  { "<page>": "text", ... }
 * Stops cleanly when every key/model answers 429 (prints how many pages remain).
 */
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

const argv = process.argv.slice(2);
const arg = (n, d = "") => { const i = argv.indexOf(`--${n}`); return i >= 0 ? (argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : "1") : d; };
const DB_PATH = arg("db", "data/rafeeq.db"), ENV_PATH = arg("env", ".env");
const DIR = arg("dir"), OUT = arg("out");
const BATCH = Number(arg("batch", "6")) || 6;
const MAX_CALLS = Number(arg("max-calls", "0")) || 0;
const ONLY = arg("slug");
const MODELS = arg("models", "gemini-3.5-flash,gemini-3.5-flash-lite").split(",").map((s) => s.trim()).filter(Boolean);
if (!DIR || !OUT) { console.error("--dir and --out required"); process.exit(2); }
fs.mkdirSync(OUT, { recursive: true });

const db = new DatabaseSync(DB_PATH, { readOnly: true });
const setting = (k) => { try { const r = db.prepare("SELECT value FROM app_settings WHERE key = ?").get(k); return r ? String(r.value) : ""; } catch { return ""; } };
const parseKeys = (raw) => [...new Set((raw || "").split(/[\r\n,;]+/).map((s) => s.trim()).filter(Boolean))];
function loadEnv(p) { const o = {}; try { for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) { const t = line.trim(); if (!t || t.startsWith("#")) continue; const i = t.indexOf("="); if (i <= 0) continue; let v = t.slice(i + 1); if (/^(".*"|'.*')$/.test(v)) v = v.slice(1, -1); o[t.slice(0, i).trim()] = v; } } catch {} return o; }
const env = loadEnv(ENV_PATH);
const keys = [...new Set([...parseKeys(setting("gemini_api_keys")), ...parseKeys(setting("gemini_api_key")), ...parseKeys(env.GEMINI_API_KEYS), ...parseKeys(env.GEMINI_API_KEY)])];
if (!keys.length) { console.error("no Gemini keys"); process.exit(2); }

const SCHEMA = { type: "OBJECT", properties: { pages: { type: "ARRAY", items: { type: "OBJECT", properties: { n: { type: "INTEGER" }, text: { type: "STRING" } }, required: ["n", "text"] } } }, required: ["pages"] };
let cursor = Math.floor(Math.random() * keys.length);
let stopped = false;
async function call(parts) {
  let saw429 = false, last = "";
  for (const model of MODELS) {
    for (let k = 0; k < keys.length; k++) {
      const key = keys[(cursor + k) % keys.length];
      try {
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
          method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": key },
          body: JSON.stringify({ contents: [{ role: "user", parts }], generationConfig: { temperature: 0, responseMimeType: "application/json", responseSchema: SCHEMA } }),
          signal: AbortSignal.timeout(150000),
        });
        if (res.status === 429) { saw429 = true; continue; }
        if (!res.ok) { last = `HTTP ${res.status}`; continue; }
        const j = await res.json();
        cursor = (cursor + k + 1) % keys.length;
        return { text: j?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "", model };
      } catch (e) { last = e?.name || "network"; }
    }
  }
  const err = new Error(saw429 ? "quota" : last || "failed"); err.quota = saw429; throw err;
}

let calls = 0, done = 0, failed = 0, remaining = 0;
const perModel = {};
for (const slug of fs.readdirSync(DIR).sort()) {
  if (ONLY && slug !== ONLY) continue;
  const outFile = path.join(OUT, `${slug}.json`);
  const have = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, "utf8")) : {};
  const pages = fs.readdirSync(path.join(DIR, slug)).filter((f) => f.endsWith(".jpg")).map((f) => Number(f.replace(".jpg", ""))).filter((n) => !have[n]).sort((a, b) => a - b);
  if (stopped) { remaining += pages.length; continue; }
  for (let i = 0; i < pages.length; i += BATCH) {
    if (stopped || (MAX_CALLS && calls >= MAX_CALLS)) { remaining += pages.length - i; break; }
    const group = pages.slice(i, i + BATCH);
    const parts = [];
    for (const p of group) {
      parts.push({ text: `الصفحة رقم ${p}:` });
      parts.push({ inlineData: { mimeType: "image/jpeg", data: fs.readFileSync(path.join(DIR, slug, `${p}.jpg`)).toString("base64") } });
    }
    parts.push({ text: `دي صور صفحات مصوّرة من كتاب مدرسي، مع رقم كل صفحة قبلها. لكل صفحة انسخ النص المطبوع كما هو بالضبط بنفس اللغة (عناوين، فقرات، تعريفات، أسئلة، جداول كسطور، خرائط/رسومات تجاهلها أو اذكر عنوانها فقط). لا تلخص ولا تصحح ولا تضيف. تجاهل العلامات المائية وروابط تيليجرام. رجّع في pages عنصراً لكل صفحة: n = الرقم الذي كتبته قبل الصورة، text = النص.` });
    try {
      const { text, model } = await call(parts);
      calls++; perModel[model] = (perModel[model] || 0) + 1;
      const got = (JSON.parse(text).pages || []);
      for (const g of got) if (group.includes(Number(g.n)) && String(g.text || "").trim()) { have[Number(g.n)] = String(g.text).trim(); done++; }
      fs.writeFileSync(outFile, JSON.stringify(have));
    } catch (e) {
      if (e.quota) { stopped = true; remaining += pages.length - i; break; }
      failed += group.length;
    }
  }
}
console.log(JSON.stringify({ calls, pagesOcrd: done, failedPages: failed, remainingPages: remaining, stoppedOnQuota: stopped, perModel }));
