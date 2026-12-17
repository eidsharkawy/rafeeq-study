import { getDb } from "./db";
import { dayKey } from "./dates";
import { addDays, type DayActivity } from "./sibling-competition-core";

/**
 * Shared competition activity reader (sibling competition + family
 * challenge). Counts ANSWERED items only, from every real source:
 * practice sessions (incl. mock exams / daily review / parent quizzes),
 * completed daily challenges (recounted from the stored answers, so an
 * empty or partial submit never inflates the total and a timeout-zeroed
 * times challenge still counts the answers actually given), times-tables
 * tests, finished homework, word sprint, and the activity log below for
 * KG activities and 3D-game answers (which have no dated answered/correct
 * record of their own).
 */

export const COMPETITION_ACTIVITY_DDL = `
  CREATE TABLE IF NOT EXISTS competition_activity_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    child_id TEXT NOT NULL,
    source TEXT NOT NULL,
    answered REAL NOT NULL DEFAULT 0,
    correct REAL NOT NULL DEFAULT 0,
    ref TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_comp_activity_child ON competition_activity_log(child_id, created_at);
`;

let schemaReady = false;
export function ensureCompetitionActivitySchema() {
  if (schemaReady) return;
  const d = getDb();
  d.exec(COMPETITION_ACTIVITY_DDL);
  // Homework finish time (updated_at moves with later annotation autosaves).
  try {
    const cols = d.prepare("PRAGMA table_info(homework_sessions)").all() as Array<{ name: string }>;
    if (cols.length && !cols.some((c) => c.name === "finished_at")) {
      d.exec("ALTER TABLE homework_sessions ADD COLUMN finished_at TEXT");
    }
    if (cols.length) {
      d.exec(
        "UPDATE homework_sessions SET finished_at = updated_at WHERE status = 'done' AND (finished_at IS NULL OR finished_at = '')"
      );
    }
  } catch {
    /* homework table may not exist yet on a brand-new DB */
  }
  backfillActivityLogOnce();
  schemaReady = true;
}

/** Answered/correct credited for one KG activity play, by stars earned. */
export function kgActivityCredit(stars: number): { answered: number; correct: number } {
  return { answered: 5, correct: stars >= 3 ? 5 : stars === 2 ? 4 : 3 };
}

/**
 * One-time historical backfill for KG plays and 3D-game correct answers
 * recorded before the log existed. KG: kg_progress keeps first/last play
 * dates and a play count, so one play lands on the completion day and the
 * rest on the last-play day. Game3D: each historical xp_event is one
 * correct answer (wrong answers were not recorded then). Runs only while
 * the log is empty, so it can never double-count.
 */
function backfillActivityLogOnce() {
  const d = getDb();
  try {
    const existing = d.prepare("SELECT COUNT(*) AS n FROM competition_activity_log").get() as { n: number };
    if (Number(existing.n || 0) > 0) return;
    const insert = d.prepare(
      "INSERT INTO competition_activity_log (child_id, source, answered, correct, ref, created_at) VALUES (?, ?, ?, ?, ?, ?)"
    );
    let inserted = 0;
    const kgTables = d
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'kg_progress'")
      .get() as { name: string } | undefined;
    if (kgTables) {
      const rows = d
        .prepare(
          "SELECT child_id, unit_id, activity, plays, stars, completed_at, updated_at FROM kg_progress WHERE activity != '__unit__' AND completed_at IS NOT NULL"
        )
        .all() as Array<{
        child_id: string;
        unit_id: string;
        activity: string;
        plays: number;
        stars: number;
        completed_at: string;
        updated_at: string;
      }>;
      for (const r of rows) {
        const plays = Math.max(1, Number(r.plays || 1));
        const credit = kgActivityCredit(Number(r.stars || 0));
        const ref = `${r.unit_id}:${r.activity}`;
        if (dayKey(Date.parse(r.completed_at)) === dayKey(Date.parse(r.updated_at)) || plays === 1) {
          insert.run(r.child_id, "kg", credit.answered * plays, credit.correct * plays, ref, r.completed_at);
        } else {
          insert.run(r.child_id, "kg", credit.answered, credit.correct, ref, r.completed_at);
          insert.run(
            r.child_id,
            "kg",
            credit.answered * (plays - 1),
            credit.correct * (plays - 1),
            ref,
            r.updated_at
          );
        }
        inserted++;
      }
    }
    const game3d = d
      .prepare("SELECT child_id, ref, created_at FROM xp_events WHERE kind = 'game3d'")
      .all() as Array<{ child_id: string; ref: string; created_at: string }>;
    for (const r of game3d) {
      insert.run(r.child_id, "game3d", 1, 1, String(r.ref || ""), r.created_at);
      inserted++;
    }
    void inserted;
  } catch {
    /* backfill must never break reading the competition */
  }
}

/** Record one KG / Game3D answer batch for the competition. */
export function recordCompetitionActivity(
  childId: string,
  source: "kg" | "game3d",
  answered: number,
  correct: number,
  ref = ""
) {
  if (!childId || answered <= 0) return;
  ensureCompetitionActivitySchema();
  getDb()
    .prepare(
      "INSERT INTO competition_activity_log (child_id, source, answered, correct, ref, created_at) VALUES (?, ?, ?, ?, ?, ?)"
    )
    .run(
      childId,
      source,
      answered,
      Math.min(answered, Math.max(0, correct)),
      ref.slice(0, 80),
      new Date().toISOString()
    );
}

function tableExists(name: string): boolean {
  const row = getDb()
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?")
    .get(name) as { name: string } | undefined;
  return Boolean(row);
}

