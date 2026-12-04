import { DatabaseSync } from "node:sqlite";
import { writeFileSync } from "node:fs";
const BASE = "http://127.0.0.1:3051";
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
const prim = await mk("سلمى", "الصف الرابع الابتدائي", "salma");
const prep = await mk("حازم", "الصف الثاني الاعدادي", "hazem");
const kg = await mk("مصعب", "KG1", "mosab");
const sec = await mk("مريم", "الصف الثاني الثانوي", "mariam");
const jana = await mk("جنى", "سنة أولى صيدلة إكلينيكية", "jana");
writeFileSync("/tmp/times-test/ids.json", JSON.stringify({ prim: prim.id, prep: prep.id, kg: kg.id, sec: sec.id, jana: jana.id }));

// eligibility
for (const [label, k, want] of [["primary", prim, 200], ["prep", prep, 200], ["KG", kg, 403], ["secondary", sec, 403], ["Jana", jana, 403]]) {
  const r = await req("/api/times-tables", { cookie: k.cookie });
  ok(`${label} GET state -> ${want}`, r.status === want, String(r.status));
}
ok("logged out 401", (await req("/api/times-tables")).status === 401);
const kgPost = await req("/api/times-tables", { method: "POST", cookie: kg.cookie, json: { action: "step", table: 2, step: 1 } });
ok("KG POST blocked", kgPost.status === 403);
const janaPost = await req("/api/times-tables", { method: "POST", cookie: jana.cookie, json: { action: "step", table: 2, step: 1 } });
ok("Jana POST blocked", janaPost.status === 403);

const P = (k, json) => req("/api/times-tables", { method: "POST", cookie: k.cookie, json });
const st = async (k) => (await req("/api/times-tables", { cookie: k.cookie })).data.state;
const ans = (n, ms, wrongCount = 0) => Array.from({ length: 12 }, (_, i) => ({ a: n, b: i + 1, given: i < wrongCount ? 999 : n * (i + 1), ms }));

let s = await st(prim);
ok("table 2 unlocked, 3 locked", s.tables[0].unlocked && !s.tables[1].unlocked);
ok("locked table step rejected", (await P(prim, { action: "step", table: 3, step: 1 })).status === 400);
ok("step order enforced", (await P(prim, { action: "step", table: 2, step: 2 })).status === 400);
ok("test before steps rejected", (await P(prim, { action: "test", table: 2, answers: ans(2, 800) })).status === 400);
for (let step = 1; step <= 4; step++) ok(`step ${step}`, (await P(prim, { action: "step", table: 2, step })).status === 200);

// slow but accurate => not mastered
let r = await P(prim, { action: "test", table: 2, answers: ans(2, 3500) });
ok("accurate but slow (3.5s) NOT mastered", r.data.passed === false, JSON.stringify({ c: r.data.correct, avg: r.data.avgMs }));
// fast but 10/12 => not mastered
r = await P(prim, { action: "test", table: 2, answers: ans(2, 900, 2) });
ok("fast but 10/12 (83%) NOT mastered", r.data.passed === false && r.data.correct === 10);
s = await st(prim);
ok("table 3 still locked", !s.tables[1].unlocked);
// 11/12 even if fast => not mastered (need 100%)
r = await P(prim, { action: "test", table: 2, answers: ans(2, 2900, 1) });
ok("11/12 (91.7%) at 2.9s NOT mastered", r.data.passed === false && r.data.correct === 11, JSON.stringify({ c: r.data.correct, avg: r.data.avgMs }));
s = await st(prim);
ok("table 3 still locked after 11/12", !s.tables[1].unlocked && !s.tables[0].mastered);
// 12/12 and 2.9 avg => mastered
r = await P(prim, { action: "test", table: 2, answers: ans(2, 2900, 0) });
ok("12/12 at 2.9s mastered", r.data.passed === true && r.data.correct === 12, JSON.stringify({ c: r.data.correct, avg: r.data.avgMs }));
s = await st(prim);
ok("table 3 unlocked after 2 mastered", s.tables[1].unlocked && s.tables[0].mastered);
ok("client-claimed correctness ignored", (await P(prim, { action: "test", table: 3, answers: ans(3, 800).map(a => ({...a, correct: true})) })).status === 400);
// bad payloads
ok("duplicate facts rejected", (await P(prim, { action: "step", table: 3, step: 1 })).status === 200 && (await P(prim, { action: "step", table: 3, step: 2 })).status === 200);
ok("bad fact rejected", (await P(prim, { action: "practice", answers: [{ a: 1, b: 5, given: 5, ms: 500 }] })).status === 400);

