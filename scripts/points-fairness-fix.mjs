#!/usr/bin/env node
/**
 * One-time historical fairness correction for Rafiq points (2026-12-16).
 *
 * Run ONLY after a verified VACUUM INTO backup. Idempotent via the
 * app_settings marker `points_fairness_fix_20261216`; a second run is a
 * no-op. `--dry-run` reports what would change without writing.
 *
 * What it fixes, counting ANSWERED items only:
 *  - mock exams: total = answered; empty exams lose their practice
 *    session, its stars and its session XP; partial exams keep only the
 *    answered total (report pct/wrong/units recomputed).
 *  - memory-flip / match-pairs sessions: finishing means every pair was
 *    matched, so score = pairs and mistakes widen the total instead of
 *    zeroing the score.
 *  - daily challenges: score/total/points recounted from stored answers
 *    (timeout-zeroed times challenges get their real score back) and any
 *    missing challenge XP granted (never clawed back).
 *  - mistake notebook: entries created only by unanswered exam questions
 *    are removed (with their pending recovery points); other entries have
 *    their wrong_count / lapses reduced by the unanswered count.
 *  - finished homework: XP granted by result, once per homework,
 *    capped at 60/day, dated on the finish day.
 *  - KG / Game3D competition activity log backfilled (same as the app).
 *  - stale sibling-competition week snapshots cleared so history
 *    re-settles under the fair formula.
 *
 * Usage: node scripts/points-fairness-fix.mjs [--dry-run] [db-path]
 */
import { DatabaseSync } from "node:sqlite";

const dryRun = process.argv.includes("--dry-run");
const dbPath =
  process.argv.slice(2).find((a) => !a.startsWith("--")) ||
  process.env.DATABASE_PATH ||
  "data/rafeeq.db";
const MARKER = "points_fairness_fix_20261216";

const db = new DatabaseSync(dbPath, dryRun ? { readOnly: true } : {});
const q = (sql, ...args) => db.prepare(sql).all(...args);
const one = (sql, ...args) => db.prepare(sql).get(...args);
const tableExists = (name) =>
  Boolean(one("SELECT name FROM sqlite_master WHERE type='table' AND name=?", name));
const dayOf = (iso) => new Date(Date.parse(iso) + 3 * 3600e3).toISOString().slice(0, 10);
const report = { dryRun, dbPath };

if (tableExists("app_settings") && one("SELECT value FROM app_settings WHERE key=?", MARKER)) {
  console.log(JSON.stringify({ ...report, alreadyApplied: true }, null, 1));
  process.exit(0);
}

