// API test for the book-page fact check + camera page upload.
// Run against a fresh server started with RAFEEQ_AI_MOCK=1, RAFEEQ_VERIFY_DELAY_MS=300 and DATABASE_PATH=$DB.
import { DatabaseSync } from "node:sqlite";
const BASE = process.env.BASE || "http://127.0.0.1:3071";
const DB = process.env.DB || "/tmp/fc-test/rafeeq.db";
function merge(prev, res) {
  const m = new Map();
  for (const p of (prev || "").split(";").map((s) => s.trim()).filter(Boolean)) { const i = p.indexOf("="); if (i > 0) m.set(p.slice(0, i), p.slice(i + 1)); }
  for (const c of res.headers.getSetCookie?.() || []) { const kv = c.split(";")[0]; const i = kv.indexOf("="); if (i > 0) m.set(kv.slice(0, i), kv.slice(i + 1)); }
  return [...m.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
}
async function req(path, { method = "GET", cookie = "", json, form } = {}) {
  const headers = {}; if (cookie) headers.Cookie = cookie;
  let body; if (json !== undefined) { headers["Content-Type"] = "application/json"; body = JSON.stringify(json); }
  if (form) body = form;
  const res = await fetch(BASE + path, { method, headers, body });
  const text = await res.text(); let data = null; try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text.slice(0, 200) }; }
  return { status: res.status, data, cookie: merge(cookie, res) };
}
let pass = 0, total = 0;
function ok(name, cond, extra = "") { total++; if (cond) pass++; console.log(`${cond ? "PASS" : "FAIL"}  ${name}${extra ? " — " + extra : ""}`); if (!cond) process.exitCode = 1; }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const setup = await req("/api/auth/parent", { method: "POST", json: { action: "setup", newPin: "1234" } });
const pc = setup.cookie;
async function mk(name, username, gen) {
  const r = await req("/api/children", { method: "POST", cookie: pc, json: { name, grade_level: "الصف الثاني الاعدادي", username, password: "pass1234", createStarterFolders: false } });
  await req(`/api/children/${r.data.child.id}`, { method: "PATCH", cookie: pc, json: { can_add_sources: true, can_generate_ai: gen } });
  const login = await req("/api/auth/student", { method: "POST", json: { username, password: "pass1234" } });
  return { id: r.data.child.id, cookie: login.cookie };
}
const a = await mk("طالب1", "stu1", true);
const b = await mk("طالب2", "stu2", false);
const db = new DatabaseSync(DB);
db.exec("PRAGMA busy_timeout = 10000;");
const lib = "lib:m2";
const now = new Date().toISOString();
const F = (id, parent, name, kind, subj) => db.prepare("INSERT INTO folders (id,parent_id,child_id,name,kind,subject_type,grade_level,sort_order,created_at) VALUES (?,?,?,?,?,?,?,0,?)").run(id, parent, lib, name, kind, subj, "الصف الثاني الاعدادي", now);
F("t-sub", null, "الدراسات الاجتماعية", "subject", "social");
F("t-u1", "t-sub", "الوحدة الأولى: الحضارة الإغريقية", "unit", "social");
F("t-l1", "t-u1", "الدرس الأول: المدن اليونانية", "unit", "social");
F("t-u2", "t-sub", "الوحدة الثانية: الرومان", "unit", "social");
const page = "فيليب الثاني المقدوني هو الذي وحد معظم المدن اليونانية تحت حكمه بعد انتصاره في معركة خايرونيا سنة 338 ق.م، ثم خلفه ابنه الإسكندر الأكبر الذي نشر الحضارة الهللينستية في الشرق. ";
db.prepare("INSERT INTO lesson_sources (id,folder_id,source_name,source_type,summary_text,created_at) VALUES (?,?,?,?,?,?)").run("s-u1", "t-u1", "كتاب الدراسات (ص 20-22)", "pdf", `(ص 20-21): ${page.repeat(2)}\n(ص 22): ${page}`, now);

// 1) generation -> auto verify -> fact check
let r = await req("/api/questions", { method: "POST", cookie: pc, json: { folder_id: "t-l1", questions: [
  { question_type: "mcq", prompt: "من الذي وحد معظم المدن اليونانية؟ [[fact]]", options: ["الإسكندر", "فيليب الثاني"], correct_answer: "الإسكندر", source_page: 21 },
  { question_type: "mcq", prompt: "من خلف فيليب الثاني؟", options: ["الإسكندر", "قيصر"], correct_answer: "الإسكندر", source_page: 21 },
  { question_type: "true_false", prompt: "الإسكندر بنى سور الصين [[unsupported]]", options: ["صح", "خطأ"], correct_answer: "خطأ", source_page: 22 },
] } });
ok("questions saved", r.status === 201, String(r.status));
const qWrong = r.data.questions[0].id, qOk = r.data.questions[1].id, qUns = r.data.questions[2].id;
r = await req("/api/cards", { method: "POST", cookie: pc, json: { folder_id: "t-l1", cards: [{ front: "معركة خايرونيا", back: "سنة 338 ق.م", source_page: 21 }, { front: "مين وحد المدن اليونانية؟ [[fact]]", back: "الإسكندر", source_page: 20 }] } });
ok("cards saved", r.status === 201, JSON.stringify(r.data).slice(0, 120));
const cWrong = r.data?.cards?.[1]?.id;
// summary with one contradicted claim, queued like the summary route does
db.prepare("INSERT INTO lesson_summaries (folder_id, content_json, model, source_chars, generated_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?)").run("t-l1", JSON.stringify({ kind: "social", idea: "توحيد المدن اليونانية", rules: [{ name: "الموحد", statement: "الإسكندر وحد المدن [[fact]]" }], examples: [], mistakes: [], check: [] }), "mock", 100, "test", now, now);
db.prepare("INSERT INTO factcheck_queue (item_type,item_id,attempts,enqueued_at,not_before) VALUES ('lesson_summaries','t-l1',0,?, '')").run(now);

