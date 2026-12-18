import { getChildById, getDb } from "./db";
import { competitionActivityFor, competitionActivityForMany } from "./competition-activity";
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
  daily_goal_questions: number;
}

function kidsOf(parentId: string): Kid[] {
  return db()
    .prepare(
      "SELECT id, name, avatar, color, grade_level, daily_goal_questions FROM children WHERE parent_id = ? ORDER BY sort_order ASC, created_at ASC"
    )
    .all(parentId) as unknown as Kid[];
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
    answered: Math.round(s.answered),
    correct: Math.round(s.correct * 10) / 10,
    sets: s.sets,
    active_days: s.active_days,
    days: s.days.map((d) => ({
      day: d.day,
      answered: Math.round(d.answered),
      correct: Math.round(d.correct * 10) / 10,
      sets: d.sets,
      accuracy: Math.round(d.accuracy * 100),
      listening_bonus: d.listeningBonus,
      points: d.points,
    })),
  };
}

function computeWeek(pair: [Kid, Kid], weekKey: string, batch?: Map<string, DayActivity[]>) {
  const days = competitionDays(weekKey);
  const from = days[0];
  const to = days[days.length - 1];
  const [a, b] = pair;
  const elapsed = elapsedCompetitionDays(weekKey);
  // Batched activity covers a wider range; scoreChildWeek reads only this
  // week's six days, so the extra days are ignored by construction.
  const actFor = (kid: Kid) => batch?.get(kid.id) ?? competitionActivityFor(kid.id, from, to);
  const sa = scoreChildWeek(a.id, a.grade_level, weekKey, actFor(a), elapsed, a.daily_goal_questions);
  const sb = scoreChildWeek(b.id, b.grade_level, weekKey, actFor(b), elapsed, b.daily_goal_questions);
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
  // One batched read for the current week + all 4 history weeks (they are
  // contiguous), instead of 2 children x 5 weeks of per-week reads.
  const currentDays = competitionDays(status.week_key);
  const batch = competitionActivityForMany(
    pair.map((k) => k.id),
    addDays(status.week_key, -28),
    currentDays[currentDays.length - 1]
  );
  const current = computeWeek(pair, status.week_key, batch);
  settleWeek(parentId, current);
  // Past weeks: recomputed deterministically from activity (and snapshotted
  // once finished), newest first, so history is viewable immediately.
  const history = [1, 2, 3, 4].map((n) => {
    const wk = computeWeek(pair, addDays(status.week_key, -7 * n), batch);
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
      text: "كل واحد بيتنافس مع هدفه اليومي المضبوط في حسابه (عدد الأسئلة، ولي الأمر يقدر يعدّله من الهدف اليومي): نقاط اليوم = ١٠٠ × (الأسئلة اللي جاوبها فعلًا ÷ هدفه، بحد أقصى الهدف) × الدقة. مفيش نقاط حل من غير إجابات صح، والتسليم الفاضي مش بيتحسب. سماع ملخص الدرس الصوتي بيضيف بونص سماع منفصل لحد ١٠ نقاط في اليوم (نص XP السماع، من غير ما يمس الدقة)، فالسماع لوحده آخره ١٠ من ١٠٠ ومش بيكسب على الحل. بيتحسب كل الشغل الحقيقي: التدريبات والامتحانات والتحديات والواجبات وWord Sprint وأنشطة KG ولعبة الـ3D. نتيجة الأسبوع = متوسط نقاط الأيام اللي خلصت، والنهارده بيتحسب بس لو الطالب ذاكر فيه فعلًا عشان نتيجته ما تنزلش من الصبح قبل ما يذاكر (وفي آخر الأسبوع متوسط السبت للخميس كله). الجمعة إجازة ومش بتتحسب.",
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
