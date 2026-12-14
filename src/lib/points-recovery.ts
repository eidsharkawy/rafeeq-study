import { getDb } from "./db";
import { dayKey } from "./dates";
import { awardActivityXp } from "./gamification";
import {
  POINTS_PER_MISTAKE,
  RECOVERY_DAILY_CAP,
  nextRecoveryState,
  type RecoveryState,
} from "./points-recovery-core";

/**
 * استرجاع النقط (server side). Additive table only; fed from
 * recordItemReview (learning.ts) so every question answer updates the
 * pending points of that question. See points-recovery-core.ts for rules.
 */

export const POINTS_RECOVERY_DDL = `
  CREATE TABLE IF NOT EXISTS mistake_points (
    child_id TEXT NOT NULL,
    question_id TEXT NOT NULL,
    pending INTEGER NOT NULL DEFAULT 0,
    recovered_total INTEGER NOT NULL DEFAULT 0,
    last_recovered_day TEXT,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (child_id, question_id)
  );
  CREATE INDEX IF NOT EXISTS idx_mistake_points_child ON mistake_points(child_id, pending);
`;

let schemaReady = false;
function db() {
  const d = getDb();
  if (!schemaReady) {
    d.exec(POINTS_RECOVERY_DDL);
    schemaReady = true;
  }
  return d;
}

interface PointsRow {
  pending: number;
  recovered_total: number;
  last_recovered_day: string | null;
}

function readState(childId: string, questionId: string): RecoveryState | null {
  const row = db()
    .prepare(
      "SELECT pending, recovered_total, last_recovered_day FROM mistake_points WHERE child_id = ? AND question_id = ?"
    )
    .get(childId, questionId) as PointsRow | undefined;
  if (!row) return null;
  return {
    pending: Number(row.pending || 0),
    recoveredTotal: Number(row.recovered_total || 0),
    lastRecoveredDay: row.last_recovered_day || null,
  };
}

function writeState(childId: string, questionId: string, state: RecoveryState) {
  db()
    .prepare(
      `INSERT INTO mistake_points (child_id, question_id, pending, recovered_total, last_recovered_day, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(child_id, question_id) DO UPDATE SET
         pending = excluded.pending, recovered_total = excluded.recovered_total,
         last_recovered_day = excluded.last_recovered_day, updated_at = excluded.updated_at`
    )
    .run(childId, questionId, state.pending, state.recoveredTotal, state.lastRecoveredDay, new Date().toISOString());
}

/**
 * One-time seed: mistakes already open in the notebook when this feature
 * launched carry their recoverable points too, so a child who lost points
 * yesterday can win them back today.
 */
function seedExistingMistakes(childId: string) {
  const d = db();
  const key = `points_recovery_seeded:${childId}`;
  const seeded = d.prepare("SELECT value FROM app_settings WHERE key = ?").get(key) as
    | { value: string }
    | undefined;
  if (seeded) return;
  try {
    d.prepare(
      `INSERT OR IGNORE INTO mistake_points (child_id, question_id, pending, recovered_total, last_recovered_day, updated_at)
       SELECT child_id, question_id, ?, 0, NULL, ? FROM mistake_notebook
       WHERE child_id = ? AND status = 'open'`
    ).run(POINTS_PER_MISTAKE, new Date().toISOString(), childId);
  } catch {
    /* mistake_notebook may not exist yet on a brand-new DB */
  }
  d.prepare("INSERT OR REPLACE INTO app_settings (key, value, updated_at) VALUES (?, '1', ?)").run(
    key,
    new Date().toISOString()
  );
}

/**
 * Legacy settlement: pending points sitting on an already-mastered
 * question (correct_streak >= 2) were earned by documented correct
 * answers but blocked by the daily cap before this fix. Pay them in
 * full once and clear the pending row, so the counter never promises
 * points no queue can reach. Idempotent: settled rows have pending 0.
 * Returns total points settled.
 */
export function settleMasteredPendingPoints(childId: string): number {
  try {
    const d = db();
    const rows = d
      .prepare(
        `SELECT p.question_id, p.pending FROM mistake_points p
         JOIN mistake_notebook m ON m.child_id = p.child_id AND m.question_id = p.question_id
         JOIN questions q ON q.id = p.question_id
         WHERE p.child_id = ? AND p.pending > 0 AND m.status = 'mastered' AND m.correct_streak >= 2`
      )
      .all(childId) as Array<{ question_id: string; pending: number }>;
    let settled = 0;
    for (const r of rows) {
      const pending = Number(r.pending || 0);
      if (pending <= 0) continue;
      const granted = awardActivityXp(
        childId,
        "recovery-settlement",
        pending,
        r.question_id,
        Number.MAX_SAFE_INTEGER
      );
      if (granted <= 0) continue;
      const prev = readState(childId, r.question_id);
      writeState(childId, r.question_id, {
        pending: pending - granted,
        recoveredTotal: (prev?.recoveredTotal ?? 0) + granted,
        lastRecoveredDay: dayKey(),
      });
      settled += granted;
    }
    return settled;
  } catch {
    return 0;
  }
}