let qrows = [];
for (let i = 0; i < 40; i++) {
  await sleep(500);
  qrows = db.prepare("SELECT item_type,item_id,reason,detail FROM content_quarantine WHERE reason='fact_wrong'").all();
  if (qrows.length >= 3) break;
}
ok("contradicted question quarantined automatically", qrows.some((x) => x.item_id === qWrong));
ok("contradicted card quarantined", qrows.some((x) => x.item_id === cWrong));
ok("contradicted summary quarantined", qrows.some((x) => x.item_type === "lesson_summaries" && x.item_id === "t-l1"));
ok("correct question kept", Boolean(db.prepare("SELECT 1 FROM questions WHERE id=?").get(qOk)));
ok("unsupported question kept but logged", Boolean(db.prepare("SELECT 1 FROM questions WHERE id=?").get(qUns)) && Boolean(db.prepare("SELECT 1 FROM verify_log WHERE item_id=? AND action='fact_unsupported'").get(qUns)));
ok("checked items recorded", db.prepare("SELECT COUNT(*) n FROM factcheck_done").get().n >= 5);
ok("queue drained", db.prepare("SELECT COUNT(*) n FROM factcheck_queue").get().n === 0);

r = await req(`/api/verify/report?childId=${a.id}`, { cookie: pc });
ok("report shows fact_wrong count", r.status === 200 && r.data.report.counts.fact_wrong >= 3, JSON.stringify(r.data?.report?.counts));
ok("report lists summary quarantine", r.data.report.quarantine.some((q) => q.item_type === "lesson_summaries" && q.reason === "fact_wrong" && q.snippet.includes("ملخص")));
const sq = r.data.report.quarantine.find((q) => q.item_type === "lesson_summaries");
r = await req("/api/verify/restore", { method: "POST", cookie: pc, json: { id: sq.id } });
ok("summary restore works", r.status === 200 && Boolean(db.prepare("SELECT 1 FROM lesson_summaries WHERE folder_id='t-l1'").get()), JSON.stringify(r.data));

// 2) camera upload
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const camForm = () => { const f = new FormData(); f.append("candidates", JSON.stringify(["t-u1", "t-l1", "t-u2"])); f.append("files", new Blob([png], { type: "image/png" }), "p1.png"); f.append("files", new Blob([png], { type: "image/png" }), "p2.png"); return f; };
r = await req("/api/camera/scan", { method: "POST", form: camForm() });
ok("camera scan logged out -> 401", r.status === 401, String(r.status));
r = await req("/api/camera/scan", { method: "POST", cookie: a.cookie, form: camForm() });
ok("camera scan OCR + suggestion", r.status === 200 && r.data.pages.length === 2 && r.data.suggestion?.folder_id === "t-l1" && r.data.page_start === 20 && r.data.page_end === 21, JSON.stringify(r.data).slice(0, 200));
const f2 = new FormData(); f2.append("candidates", JSON.stringify(["t-l1"])); f2.append("files", new Blob(["x"], { type: "text/plain" }), "a.txt");
ok("camera rejects non-images", (await req("/api/camera/scan", { method: "POST", cookie: a.cookie, form: f2 })).status === 400);
const text = r.data.pages.map((p) => `(ص ${p.page_number}): ${p.text}`).join("\n\n");
r = await req("/api/sources", { method: "POST", cookie: a.cookie, json: { folder_id: "t-l1", source_name: "صفحات مصوّرة (ص 20-21)", source_type: "image", summary_text: text } });
ok("student saves photographed pages as source", r.status === 201, JSON.stringify(r.data).slice(0, 160));
const srcId = r.data.source.id;
const row = db.prepare("SELECT s.source_type, s.uploaded_by, f.child_id FROM lesson_sources s JOIN folders f ON f.id=s.folder_id WHERE s.id=?").get(srcId);
ok("source lives in shared grade library", row.child_id === lib && row.source_type === "image" && row.uploaded_by === a.id);
r = await req("/api/folders/t-l1", { cookie: b.cookie });
ok("classmate sees the photographed source", r.status === 200 && (r.data.sources || []).some((s) => s.id === srcId));
r = await req(`/api/sources/${srcId}/generate`, { method: "POST", cookie: b.cookie });
ok("classmate without AI permission cannot generate", r.status === 403, String(r.status));
r = await req(`/api/sources/${srcId}/generate`, { method: "POST", cookie: a.cookie });
ok("student generates from photographed pages", r.status === 200 && r.data.cards + r.data.questions > 0, JSON.stringify(r.data));
let left = 1;
for (let i = 0; i < 30 && left; i++) { await sleep(500); left = db.prepare("SELECT COUNT(*) n FROM factcheck_queue").get().n; }
ok("generated items went through the fact check", left === 0 && db.prepare("SELECT COUNT(*) n FROM factcheck_done").get().n >= 7);
console.log(`\n${pass}/${total} passed`);
