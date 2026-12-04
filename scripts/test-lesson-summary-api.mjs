// API test for lesson summaries. Run against a server started with RAFEEQ_AI_MOCK=1 and DATABASE_PATH=$DB.
import { DatabaseSync } from "node:sqlite";
const BASE = process.env.BASE || "http://127.0.0.1:3061";
const DB = process.env.DB || "/tmp/summ-test/rafeeq.db";
function merge(prev, res) {
  const m = new Map();
  for (const p of (prev || "").split(";").map((s) => s.trim()).filter(Boolean)) { const i = p.indexOf("="); if (i > 0) m.set(p.slice(0, i), p.slice(i + 1)); }
  for (const c of res.headers.getSetCookie?.() || []) { const kv = c.split(";")[0]; const i = kv.indexOf("="); if (i > 0) m.set(kv.slice(0, i), kv.slice(i + 1)); }
  return [...m.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
}
async function req(path, { method = "GET", cookie = "", json } = {}) {
  const headers = {}; if (cookie) headers.Cookie = cookie;
  let body; if (json !== undefined) { headers["Content-Type"] = "application/json"; body = JSON.stringify(json); }
  const res = await fetch(BASE + path, { method, headers, body });
  const text = await res.text(); let data = null; try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text.slice(0, 200) }; }
  return { status: res.status, data, cookie: merge(cookie, res) };
}
let pass = 0, total = 0;
function ok(name, cond, extra = "") { total++; if (cond) pass++; console.log(`${cond ? "PASS" : "FAIL"}  ${name}${extra ? " — " + extra : ""}`); if (!cond) process.exitCode = 1; }

const setup = await req("/api/auth/parent", { method: "POST", json: { action: "setup", newPin: "1234" } });
const pc = setup.cookie;
async function mk(name, grade, username) {
  const r = await req("/api/children", { method: "POST", cookie: pc, json: { name, grade_level: grade, username, password: "pass1234", createStarterFolders: false } });
  const login = await req("/api/auth/student", { method: "POST", json: { username, password: "pass1234" } });
  return { id: r.data.child.id, cookie: login.cookie, name };
}
const hz = await mk("حازم", "الصف الثاني الاعدادي", "hazem");
const ot = await mk("مصعب", "الصف الثاني الاعدادي", "other");
const db = new DatabaseSync(DB);
const now = new Date().toISOString();
const F = (id, parent, child, name, kind, subj) => db.prepare("INSERT INTO folders (id,parent_id,child_id,name,kind,subject_type,grade_level,sort_order,created_at) VALUES (?,?,?,?,?,?,?,0,?)").run(id, parent, child, name, kind, subj, "الصف الثاني الاعدادي", now);
F("t-sub", null, hz.id, "الرياضيات", "subject", "math");
F("t-unit", "t-sub", hz.id, "الوحدة 1", "unit", "math");
F("t-lesson", "t-unit", hz.id, "الدرس الرابع: قوانين الجذور", "unit", "math");
F("t-empty", "t-unit", hz.id, "درس فاضي", "unit", "math");
F("t-sci", null, hz.id, "علوم", "unit", "science");
F("t-rsub", null, hz.id, "التربية الدينية الإسلامية", "subject", "arabic");
F("t-runit", "t-rsub", hz.id, "الوحدة الأولى", "unit", "arabic");
F("t-rlesson", "t-runit", hz.id, "الدرس الثاني: سورة الانفطار", "unit", "arabic");
F("t-asub", null, hz.id, "اللغة العربية", "subject", "arabic");
F("t-alesson", "t-asub", hz.id, "الدرس الأول: كل منا له حلم", "unit", "arabic");
F("t-esub", null, hz.id, "English Primary 4", "subject", "english");
F("t-eunit", "t-esub", hz.id, "Unit 1: The Five Senses", "unit", "english");
F("t-sthin", "t-esub", hz.id, "Unit 9: thin", "unit", "science");
const long = "الجذر التربيعي لعدد هو عدد إذا ضربناه في نفسه أعطانا العدد الأصلي ".repeat(4);
for (let i = 0; i < 4; i++) db.prepare("INSERT INTO study_cards (id,folder_id,front,back,source_page,created_at) VALUES (?,?,?,?,?,?)").run("c" + i, "t-lesson", `سؤال ${i}`, long, 30 + i, now);
db.prepare("INSERT INTO lesson_sources (id,folder_id,source_name,source_type,summary_text,created_at) VALUES (?,?,?,?,?,?)").run("s1", "t-unit", "book", "pdf", "(ص 28-32): " + long + "\n(ص 33-40): " + long + "\n(ص 90-99): بعيد عن الدرس", now);

const longAr = "الإيمان بالرسل هو الركن الرابع من أركان الإيمان وهو أن نصدق بأن الله أرسل رسلا لهدايتنا ".repeat(7);
for (const lid of ["t-rlesson", "t-alesson", "t-eunit"]) for (let i = 0; i < 4; i++) db.prepare("INSERT INTO study_cards (id,folder_id,front,back,source_page,created_at) VALUES (?,?,?,?,?,?)").run(`x${lid}${i}`, lid, `سؤال ${i}`, longAr, 10 + i, now);
for (const w of ["eye", "ear", "nose"]) db.prepare("INSERT INTO vocab_words (id,folder_id,word,meaning_ar,example_en,created_at) VALUES (?,?,?,?,?,?)").run(`w-${w}`, "t-eunit", w, "عضو", `I use my ${w}.`, now);
db.prepare("INSERT INTO study_cards (id,folder_id,front,back,source_page,created_at) VALUES (?,?,?,?,?,?)").run("xthin", "t-sthin", "س", "ج قصير", 3, now);