export interface RecoveryAnswerResult {
  /** XP actually returned by this answer (0 unless it fixed a mistake). */
  recoveredPoints: number;
  /** Points still waiting on this question after the answer. */
  pendingPoints: number;
}

/**
 * Apply one question answer to the recovery ledger. Never throws into the
 * answering path: points must not break a quiz.
 */
export function recordRecoveryAnswer(
  childId: string,
  questionId: string,
  correct: boolean,
  source: string,
  opts?: { mastered?: boolean }
): RecoveryAnswerResult {
  try {
    seedExistingMistakes(childId);
    const today = dayKey();
    const prev = readState(childId, questionId);
    if (!correct) {
      const next = nextRecoveryState(prev, { type: "wrong", source, today });
      if (next !== prev) writeState(childId, questionId, next);
      return { recoveredPoints: 0, pendingPoints: next.pending };
    }
    const pending = prev?.pending ?? 0;
    if (pending <= 0) return { recoveredPoints: 0, pendingPoints: 0 };
    // Mastered (two correct in a row, any path): pay the full remainder
    // even if today's cap is spent — the question leaves the open
    // notebook, so capped points would be stranded forever (the
    // 2026-12-14 bug: 201 points pending on 67 mastered questions).
    const granted = opts?.mastered
      ? awardActivityXp(childId, "recovery-mastery", pending, questionId, Number.MAX_SAFE_INTEGER)
      : awardActivityXp(childId, "recovery", pending, questionId, RECOVERY_DAILY_CAP);
    const next = nextRecoveryState(prev, { type: "correct", granted, today });
    writeState(childId, questionId, next);
    return { recoveredPoints: granted, pendingPoints: next.pending };
  } catch {
    return { recoveredPoints: 0, pendingPoints: 0 };
  }
}

export interface RecoverySummary {
  /** Total points the child can win back right now. */
  pendingPoints: number;
  pendingQuestions: number;
  pointsPerMistake: number;
  dailyCap: number;
  recoveredToday: number;
  /** Pre-mastery recovery points still grantable today under the cap. */
  capRemainingToday: number;
  /** Per-question pending points, for chips in the notebook list. */
  byQuestion: Record<string, number>;
}

export function getRecoverySummary(childId: string): RecoverySummary {
  seedExistingMistakes(childId);
  settleMasteredPendingPoints(childId);
  const d = db();
  // Only points a real notebook question can still win back count:
  // pending rows without a notebook entry or a live question are not
  // promised to the child.
  let rows: Array<{ question_id: string; pending: number }> = [];
  try {
    rows = d
      .prepare(
        `SELECT p.question_id, p.pending FROM mistake_points p
         JOIN mistake_notebook m ON m.child_id = p.child_id AND m.question_id = p.question_id
         JOIN questions q ON q.id = p.question_id
         WHERE p.child_id = ? AND p.pending > 0`
      )
      .all(childId) as Array<{ question_id: string; pending: number }>;
  } catch {
    rows = [];
  }
  const byQuestion: Record<string, number> = {};
  let pendingPoints = 0;
  for (const r of rows) {
    byQuestion[r.question_id] = Number(r.pending || 0);
    pendingPoints += Number(r.pending || 0);
  }
  let recoveredToday = 0;
  let capUsedToday = 0;
  try {
    const row = d
      .prepare(
        `SELECT COALESCE(SUM(xp), 0) AS n,
                COALESCE(SUM(CASE WHEN kind = 'recovery' THEN xp ELSE 0 END), 0) AS capped
         FROM xp_events
         WHERE child_id = ? AND kind IN ('recovery', 'recovery-mastery', 'recovery-settlement') AND day = ?`
      )
      .get(childId, dayKey()) as { n: number; capped: number };
    recoveredToday = Number(row.n || 0);
    capUsedToday = Number(row.capped || 0);
  } catch {
    recoveredToday = 0;
    capUsedToday = 0;
  }
  return {
    pendingPoints,
    pendingQuestions: rows.length,
    pointsPerMistake: POINTS_PER_MISTAKE,
    dailyCap: RECOVERY_DAILY_CAP,
    recoveredToday,
    capRemainingToday: Math.max(0, RECOVERY_DAILY_CAP - capUsedToday),
    byQuestion,
  };
}
