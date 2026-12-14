import { getChildById, getDb } from "./db";
import { dayKey } from "./dates";
import { ensureEightIdeasSchema } from "./eight-ideas";
import { ensureLearningSchema } from "./learning";
import { ensureTimesSchema } from "./times-tables";
import {
  addDays,
  competitionDays,
  elapsedCompetitionDays,
  isWeekFinished,
  scoreChildWeek,
  weekStatus,
  type DayActivity,
} from "./sibling-competition-core";
import {
  checkPrizeClaim,
  DEFAULT_PRIZE_OPTIONS,
  isPrizeWeekKey,
  rankFamily,
  validatePrizeOptions,
  winnerIds,
} from "./family-challenge-core";

/**
 * تحدي العيلة الأسبوعي (idea 3) — server side.
 *
 * Whole-family weekly standings using the existing fair scoring
 * (sibling-competition-core) for EVERY child of the parent, not just the
 * competing pair. The winner(s) of a finished week choose one small reward
 * from options the parent set for that week (defaults otherwise). Parent
 * reward titles (eight-ideas parent_rewards) are offered to the parent as
 * ready-made option suggestions; choosing one here does NOT touch that
 * reward's own goal/delivery state.
 *
 * Additive only: two lazy tables. Scores are recomputed deterministically
 * from real activity, exactly like sibling-competition.ts (its activity
 * reader is module-private, so the same three sources are read here:
 * practice_sessions incl. exams/review, completed daily challenges,
 * times-tables tests; Friday never counts).
 */

export const FAMILY_CHALLENGE_DDL = `
  CREATE TABLE IF NOT EXISTS family_challenge_prizes (
    parent_id TEXT NOT NULL,
    week_key TEXT NOT NULL,
    options_json TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (parent_id, week_key)
  );
  CREATE TABLE IF NOT EXISTS family_challenge_choices (
    parent_id TEXT NOT NULL,
    week_key TEXT NOT NULL,
    child_id TEXT NOT NULL,
    option_text TEXT NOT NULL,
    chosen_at TEXT NOT NULL,
    delivered_at TEXT,
    PRIMARY KEY (parent_id, week_key, child_id)
  );
`;

