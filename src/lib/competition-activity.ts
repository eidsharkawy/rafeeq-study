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

const OPTIONAL_TABLES = ["challenge_entries", "tt_tests", "homework_sessions", "word_sprint_sessions", "xp_events"] as const;

/** Which optional source tables exist — ONE sqlite_master query per call. */
function existingTables(): Set<string> {
  const rows = getDb()
    .prepare(
      `SELECT name FROM sqlite_master WHERE type = 'table' AND name IN (${OPTIONAL_TABLES.map(() => "?").join(", ")})`
    )
    .all(...OPTIONAL_TABLES) as Array<{ name: string }>;
  return new Set(rows.map((r) => r.name));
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
  return competitionActivityForMany([childId], fromDay, toDay).get(childId) ?? [];
}

interface ActivityRow {
  child_id: string;
  src: string;
  ts: string;
  answered: number;
  correct: number;
  answers_json: string;
  kind: string;
  stored_score: number;
  stored_total: number;
}

/**
 * Batched reader for MANY children over one day range — the competition
 * pages used to call competitionActivityFor per child x per week (family
 * challenge 2 weeks, sibling history 5 weeks, honor board per child),
 * each call running 7 data queries + 5 table-exists queries against the
 * synchronous SQLite driver, freezing the event loop (~12 prepares/call,
 * ~70+ queries per page). This version runs, per call regardless of how
 * many children/weeks it covers:
 *   1 query  — which optional tables exist (was: 5 per child-week),
 *   1 query  — every answered source UNION ALLed, grouped only by the
 *              raw rows; day bucketing stays in JS via dayKey (Riyadh),
 *              because SQL date() is UTC and would move near-midnight
 *              activity to the wrong day,
 *   1 query  — listening XP, GROUP BY child, day.
 * Per-source maths is byte-for-byte the old logic: challenges are still
 * recounted row-by-row from answers_json via recountChallenge, homework
 * still converts its percent score in JS, and correct is still clamped
 * per row in `add`. No TTL cache: a child who just finished an activity
 * must see it immediately, and write paths are too many to invalidate
 * safely — batching removes the cost without any staleness risk.
 */