const g = (c, id) => req(`/api/folders/${id}/summary`, { cookie: c });
const p = (c, id) => req(`/api/folders/${id}/summary`, { method: "POST", cookie: c });

ok("logged out GET 401", (await req("/api/folders/t-lesson/summary")).status === 401);
let r = await g(pc, "t-lesson");
ok("parent sees supported, no summary yet", r.status === 200 && r.data.supported && r.data.summary === null && r.data.canGenerate === true && r.data.canRegenerate === true, JSON.stringify(r.data));
r = await g(hz.cookie, "t-lesson");
ok("student without permission: cannot generate", r.data.canGenerate === false && r.data.canRegenerate === false);
ok("student without permission POST 403", (await p(hz.cookie, "t-lesson")).status === 403);
ok("other student cannot read someone else's folder", (await g(ot.cookie, "t-lesson")).status === 403);
r = await g(pc, "t-sub");
ok("subject-level folder not supported", r.data.supported === false);
ok("subject-level POST 400", (await p(pc, "t-sub")).status === 400);
r = await g(pc, "t-sci");
ok("a science lesson folder is supported now", r.data.supported === true && r.data.summary === null, JSON.stringify(r.data));
ok("science lesson without content: 400 (not enough material)", (await p(pc, "t-sci")).status === 400);
ok("thin non-math lesson rejected (needs more material than math)", (await p(pc, "t-sthin")).status === 400);
ok("thin lesson rejected (400)", (await p(pc, "t-empty")).status === 400);
ok("DELETE needs parent session", (await req("/api/folders/t-lesson/summary", { method: "DELETE", cookie: hz.cookie })).status === 401);

// other subjects: kind is resolved from subject type / subject folder name and saved with the content
for (const [fid, kind] of [["t-rlesson", "religion"], ["t-alesson", "arabic"], ["t-eunit", "english"]]) {
  r = await p(pc, fid);
  const c = r.data.summary?.content;
  ok(`${kind} lesson generates with kind=${kind} and key words`, r.status === 200 && c?.kind === kind && c.vocab?.length >= 1 && c.examples.length >= 1 && c.check.length >= 3, `${r.status} ${JSON.stringify(c?.kind)}`);
}
r = await g(hz.cookie, "t-rlesson");
ok("student can read a non-math summary", r.status === 200 && r.data.summary?.content?.kind === "religion");

r = await p(pc, "t-lesson");
ok("parent generates", r.status === 200 && r.data.summary?.content?.examples?.length >= 2 && r.data.summary.content.check.length >= 3, String(r.status));
const row = db.prepare("SELECT generated_by, source_chars, model FROM lesson_summaries WHERE folder_id='t-lesson'").get();
ok("row saved with generator + model", row && row.generated_by.startsWith("parent:") && row.source_chars > 200 && row.model === "mock", JSON.stringify(row));
r = await g(hz.cookie, "t-lesson");
ok("student reads the summary", r.status === 200 && r.data.summary && r.data.canGenerate === false);

// student with generate permission
await req(`/api/children/${hz.id}`, { method: "PATCH", cookie: pc, json: { can_generate_ai: true } });
r = await g(hz.cookie, "t-lesson");
ok("permitted student cannot regenerate existing", r.data.canGenerate === false && r.data.canRegenerate === false);
ok("permitted student POST on existing 403", (await p(hz.cookie, "t-lesson")).status === 403);
db.prepare("DELETE FROM lesson_summaries WHERE folder_id='t-lesson'").run();
r = await g(hz.cookie, "t-lesson");
ok("permitted student may generate when none exists", r.data.canGenerate === true && r.data.canRegenerate === false);
r = await p(hz.cookie, "t-lesson");
ok("permitted student generates", r.status === 200 && r.data.summary);
const row2 = db.prepare("SELECT generated_by FROM lesson_summaries WHERE folder_id='t-lesson'").get();
ok("generated_by records the student", row2.generated_by === `student:${hz.id}`, row2.generated_by);

// student rate limit: 12 per hour shared with other generations
db.prepare("DELETE FROM lesson_summaries WHERE folder_id='t-lesson'").run();
let limited = 0;
for (let i = 0; i < 14; i++) { const x = await p(hz.cookie, "t-lesson"); if (x.status === 429) limited++; db.prepare("DELETE FROM lesson_summaries WHERE folder_id='t-lesson'").run(); }
ok("student hourly rate limit kicks in (429)", limited >= 1, `limited=${limited}`);

// parent regenerate + delete
r = await p(pc, "t-lesson");
ok("parent regenerates", r.status === 200);
r = await p(pc, "t-lesson");
ok("parent regenerates over existing", r.status === 200);
r = await req("/api/folders/t-lesson/summary", { method: "DELETE", cookie: pc });
ok("parent deletes", r.status === 200 && (await g(pc, "t-lesson")).data.summary === null);
// cards/questions untouched
ok("cards untouched", db.prepare("SELECT COUNT(*) n FROM study_cards WHERE folder_id='t-lesson'").get().n === 4);
// cascade
await p(pc, "t-lesson");
db.prepare("PRAGMA foreign_keys = ON").run();
db.prepare("DELETE FROM folders WHERE id='t-lesson'").run();
ok("summary removed with its folder (cascade)", db.prepare("SELECT COUNT(*) n FROM lesson_summaries WHERE folder_id='t-lesson'").get().n === 0);
db.close();
console.log(`${pass}/${total} passed`);