let schemaReady = false;
export function ensureFamilyChallengeSchema() {
  if (schemaReady) return;
  ensureLearningSchema();
  ensureTimesSchema();
  ensureEightIdeasSchema(); // parent_rewards (option suggestions)
  getDb().exec(FAMILY_CHALLENGE_DDL);
  schemaReady = true;
}
function db() {
  ensureFamilyChallengeSchema();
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

function activityFor(childId: string, fromDay: string, toDay: string): DayActivity[] {
  const d = db();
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
  for (const c of d
    .prepare(
      "SELECT score, total, completed_at FROM challenge_entries WHERE child_id = ? AND completed_at IS NOT NULL AND total > 0 AND completed_at >= ? AND completed_at < ?"
    )
    .all(childId, fromIso, toIso) as Array<{ score: number; total: number; completed_at: string }>) {
    add(c.completed_at, c.total, c.score);
  }
  for (const t of d
    .prepare(
      "SELECT correct, total, created_at FROM tt_tests WHERE child_id = ? AND total > 0 AND created_at >= ? AND created_at < ?"
    )
    .all(childId, fromIso, toIso) as Array<{ correct: number; total: number; created_at: string }>) {
    add(t.created_at, t.total, t.correct);
  }
  return [...buckets.values()];
}

interface ChoiceRow {
  child_id: string;
  option_text: string;
  chosen_at: string;
  delivered_at: string | null;
}

function prizeOptions(parentId: string, weekKey: string): { options: string[]; custom: boolean } {
  const row = db()
    .prepare("SELECT options_json FROM family_challenge_prizes WHERE parent_id = ? AND week_key = ?")
    .get(parentId, weekKey) as { options_json: string } | undefined;
  if (row) {
    try {
      const parsed = JSON.parse(row.options_json) as unknown;
      const valid = validatePrizeOptions(parsed);
      if (valid.ok) return { options: valid.options, custom: true };
    } catch {
      /* fall through to defaults */
    }
  }
  return { options: [...DEFAULT_PRIZE_OPTIONS], custom: false };
}

function choicesFor(parentId: string, weekKey: string): ChoiceRow[] {
  return db()
    .prepare(
      "SELECT child_id, option_text, chosen_at, delivered_at FROM family_challenge_choices WHERE parent_id = ? AND week_key = ?"
    )
    .all(parentId, weekKey) as unknown as ChoiceRow[];
}

/** Active parent-reward titles per child — option suggestions for the parent. */
function rewardSuggestions(parentId: string): Array<{ child_id: string; title: string }> {
  return db()
    .prepare(
      `SELECT child_id, title FROM parent_rewards
       WHERE parent_id = ? AND status IN ('active','achieved') ORDER BY created_at DESC LIMIT 20`
    )
    .all(parentId) as Array<{ child_id: string; title: string }>;
}

function standingsWeek(parentId: string, kids: Kid[], weekKey: string, ms: number) {
  const days = competitionDays(weekKey);
  const ranked = rankFamily(
    kids.map((kid) => ({
      child: kid,
      score: scoreChildWeek(kid.id, kid.grade_level, weekKey, activityFor(kid.id, days[0], days[5]), elapsedCompetitionDays(weekKey, ms)),
    }))
  );
  const winners = winnerIds(ranked, weekKey, ms);
  const { options, custom } = prizeOptions(parentId, weekKey);
  const choices = new Map(choicesFor(parentId, weekKey).map((c) => [c.child_id, c]));
  return {
    week_key: weekKey,
    days,
    finished: isWeekFinished(weekKey, ms),
    standings: ranked.map((r) => ({
      rank: r.rank,
      is_leader: r.isLeader,
      is_winner: winners.includes(r.child.id),
      id: r.child.id,
      name: r.child.name,
      avatar: r.child.avatar,
      color: r.child.color,
      grade_level: r.child.grade_level,
      target: r.score.target,
      score: r.score.score,
      elapsed_days: r.score.elapsed_days,
      today_points: r.score.days.find((d) => d.day === dayKey(ms))?.points ?? null,
      answered: r.score.answered,
      correct: r.score.correct,
      active_days: r.score.active_days,
      days: r.score.days.map((d) => ({
        day: d.day,
        answered: d.answered,
        accuracy: Math.round(d.accuracy * 100),
        points: d.points,
      })),
    })),
    winner_ids: winners,
    prize: {
      options,
      custom_options: custom,
      choices: winners.map((childId) => {
        const c = choices.get(childId);
        return {
          child_id: childId,
          option: c?.option_text ?? null,
          chosen_at: c?.chosen_at ?? null,
          delivered_at: c?.delivered_at ?? null,
        };
      }),
    },
  };
}

function buildFamilyChallenge(parentId: string, meId: string | null, ms = Date.now()) {
  const kids = kidsOf(parentId);
  if (kids.length === 0) return null;
  const status = weekStatus(ms);
  return {
    me: meId,
    today: status.today,
    is_friday: status.is_friday,
    phase: status.phase,
    days_left: status.days_left,
    next_week_key: status.next_week_key,
    formula_text:
      "كل واحد بيتنافس مع هدفه هو حسب سنه وصفه، مش بعدد الأسئلة الخام: نقاط اليوم = ١٠٠ × (الأسئلة ÷ الهدف اليومي، بحد أقصى الهدف) × (٠٫٦ + ٠٫٤ × الدقة)، ونتيجة الأسبوع متوسط نقاط الأيام اللي عدت من السبت لحد النهارده (وفي آخر الأسبوع متوسط السبت للخميس كله). الجمعة إجازة. بطل الأسبوع يختار مكافأة صغيرة من اختيارات ولي الأمر، ولو تعادل كل واحد فيهم يختار مكافأته.",
    current: standingsWeek(parentId, kids, status.week_key, ms),
    // Last finished week is where the prize choice happens (also on Friday,
    // when it IS the current week — then previous is the week before it).
    previous: standingsWeek(parentId, kids, addDays(status.week_key, -7), ms),
    // Suggestions are parent-only data; children never see siblings' rewards.
    reward_suggestions: meId === null ? rewardSuggestions(parentId) : [],
  };
}

/** Child view: only their own family's standings. */
export function getFamilyChallengeForChild(childId: string, ms = Date.now()) {
  const child = getChildById(childId);
  if (!child?.parent_id) return null;
  const kids = kidsOf(child.parent_id);
  if (!kids.some((k) => k.id === childId)) return null;
  return buildFamilyChallenge(child.parent_id, childId, ms);
}

/** Parent view: only the signed-in parent's own children. */
export function getFamilyChallengeForParent(parentId: string, ms = Date.now()) {
  return buildFamilyChallenge(parentId, null, ms);
}

/** Parent sets the prize options for a week (current or recent past). */
export function setFamilyPrizeOptions(
  parentId: string,
  weekKey: string,
  input: unknown,
  ms = Date.now()
): { ok: true; options: string[] } | { ok: false; error: string; status: number } {
  if (!isPrizeWeekKey(weekKey, ms)) {
    return { ok: false, error: "الأسبوع ده مش متاح", status: 400 };
  }
  const valid = validatePrizeOptions(input);
  if (!valid.ok) return { ok: false, error: valid.error, status: 400 };
  // Once a winner has chosen, the menu is frozen for that week.
  if (choicesFor(parentId, weekKey).length > 0) {
    return { ok: false, error: "البطل اختار خلاص — الاختيارات اتثبتت للأسبوع ده", status: 409 };
  }
  db()
    .prepare(
      `INSERT INTO family_challenge_prizes (parent_id, week_key, options_json, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(parent_id, week_key) DO UPDATE SET options_json = excluded.options_json, updated_at = excluded.updated_at`
    )
    .run(parentId, weekKey, JSON.stringify(valid.options), new Date().toISOString());
  return { ok: true, options: valid.options };
}

/** The winning child chooses their reward. One choice, final. */
export function chooseFamilyPrize(
  childId: string,
  weekKey: string,
  option: string,
  ms = Date.now()
): { ok: true; option: string } | { ok: false; error: string; status: number } {
  const child = getChildById(childId);
  if (!child?.parent_id) return { ok: false, error: "الطفل مش موجود", status: 404 };
  const kids = kidsOf(child.parent_id);
  if (!kids.some((k) => k.id === childId)) return { ok: false, error: "الطفل مش موجود", status: 404 };
  const week = standingsWeek(child.parent_id, kids, weekKey, ms);
  const already = choicesFor(child.parent_id, weekKey).some((c) => c.child_id === childId);
  const check = checkPrizeClaim({
    weekKey,
    childId,
    winners: week.winner_ids,
    options: week.prize.options,
    chosenOption: option,
    alreadyChosen: already,
    ms,
  });
  if (!check.ok) return check;
  db()
    .prepare(
      `INSERT INTO family_challenge_choices (parent_id, week_key, child_id, option_text, chosen_at)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(child.parent_id, weekKey, childId, option, new Date().toISOString());
  return { ok: true, option };
}

/** Parent marks a chosen prize as handed over. */
export function markFamilyPrizeDelivered(
  parentId: string,
  weekKey: string,
  childId: string
): { ok: true } | { ok: false; error: string; status: number } {
  const kids = kidsOf(parentId);
  if (!kids.some((k) => k.id === childId)) return { ok: false, error: "الطفل مش من أولادك", status: 404 };
  const res = db()
    .prepare(
      `UPDATE family_challenge_choices SET delivered_at = COALESCE(delivered_at, ?)
       WHERE parent_id = ? AND week_key = ? AND child_id = ?`
    )
    .run(new Date().toISOString(), parentId, weekKey, childId) as { changes: number };
  if (!res.changes) return { ok: false, error: "البطل لسه ما اختارش مكافأته", status: 409 };
  return { ok: true };
}

/** Finished-week winner check reused by auto-certificates (idea 4). */
export function familyWeekWinners(parentId: string, weekKey: string, ms = Date.now()): string[] {
  const kids = kidsOf(parentId);
  if (kids.length < 2) return [];
  return standingsWeek(parentId, kids, weekKey, ms).winner_ids;
}

/** One week's standings (winner scores) for auto-certificates (idea 4). */
export function familyWeekStandings(parentId: string, weekKey: string, ms = Date.now()) {
  const kids = kidsOf(parentId);
  if (kids.length < 2) return null;
  return standingsWeek(parentId, kids, weekKey, ms);
}