export function competitionActivityForMany(
  childIds: readonly string[],
  fromDay: string,
  toDay: string
): Map<string, DayActivity[]> {
  ensureCompetitionActivitySchema();
  const ids = [...new Set(childIds.filter(Boolean))];
  const out = new Map<string, DayActivity[]>(ids.map((id) => [id, []]));
  if (!ids.length) return out;
  const d = getDb();
  const fromIso = `${addDays(fromDay, -1)}T00:00:00.000Z`;
  const toIso = `${addDays(toDay, 2)}T00:00:00.000Z`;
  const inList = ids.map(() => "?").join(", ");
  const perChild = new Map<string, Map<string, DayActivity>>();
  const add = (childId: string, iso: string, answered: number, correct: number) => {
    if (!iso || answered <= 0) return;
    const day = dayKey(Date.parse(iso));
    if (day < fromDay || day > toDay) return;
    let buckets = perChild.get(childId);
    if (!buckets) perChild.set(childId, (buckets = new Map()));
    const cur = buckets.get(day) || { day, answered: 0, correct: 0, sets: 0 };
    cur.answered += answered;
    cur.correct += Math.min(answered, Math.max(0, correct));
    cur.sets += 1;
    buckets.set(day, cur);
  };

  const tables = existingTables();
  const parts: string[] = [];
  const params: unknown[] = [];
  const part = (sql: string) => {
    parts.push(sql);
    params.push(...ids, fromIso, toIso);
  };
  part(
    `SELECT child_id, 'practice' AS src, created_at AS ts, total AS answered, score AS correct,
            '' AS answers_json, '' AS kind, 0 AS stored_score, 0 AS stored_total
       FROM practice_sessions
      WHERE child_id IN (${inList}) AND total > 0 AND created_at >= ? AND created_at < ?`
  );
  if (tables.has("challenge_entries")) {
    part(
      `SELECT c.child_id, 'challenge' AS src, c.completed_at AS ts, 0 AS answered, 0 AS correct,
              c.answers_json AS answers_json, f.kind AS kind, c.score AS stored_score, c.total AS stored_total
         FROM challenge_entries c JOIN family_challenges f ON f.id = c.challenge_id
        WHERE c.child_id IN (${inList}) AND c.completed_at IS NOT NULL AND c.completed_at >= ? AND c.completed_at < ?`
    );
  }
  if (tables.has("tt_tests")) {
    part(
      `SELECT child_id, 'tt' AS src, created_at AS ts, total AS answered, correct AS correct,
              '' AS answers_json, '' AS kind, 0 AS stored_score, 0 AS stored_total
         FROM tt_tests
        WHERE child_id IN (${inList}) AND total > 0 AND created_at >= ? AND created_at < ?`
    );
  }
  if (tables.has("homework_sessions")) {
    part(
      `SELECT child_id, 'homework' AS src, COALESCE(finished_at, updated_at) AS ts, total AS answered, 0 AS correct,
              '' AS answers_json, '' AS kind, score AS stored_score, 0 AS stored_total
         FROM homework_sessions
        WHERE child_id IN (${inList}) AND status = 'done' AND total > 0
          AND COALESCE(finished_at, updated_at) >= ? AND COALESCE(finished_at, updated_at) < ?`
    );
  }
  if (tables.has("word_sprint_sessions")) {
    part(
      `SELECT child_id, 'sprint' AS src, finished_at AS ts, answered AS answered, score AS correct,
              '' AS answers_json, '' AS kind, 0 AS stored_score, 0 AS stored_total
         FROM word_sprint_sessions
        WHERE child_id IN (${inList}) AND finished_at IS NOT NULL AND answered > 0 AND finished_at >= ? AND finished_at < ?`
    );
  }
  part(
    `SELECT child_id, 'log' AS src, created_at AS ts, answered AS answered, correct AS correct,
            '' AS answers_json, '' AS kind, 0 AS stored_score, 0 AS stored_total
       FROM competition_activity_log
      WHERE child_id IN (${inList}) AND answered > 0 AND created_at >= ? AND created_at < ?`
  );

  for (const r of d.prepare(parts.join(" UNION ALL ")).all(...(params as never[])) as unknown as ActivityRow[]) {
    if (r.src === "challenge") {
      const rec = recountChallenge(r.kind, r.answers_json, r.stored_score, r.stored_total);
      add(r.child_id, r.ts, rec.answered, rec.correct);
    } else if (r.src === "homework") {
      // Homework score is a percent (partial answers earn half credit).
      add(r.child_id, r.ts, r.answered, (Math.max(0, Math.min(100, r.stored_score || 0)) / 100) * r.answered);
    } else {
      add(r.child_id, r.ts, r.answered, r.correct);
    }
  }

  // Listening XP per day (bonus only; xp_events.day is the Riyadh day).
  if (tables.has("xp_events")) {
    for (const r of d
      .prepare(
        `SELECT child_id, day, COALESCE(SUM(xp), 0) AS xp FROM xp_events
          WHERE child_id IN (${inList}) AND kind = 'summary-audio' AND day >= ? AND day <= ? GROUP BY child_id, day`
      )
      .all(...ids, fromDay, toDay) as unknown as Array<{ child_id: string; day: string; xp: number }>) {
      if (!(r.xp > 0)) continue;
      let buckets = perChild.get(r.child_id);
      if (!buckets) perChild.set(r.child_id, (buckets = new Map()));
      const cur = buckets.get(r.day) || { day: r.day, answered: 0, correct: 0, sets: 0, listeningXp: 0 };
      cur.listeningXp = (cur.listeningXp || 0) + Number(r.xp);
      buckets.set(r.day, cur);
    }
  }

  for (const id of ids) {
    const buckets = perChild.get(id);
    if (buckets) out.set(id, [...buckets.values()]);
  }
  return out;
}
