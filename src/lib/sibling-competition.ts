import { getChildById, getDb } from "./db";
import { dayKey } from "./dates";
import { ensureLearningSchema } from "./learning";
import { ensureTimesSchema } from "./times-tables";
import {
  addDays,
  canChildView,
  competitionDays,
  elapsedCompetitionDays,
  isWeekFinished,
  pickPair,
  scoreChildWeek,
  weekOutcome,
  weekStatus,
  type ChildWeekScore,
  type DayActivity,
} from "./sibling-competition-core";

/**
 * Weekly sibling competition (مسابقة بين الإخوات): Hazem vs Hudhaifa,
 * Saturday..Thursday, Friday excluded. Scores are computed
 * deterministically from real recorded activity; the only new storage is
 * an additive snapshot table for finished weeks (history), created lazily
 * with IF NOT EXISTS. Nothing existing is altered and no points, progress
 * or history are touched. No notifications are sent from here.
 */

export const SIBLING_COMPETITION_DDL = `
  CREATE TABLE IF NOT EXISTS sibling_competition_weeks (
    parent_id TEXT NOT NULL,
    week_key TEXT NOT NULL,
    child_a TEXT NOT NULL,
    child_b TEXT NOT NULL,
    score_a REAL NOT NULL DEFAULT 0,
    score_b REAL NOT NULL DEFAULT 0,
    winner_id TEXT,
    detail_json TEXT NOT NULL DEFAULT '{}',
    settled_at TEXT NOT NULL,
    PRIMARY KEY (parent_id, week_key)
  );
`;

let schemaReady = false;
export function ensureSiblingCompetitionSchema() {
  if (schemaReady) return;
  ensureLearningSchema();
  ensureTimesSchema();
  getDb().exec(SIBLING_COMPETITION_DDL);
  schemaReady = true;
}
function db() {
  ensureSiblingCompetitionSchema();
  return getDb();
}

interface Kid {
  id: string;
  name: string;
  avatar: string;
  color: string;
  grade_level: string;
}

function kidsOf(parentId: string): Kid[] {
  return db()
    .prepare(
      "SELECT id, name, avatar, color, grade_level FROM children WHERE parent_id = ? ORDER BY sort_order ASC, created_at ASC"
    )
    .all(parentId) as unknown as Kid[];
}

/**
 * Real activity buckets per Riyadh day for one child over a day range.
 * Sources (no double counting): practice_sessions already includes mock
 * exams, daily review and finals sets; completed daily challenges and
 * times-tables tests are recorded separately and added here.
 */
function activityFor(childId: string, fromDay: string, toDay: string): DayActivity[] {
  const d = db();
  // ISO timestamps: widen by a day each side, bucket exactly by Riyadh day.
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
  const sessions = d
    .prepare(
      "SELECT score, total, created_at FROM practice_sessions WHERE child_id = ? AND total > 0 AND created_at >= ? AND created_at < ?"
    )
    .all(childId, fromIso, toIso) as Array<{ score: number; total: number; created_at: string }>;
  for (const s of sessions) add(s.created_at, s.total, s.score);
  const challenges = d
    .prepare(
      "SELECT score, total, completed_at FROM challenge_entries WHERE child_id = ? AND completed_at IS NOT NULL AND total > 0 AND completed_at >= ? AND completed_at < ?"
    )
    .all(childId, fromIso, toIso) as Array<{ score: number; total: number; completed_at: string }>;
  for (const c of challenges) add(c.completed_at, c.total, c.score);
  const tt = d
    .prepare(
      "SELECT correct, total, created_at FROM tt_tests WHERE child_id = ? AND total > 0 AND created_at >= ? AND created_at < ?"
    )
    .all(childId, fromIso, toIso) as Array<{ correct: number; total: number; created_at: string }>;
  for (const t of tt) add(t.created_at, t.total, t.correct);
  return [...buckets.values()];
}

function publicKid(k: Kid, s: ChildWeekScore, today: string) {
  return {
    id: k.id,
    name: k.name,
    avatar: k.avatar,
    color: k.color,
    grade_level: k.grade_level,
    target: s.target,
    score: s.score,
    elapsed_days: s.elapsed_days,
    // Today's own points, shown next to the weekly score; null on Friday
    // (rest day, not scored) and for past weeks.
    today_points: s.days.find((d) => d.day === today)?.points ?? null,
    answered: s.answered,
    correct: s.correct,
    sets: s.sets,
    active_days: s.active_days,
    days: s.days.map((d) => ({
      day: d.day,
      answered: d.answered,
      correct: d.correct,
      sets: d.sets,
      accuracy: Math.round(d.accuracy * 100),
      points: d.points,
    })),
  };
}