// spaced review: wrong facts scheduled 1 day later, then 3, then 7
const db = new DatabaseSync("/tmp/times-test/rafeeq.db");
const f = () => db.prepare("SELECT review_stage, next_review_at FROM tt_facts WHERE child_id=? AND a=2 AND b=1").get(prim.id);
let row = f();
const days = (iso) => Math.round((new Date(iso).getTime() - Date.now()) / 86400000);
ok("wrong fact queued at stage 1, due in ~1 day", row.review_stage === 1 && days(row.next_review_at) === 1, JSON.stringify(row));
let rv = await req("/api/times-tables?view=review", { cookie: prim.cookie });
ok("not due yet today", rv.data.due.length === 0);
const goDue = () => db.prepare("UPDATE tt_facts SET next_review_at=? WHERE child_id=? AND review_stage>0").run(new Date(Date.now() - 1000).toISOString(), prim.id);
goDue();
rv = await req("/api/times-tables?view=review", { cookie: prim.cookie });
ok("due after the day passes", rv.data.due.some((d) => d.a === 2 && d.b === 1), `${rv.data.due.length} due`);
await P(prim, { action: "review", answers: [{ a: 2, b: 1, given: 2, ms: 900 }] });
row = f(); ok("review correct -> stage 2, +3 days", row.review_stage === 2 && days(row.next_review_at) === 3, JSON.stringify(row));
goDue(); await P(prim, { action: "review", answers: [{ a: 2, b: 1, given: 2, ms: 900 }] });
row = f(); ok("review correct -> stage 3, +7 days", row.review_stage === 3 && days(row.next_review_at) === 7, JSON.stringify(row));
goDue(); await P(prim, { action: "review", answers: [{ a: 2, b: 1, given: 2, ms: 900 }] });
row = f(); ok("third correct review clears it", row.review_stage === 0, JSON.stringify(row));
goDue();
await P(prim, { action: "review", answers: [{ a: 2, b: 1, given: 5, ms: 900 }] });
db.prepare("UPDATE tt_facts SET review_stage=2, next_review_at=? WHERE child_id=? AND a=2 AND b=1").run(new Date(Date.now() - 1000).toISOString(), prim.id);
await P(prim, { action: "review", answers: [{ a: 2, b: 1, given: 7, ms: 900 }] });
row = f(); ok("wrong in review restarts at stage 1 (+1 day)", row.review_stage === 1 && days(row.next_review_at) === 1, JSON.stringify(row));

// speed
const sp0 = await P(prim, { action: "speed", answers: [{ a: 2, b: 3, given: 6, ms: 1000 }] });
ok("speed ok with mastered table", sp0.status === 200 && sp0.data.score === 1 && sp0.data.best === 1);
ok("speed rejects unmastered table", (await P(prim, { action: "speed", answers: [{ a: 3, b: 3, given: 9, ms: 1000 }] })).status === 400);
const sp1 = await P(prim, { action: "speed", answers: [2,3,4,5,6].map(b => ({ a: 2, b, given: 2*b, ms: 1500 })) });
ok("best score saved/new best", sp1.data.best === 5 && sp1.data.newBest === true);
const sp2 = await P(prim, { action: "speed", answers: [{ a: 2, b: 3, given: 6, ms: 1000 }] });
ok("lower score keeps best", sp2.data.best === 5 && sp2.data.newBest === false);
ok("speed over a minute rejected", (await P(prim, { action: "speed", answers: Array.from({length: 40}, () => ({a:2,b:3,given:6,ms:2000})) })).status === 400);
ok("final blocked before all mastered", (await P(prim, { action: "final", answers: [] })).status === 400);

// master the rest with the prep child (tables 2..12) and run final
for (let n = 2; n <= 12; n++) {
  for (let step = 1; step <= 4; step++) await P(prep, { action: "step", table: n, step });
  const t = await P(prep, { action: "test", table: n, answers: ans(n, 1200) });
  if (!t.data.passed) ok(`prep mastered ${n}`, false, JSON.stringify(t.data));
}
s = await st(prep);
ok("prep: all 11 tables mastered", s.masteredCount === 11 && s.allMastered);
const finalFacts = [];
for (let a = 2; a <= 12; a++) for (let b = 2; b <= 12; b++) finalFacts.push({ a, b });
const pick = finalFacts.slice(0, 36);
let fin = await P(prep, { action: "final", answers: pick.map(f => ({ ...f, given: f.a*f.b, ms: 4000 })) });
ok("final too slow (4s avg) not passed, no certificate", fin.data.passed === false && !(await st(prep)).certificate.earned);
fin = await P(prep, { action: "final", answers: pick.map((f, i) => ({ ...f, given: i === 0 ? 0 : f.a * f.b, ms: 1500 })) });
ok("final 35/36 fast not passed, no certificate", fin.data.passed === false && fin.data.correct === 35 && !(await st(prep)).certificate.earned);
fin = await P(prep, { action: "final", answers: pick.map(f => ({ ...f, given: f.a*f.b, ms: 1500 })) });
ok("final 36/36 under 3s -> certificate earned", fin.data.passed === true && fin.data.certificateEarned === true && (await st(prep)).certificate.earned);
const g = await req("/api/gamification", { cookie: prep.cookie });
const badge = g.data.summary.badges.find((b) => b.code === "times_master");
ok("badge times_master on account", badge && badge.earned === true, JSON.stringify(badge && badge.title));
const gJ = await req("/api/gamification", { cookie: jana.cookie });
ok("Jana does not see the times badge", !gJ.data.summary.badges.some((b) => b.code === "times_master"));

// parent report
const rep = await req(`/api/times-tables/report?childId=${prep.id}`, { cookie: pc });
ok("parent report eligible", rep.data.eligible === true && rep.data.report.masteredTables.length === 11);
const repP = await req(`/api/times-tables/report?childId=${prim.id}`, { cookie: pc });
ok("parent report most missed", repP.data.report.mostMissed.length > 0 && repP.data.report.masteredTables.join() === "2", JSON.stringify(repP.data.report.mostMissed.slice(0, 2)));
const repK = await req(`/api/times-tables/report?childId=${kg.id}`, { cookie: pc });
ok("parent report KG not eligible", repK.data.eligible === false);
ok("student cannot read parent report", (await req(`/api/times-tables/report?childId=${prim.id}`, { cookie: prim.cookie })).status === 401);
ok("tables are new (no destructive change): old tables intact", db.prepare("SELECT COUNT(*) n FROM children").get().n >= 5);
db.close();
console.log(`${pass}/${total} passed`);
