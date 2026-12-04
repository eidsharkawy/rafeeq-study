#!/usr/bin/env node
/**
 * Load per-page book text (OCR json from ocr-book-pages.mjs, or text-layer extraction) into book_pages so the
 * fact check can read the full book text of a unit. Additive: creates book_pages if missing and never touches
 * lesson_sources. A slug is a homework_books id; the key is matched to the book name used in source names.
 *
 *   node --experimental-strip-types scripts/load-book-pages.mjs --db data/rafeeq.db --ocr /opt/rafeeq-tools/factcheck/ocr [--method ocr]
 */
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { bookTextKey } from "../src/lib/fact-check-core.ts";

const argv = process.argv.slice(2);
const arg = (n, d = "") => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : d; };
const db = new DatabaseSync(arg("db", "data/rafeeq.db"));
db.exec("PRAGMA busy_timeout = 30000;");
db.exec("CREATE TABLE IF NOT EXISTS book_pages (book_key TEXT NOT NULL, page INTEGER NOT NULL, text TEXT NOT NULL, method TEXT NOT NULL DEFAULT 'ocr', book_id TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, PRIMARY KEY (book_key, page))");
const srcKeys = new Set(db.prepare("SELECT source_name FROM lesson_sources").all().map((s) => bookTextKey(s.source_name)));
const method = arg("method", "ocr");
const ins = db.prepare("INSERT INTO book_pages (book_key,page,text,method,book_id,created_at) VALUES (?,?,?,?,?,?) ON CONFLICT(book_key,page) DO UPDATE SET text=excluded.text, method=excluded.method, book_id=excluded.book_id");
const dir = arg("ocr");
let total = 0;
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".json"))) {
  const slug = f.replace(/\.json$/, "");
  const b = db.prepare("SELECT id,title,original_name FROM homework_books WHERE id = ?").get(slug);
  const cands = b ? [b.title, b.original_name].filter(Boolean).map(bookTextKey) : [bookTextKey(slug)];
  const key = cands.find((k) => srcKeys.has(k)) || cands[0];
  const pages = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
  const now = new Date().toISOString();
  db.exec("BEGIN");
  let n = 0;
  for (const [p, text] of Object.entries(pages)) { if (String(text).trim()) { ins.run(key, Number(p), String(text), method, slug, now); n++; } }
  db.exec("COMMIT");
  total += n;
  console.log(JSON.stringify({ slug, bookMatchesSources: srcKeys.has(key), pages: n }));
}
console.log(JSON.stringify({ totalPages: total }));