function computeWeek(pair: [Kid, Kid], weekKey: string) {
  const days = competitionDays(weekKey);
  const from = days[0];
  const to = days[days.length - 1];
  const [a, b] = pair;
  const elapsed = elapsedCompetitionDays(weekKey);
  const sa = scoreChildWeek(a.id, a.grade_level, weekKey, activityFor(a.id, from, to), elapsed);
  const sb = scoreChildWeek(b.id, b.grade_level, weekKey, activityFor(b.id, from, to), elapsed);
  const outcome = weekOutcome(sa, sb);
  const finished = isWeekFinished(weekKey);
  return {
    week_key: weekKey,
    days,
    finished,
    players: [publicKid(a, sa, dayKey()), publicKid(b, sb, dayKey())],
    leader_id: outcome.kind === "leader" ? outcome.child_id : null,
    tie: outcome.kind === "tie",
    winner_id: finished && outcome.kind === "leader" ? outcome.child_id : null,
  };
}

/** Snapshot a finished week once (idempotent); live weeks are never stored. */
function settleWeek(parentId: string, week: ReturnType<typeof computeWeek>) {
  if (!week.finished) return;
  db()
    .prepare(
      `INSERT OR IGNORE INTO sibling_competition_weeks
         (parent_id, week_key, child_a, child_b, score_a, score_b, winner_id, detail_json, settled_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      parentId,
      week.week_key,
      week.players[0].id,
      week.players[1].id,
      week.players[0].score,
      week.players[1].score,
      week.winner_id,
      JSON.stringify({ tie: week.tie, players: week.players }),
      new Date().toISOString()
    );
}

function stripInternal(week: ReturnType<typeof computeWeek>) {
  return {
    week_key: week.week_key,
    days: week.days,
    finished: week.finished,
    players: week.players,
    leader_id: week.leader_id,
    tie: week.tie,
    winner_id: week.winner_id,
  };
}

function buildCompetition(parentId: string, meId: string | null) {
  const kids = kidsOf(parentId);
  const pair = pickPair(kids);
  if (!pair) return null;
  const status = weekStatus();
  const current = computeWeek(pair, status.week_key);
  settleWeek(parentId, current);
  // Past weeks: recomputed deterministically from activity (and snapshotted
  // once finished), newest first, so history is viewable immediately.
  const history = [1, 2, 3, 4].map((n) => {
    const wk = computeWeek(pair, addDays(status.week_key, -7 * n));
    settleWeek(parentId, wk);
    return stripInternal(wk);
  });
  return {
    me: meId,
    today: status.today,
    is_friday: status.is_friday,
    phase: status.phase,
    days_left: status.days_left,
    next_week_key: status.next_week_key,
    formula: {
      text: "كل واحد بيتنافس مع هدفه هو حسب سنه: نقاط اليوم = ١٠٠ × (الأسئلة اللي جاوبها ÷ هدفه اليومي، بحد أقصى الهدف) × (٠٫٦ + ٠٫٤ × الدقة). نتيجة الأسبوع = متوسط نقاط الأيام اللي عدت من السبت لحد النهارده (وفي آخر الأسبوع متوسط السبت للخميس كله). الجمعة إجازة ومش بتتحسب، واليوم اللي يفوتك مش بيخصم منك حاجة.",
      targets: current.players.map((p) => ({ id: p.id, name: p.name, target: p.target })),
    },
    current: stripInternal(current),
    history,
  };
}

/** Child view: only their own family's competition. */
export function getSiblingCompetitionForChild(childId: string) {
  const child = getChildById(childId);
  if (!child?.parent_id) return null;
  const kids = kidsOf(child.parent_id);
  if (!canChildView(childId, kids.map((k) => k.id))) return null;
  return buildCompetition(child.parent_id, childId);
}

/** Parent view: only the signed-in parent's own children. */
export function getSiblingCompetitionForParent(parentId: string) {
  return buildCompetition(parentId, null);
}