/** Recount a completed challenge from its stored answers (answered only). */
export function recountChallenge(
  kind: string,
  answersJson: string,
  storedScore: number,
  storedTotal: number
): { answered: number; correct: number } {
  let arr: unknown[] = [];
  try {
    const parsed = JSON.parse(answersJson || "[]") as unknown;
    if (Array.isArray(parsed)) arr = parsed;
  } catch {
    arr = [];
  }
  if (!arr.length) {
    // No stored answers: a zero score means nothing was answered.
    return storedScore > 0
      ? { answered: Math.max(0, storedTotal), correct: Math.max(0, storedScore) }
      : { answered: 0, correct: 0 };
  }
  if (kind === "times") {
    const answered = arr.filter((x) => {
      const g = (x as { given?: unknown })?.given;
      return g !== null && g !== undefined && g !== "";
    });
    const correct = answered.filter(
      (x) => Number((x as { given?: unknown }).given) === Number((x as { answer?: unknown }).answer)
    ).length;
    return { answered: answered.length, correct };
  }
  const answered = arr.filter((x) => String((x as { given?: unknown })?.given ?? "").trim() !== "");
  const correct = answered.filter((x) => Boolean((x as { ok?: unknown }).ok)).length;
  return { answered: answered.length, correct };
}

/** Real activity buckets per Riyadh day for one child over a day range. */
export function competitionActivityFor(childId: string, fromDay: string, toDay: string): DayActivity[] {
  ensureCompetitionActivitySchema();
  const d = getDb();
  const fromIso = `${addDays(fromDay, -1)}T00:00:00.000Z`;
  const toIso = `${addDays(toDay, 2)}T00:00:00.000Z`;
  const buckets = new Map<string, DayActivity>();
  const add = (iso: string, answered: number, correct: number) => {
    if (!iso || answered <= 0) return;
    const day = dayKey(Date.parse(iso));
    if (day < fromDay || day > toDay) return;
    const cur = buckets.get(day) || { day, answered: 0, correct: 0, sets: 0 };
    cur.answered += answered;
    cur.correct += Math.min(answered, Math.max(0, correct));
    cur.sets += 1;
    buckets.set(day, cur);
  };

  for (const s of d
    .prepare(
      "SELECT score, total, created_at FROM practice_sessions WHERE child_id = ? AND total > 0 AND created_at >= ? AND created_at < ?"
    )
    .all(childId, fromIso, toIso) as Array<{ score: number; total: number; created_at: string }>) {
    add(s.created_at, s.total, s.score);
  }

  if (tableExists("challenge_entries")) {
    for (const c of d
      .prepare(
        `SELECT c.score, c.total, c.completed_at, c.answers_json, f.kind
           FROM challenge_entries c JOIN family_challenges f ON f.id = c.challenge_id
          WHERE c.child_id = ? AND c.completed_at IS NOT NULL AND c.completed_at >= ? AND c.completed_at < ?`
      )
      .all(childId, fromIso, toIso) as Array<{
      score: number;
      total: number;
      completed_at: string;
      answers_json: string;
      kind: string;
    }>) {
      const r = recountChallenge(c.kind, c.answers_json, c.score, c.total);
      add(c.completed_at, r.answered, r.correct);
    }
  }

  if (tableExists("tt_tests")) {
    for (const t of d
      .prepare(
        "SELECT correct, total, created_at FROM tt_tests WHERE child_id = ? AND total > 0 AND created_at >= ? AND created_at < ?"
      )
      .all(childId, fromIso, toIso) as Array<{ correct: number; total: number; created_at: string }>) {
      add(t.created_at, t.total, t.correct);
    }
  }

  if (tableExists("homework_sessions")) {
    for (const h of d
      .prepare(
        `SELECT score, total, COALESCE(finished_at, updated_at) AS done_at
           FROM homework_sessions
          WHERE child_id = ? AND status = 'done' AND total > 0
            AND COALESCE(finished_at, updated_at) >= ? AND COALESCE(finished_at, updated_at) < ?`
      )
      .all(childId, fromIso, toIso) as Array<{ score: number; total: number; done_at: string }>) {
      // Homework score is a percent (partial answers earn half credit).
      add(h.done_at, h.total, (Math.max(0, Math.min(100, h.score || 0)) / 100) * h.total);
    }
  }

  if (tableExists("word_sprint_sessions")) {
    for (const s of d
      .prepare(
        "SELECT score, answered, finished_at FROM word_sprint_sessions WHERE child_id = ? AND finished_at IS NOT NULL AND answered > 0 AND finished_at >= ? AND finished_at < ?"
      )
      .all(childId, fromIso, toIso) as Array<{ score: number; answered: number; finished_at: string }>) {
      add(s.finished_at, s.answered, s.score);
    }
  }

  for (const r of d
    .prepare(
      "SELECT answered, correct, created_at FROM competition_activity_log WHERE child_id = ? AND answered > 0 AND created_at >= ? AND created_at < ?"
    )
    .all(childId, fromIso, toIso) as Array<{ answered: number; correct: number; created_at: string }>) {
    add(r.created_at, r.answered, r.correct);
  }

  // Listening XP per day (bonus only; xp_events.day is the Riyadh day).
  if (tableExists("xp_events")) {
    for (const r of d
      .prepare(
        "SELECT day, COALESCE(SUM(xp), 0) AS xp FROM xp_events WHERE child_id = ? AND kind = 'summary-audio' AND day >= ? AND day <= ? GROUP BY day"
      )
      .all(childId, fromDay, toDay) as Array<{ day: string; xp: number }>) {
      if (!(r.xp > 0)) continue;
      const cur = buckets.get(r.day) || { day: r.day, answered: 0, correct: 0, sets: 0, listeningXp: 0 };
      cur.listeningXp = (cur.listeningXp || 0) + Number(r.xp);
      buckets.set(r.day, cur);
    }
  }

  return [...buckets.values()];
}