const run = (sql, ...args) => {
  if (!dryRun) db.prepare(sql).run(...args);
};
if (!dryRun) db.exec("BEGIN IMMEDIATE");
try {
  // ---- schema: activity log + homework finished_at -----------------------
  run(`CREATE TABLE IF NOT EXISTS competition_activity_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT, child_id TEXT NOT NULL, source TEXT NOT NULL,
    answered REAL NOT NULL DEFAULT 0, correct REAL NOT NULL DEFAULT 0,
    ref TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL)`);
  run(
    "CREATE INDEX IF NOT EXISTS idx_comp_activity_child ON competition_activity_log(child_id, created_at)"
  );
  let homeworkDoneAt = "updated_at";
  if (tableExists("homework_sessions")) {
    const cols = q("PRAGMA table_info(homework_sessions)").map((c) => c.name);
    if (!cols.includes("finished_at")) run("ALTER TABLE homework_sessions ADD COLUMN finished_at TEXT");
    if (!dryRun || cols.includes("finished_at")) homeworkDoneAt = "COALESCE(finished_at, updated_at)";
    run(
      "UPDATE homework_sessions SET finished_at = updated_at WHERE status='done' AND (finished_at IS NULL OR finished_at='')"
    );
  }

  // ---- KG / Game3D backfill (only while log is empty) --------------------
  report.activityLogBackfill = 0;
  const logCount = tableExists("competition_activity_log")
    ? Number(one("SELECT COUNT(*) AS n FROM competition_activity_log").n || 0)
    : 0;
  if (logCount === 0) {
    const credit = (stars) => ({ answered: 5, correct: stars >= 3 ? 5 : stars === 2 ? 4 : 3 });
    if (tableExists("kg_progress")) {
      for (const r of q(
        "SELECT child_id, unit_id, activity, plays, stars, completed_at, updated_at FROM kg_progress WHERE activity != '__unit__' AND completed_at IS NOT NULL"
      )) {
        const plays = Math.max(1, Number(r.plays || 1));
        const c = credit(Number(r.stars || 0));
        const ref = `${r.unit_id}:${r.activity}`;
        if (dayOf(r.completed_at) === dayOf(r.updated_at) || plays === 1) {
          run(
            "INSERT INTO competition_activity_log (child_id, source, answered, correct, ref, created_at) VALUES (?, 'kg', ?, ?, ?, ?)",
            r.child_id, c.answered * plays, c.correct * plays, ref, r.completed_at
          );
        } else {
          run(
            "INSERT INTO competition_activity_log (child_id, source, answered, correct, ref, created_at) VALUES (?, 'kg', ?, ?, ?, ?)",
            r.child_id, c.answered, c.correct, ref, r.completed_at
          );
          run(
            "INSERT INTO competition_activity_log (child_id, source, answered, correct, ref, created_at) VALUES (?, 'kg', ?, ?, ?, ?)",
            r.child_id, c.answered * (plays - 1), c.correct * (plays - 1), ref, r.updated_at
          );
        }
        report.activityLogBackfill++;
      }
    }
    for (const r of q("SELECT child_id, ref, created_at FROM xp_events WHERE kind='game3d'")) {
      run(
        "INSERT INTO competition_activity_log (child_id, source, answered, correct, ref, created_at) VALUES (?, 'game3d', 1, 1, ?, ?)",
        r.child_id, String(r.ref || ""), r.created_at
      );
      report.activityLogBackfill++;
    }
  }

  // ---- mock exams: answered only -----------------------------------------
  const exams = q(
    "SELECT id, child_id, score, total, answers_json, question_ids_json, unit_ids_json, report_json, finished_at FROM mock_exams WHERE status='done'"
  );
  const sessions = q(
    "SELECT id, child_id, score, total, stars_earned, created_at FROM practice_sessions WHERE mode='mock-exam'"
  );
  const usedSessions = new Set();
  report.mockExams = { total: exams.length, empty: 0, partial: 0, sessionsDeleted: 0, sessionXpRemoved: 0, starsRemoved: 0 };
  const perQuestion = new Map(); // child|qid -> {unans, ans}
  for (const e of exams) {
    let answers = {};
    let order = [];
    try { answers = JSON.parse(e.answers_json || "{}"); } catch { answers = {}; }
    try { order = JSON.parse(e.question_ids_json || "[]"); } catch { order = []; }
    let answered = 0;
    const perUnit = new Map();
    for (const o of order) {
      const given = answers[o.id];
      const isAnswered = given !== undefined && String(given).trim() !== "";
      const key = `${e.child_id}|${o.id}`;
      const rec = perQuestion.get(key) || { unans: 0, ans: 0 };
      if (isAnswered) {
        answered++;
        rec.ans++;
        const u = perUnit.get(o.unit) || { total: 0 };
        u.total++;
        perUnit.set(o.unit, u);
      } else {
        rec.unans++;
      }
      perQuestion.set(key, rec);
    }
    if (answered === 0) report.mockExams.empty++;
    else if (answered < e.total) report.mockExams.partial++;

    // Matching practice session (same child/score/total, seconds apart).
    const match = sessions.find(
      (s) =>
        !usedSessions.has(s.id) &&
        s.child_id === e.child_id &&
        s.score === e.score &&
        s.total === e.total &&
        Math.abs(Date.parse(s.created_at) - Date.parse(e.finished_at)) < 120000
    );
    if (match) {
      usedSessions.add(match.id);
      if (answered === 0) {
        const xp = one(
          "SELECT COALESCE(SUM(xp),0) AS n FROM xp_events WHERE kind='session' AND ref=?",
          match.id
        );
        report.mockExams.sessionXpRemoved += Number(xp.n || 0);
        report.mockExams.starsRemoved += Number(match.stars_earned || 0);
        report.mockExams.sessionsDeleted++;
        run("DELETE FROM xp_events WHERE kind='session' AND ref=?", match.id);
        run("DELETE FROM practice_sessions WHERE id=?", match.id);
      } else if (answered !== match.total) {
        const pct = Math.round((e.score / answered) * 100);
        const stars = e.score <= 0 ? 0 : pct >= 90 ? 15 : pct >= 70 ? 10 : pct >= 40 ? 6 : 3;
        run("UPDATE practice_sessions SET total=?, stars_earned=? WHERE id=?", answered, stars, match.id);
      }
    }

    if (answered !== e.total) {
      let reportJson = e.report_json;
      try {
        const rep = JSON.parse(e.report_json || "{}");
        rep.pct = answered > 0 ? Math.round((e.score / answered) * 100) : 0;
        if (Array.isArray(rep.wrong)) {
          rep.wrong = rep.wrong.filter((w) => String(answers[w.id] ?? "").trim() !== "");
        }
        if (Array.isArray(rep.units)) {
          rep.units = rep.units
            .map((u) => {
              const total = perUnit.get(u.id)?.total || 0;
              const pct = total > 0 ? Math.round((u.correct / total) * 100) : 0;
              return { ...u, total, pct, weak: pct < 70 };
            })
            .filter((u) => u.total > 0);
          rep.weakUnits = rep.units.filter((u) => u.weak).map((u) => ({ id: u.id, name: u.name, pct: u.pct }));
        }
        if (answered === 0) rep.xp = 0;
        reportJson = JSON.stringify(rep);
      } catch { /* keep original report */ }
      run("UPDATE mock_exams SET total=?, report_json=? WHERE id=?", answered, reportJson, e.id);
    }
  }

  // ---- memory / match-pairs sessions --------------------------------------
  report.memoryMatchFixed = 0;
  for (const s of q(
    "SELECT id, score, total FROM practice_sessions WHERE mode IN ('memory-flip','match-pairs')"
  )) {
    const mistakes = Math.max(0, s.total - s.score);
    if (mistakes === 0) continue;
    // Old scoring: score = pairs - mistakes. Finishing matched every pair.
    run(
      "UPDATE practice_sessions SET score=?, total=? WHERE id=?",
      s.total,
      s.total + mistakes,
      s.id
    );
    report.memoryMatchFixed++;
  }

  // ---- daily challenges recount -------------------------------------------
  report.challenges = { updated: 0, xpGranted: 0, xpByChild: {} };
  if (tableExists("challenge_entries")) {
    const entries = q(
      `SELECT c.challenge_id, c.child_id, c.score, c.total, c.points, c.duration_sec, c.completed_at, c.answers_json, f.kind
         FROM challenge_entries c JOIN family_challenges f ON f.id = c.challenge_id
        WHERE c.completed_at IS NOT NULL`
    );
    for (const c of entries) {
      let arr = [];
      try { arr = JSON.parse(c.answers_json || "[]"); } catch { arr = []; }
      if (!Array.isArray(arr) || !arr.length) continue;
      let answered = 0;
      let correct = 0;
      let points = 0;
      if (c.kind === "times") {
        for (const x of arr) {
          if (x.given === null || x.given === undefined || x.given === "") continue;
          answered++;
          if (Number(x.given) === Number(x.answer)) correct++;
        }
        points = correct * 5 + (c.duration_sec <= 100 && correct >= 25 ? 15 : 0);
      } else {
        for (const x of arr) {
          if (String(x.given ?? "").trim() === "") continue;
          answered++;
          if (x.ok) correct++;
        }
        const speed =
          answered > 0 && correct >= Math.ceil(answered * 0.7)
            ? Math.max(0, Math.min(10, Math.round((answered * 20 - c.duration_sec) / (answered * 2))))
            : 0;
        points = correct * 10 + (answered > 0 && answered === arr.length && correct === answered ? 20 : 0) + speed;
      }
      if (answered === c.total && correct === c.score && points === c.points) continue;
      run(
        "UPDATE challenge_entries SET score=?, total=?, points=? WHERE challenge_id=? AND child_id=?",
        correct, answered, points, c.challenge_id, c.child_id
      );
      report.challenges.updated++;
      const desiredXp = answered > 0 ? Math.round(points / 5) : 0;
      const existingXp = Number(
        one(
          "SELECT COALESCE(SUM(xp),0) AS n FROM xp_events WHERE child_id=? AND kind='challenge' AND ref=?",
          c.child_id, c.challenge_id
        ).n || 0
      );
      if (desiredXp > existingXp) {
        const grant = desiredXp - existingXp;
        run(
          "INSERT INTO xp_events (child_id, kind, xp, ref, day, created_at) VALUES (?, 'challenge', ?, ?, ?, ?)",
          c.child_id, grant, c.challenge_id, dayOf(c.completed_at), c.completed_at
        );
        report.challenges.xpGranted += grant;
        report.challenges.xpByChild[c.child_id] =
          (report.challenges.xpByChild[c.child_id] || 0) + grant;
      }
    }
  }

  // ---- mistake notebook ----------------------------------------------------
  report.notebook = { deleted: 0, pendingRemoved: 0, reduced: 0 };
  if (tableExists("mistake_notebook")) {
    const reviews = new Map(
      q("SELECT * FROM item_reviews WHERE item_type='question'").map((r) => [`${r.child_id}|${r.item_id}`, r])
    );
    const pointsRows = tableExists("mistake_points")
      ? new Map(q("SELECT * FROM mistake_points").map((r) => [`${r.child_id}|${r.question_id}`, r]))
      : new Map();
    for (const r of q("SELECT * FROM mistake_notebook")) {
      const key = `${r.child_id}|${r.question_id}`;
      const rec = perQuestion.get(key);
      if (!rec || rec.unans === 0) continue;
      const review = reviews.get(key);
      const deletable =
        r.status === "open" &&
        Number(r.correct_streak || 0) === 0 &&
        rec.ans === 0 &&
        Number(r.wrong_count || 0) <= rec.unans &&
        review &&
        review.last_source === "exam" &&
        Number(review.last_result) === 0;
      if (deletable) {
        report.notebook.deleted++;
        report.notebook.pendingRemoved += Number(pointsRows.get(key)?.pending || 0);
        run("DELETE FROM mistake_notebook WHERE child_id=? AND question_id=?", r.child_id, r.question_id);
        if (tableExists("mistake_points")) {
          run("DELETE FROM mistake_points WHERE child_id=? AND question_id=?", r.child_id, r.question_id);
        }
        run(
          "DELETE FROM item_reviews WHERE child_id=? AND item_type='question' AND item_id=?",
          r.child_id, r.question_id
        );
      } else {
        const newWrong = Math.max(1, Number(r.wrong_count || 0) - rec.unans);
        if (newWrong !== Number(r.wrong_count || 0)) {
          run(
            "UPDATE mistake_notebook SET wrong_count=? WHERE child_id=? AND question_id=?",
            newWrong, r.child_id, r.question_id
          );
          report.notebook.reduced++;
        }
        if (review && Number(review.lapses || 0) > 0) {
          run(
            "UPDATE item_reviews SET lapses=? WHERE child_id=? AND item_type='question' AND item_id=?",
            Math.max(0, Number(review.lapses) - rec.unans), r.child_id, r.question_id
          );
        }
      }
    }
  }

  // ---- homework XP (retroactive, once per homework, 60/day cap) ----------
  report.homeworkXp = { granted: 0, byChild: {} };
  if (tableExists("homework_sessions")) {
    const done = q(
      `SELECT id, child_id, score, total, ${homeworkDoneAt} AS done_at
         FROM homework_sessions WHERE status='done' AND total > 0 ORDER BY done_at ASC`
    );
    const perDay = new Map();
    for (const h of done) {
      const existing = one(
        "SELECT id FROM xp_events WHERE child_id=? AND kind='homework' AND ref=? LIMIT 1",
        h.child_id, h.id
      );
      if (existing) continue;
      const day = dayOf(h.done_at);
      const key = `${h.child_id}|${day}`;
      const usedToday =
        perDay.get(key) ??
        Number(
          one(
            "SELECT COALESCE(SUM(xp),0) AS n FROM xp_events WHERE child_id=? AND kind='homework' AND day=?",
            h.child_id, day
          ).n || 0
        );
      const correctEquiv = (Math.max(0, Math.min(100, h.score || 0)) / 100) * h.total;
      const grant = Math.max(0, Math.min(Math.round(correctEquiv * 2), 60 - usedToday));
      perDay.set(key, usedToday + grant);
      if (grant > 0) {
        run(
          "INSERT INTO xp_events (child_id, kind, xp, ref, day, created_at) VALUES (?, 'homework', ?, ?, ?, ?)",
          h.child_id, grant, h.id, day, h.done_at
        );
        report.homeworkXp.granted += grant;
        report.homeworkXp.byChild[h.child_id] = (report.homeworkXp.byChild[h.child_id] || 0) + grant;
      }
    }
  }

  // ---- stale competition snapshots -----------------------------------------
  if (tableExists("sibling_competition_weeks")) {
    report.snapshotsCleared = Number(
      one("SELECT COUNT(*) AS n FROM sibling_competition_weeks").n || 0
    );
    run("DELETE FROM sibling_competition_weeks");
  }

  if (tableExists("app_settings")) {
    run(
      "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at",
      MARKER, new Date().toISOString(), new Date().toISOString()
    );
  }
  if (!dryRun) db.exec("COMMIT");
} catch (err) {
  if (!dryRun) {
    try { db.exec("ROLLBACK"); } catch { /* ignore */ }
  }
  throw err;
}

console.log(JSON.stringify(report, null, 1));
