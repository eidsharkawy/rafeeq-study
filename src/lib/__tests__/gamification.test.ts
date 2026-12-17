import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Fresh throwaway database for this file. getDb() is lazy, so setting the
// path here (before any gamification call) is enough.
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-gamification-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

import { afterAll, describe, expect, it } from "vitest";
import { getDb, closeDb } from "../db";
import {
  awardActivityXp,
  awardBattleXp,
  awardHomeworkXp,
  awardSessionXp,
  awardWordXp,
  BADGES,
  DEFAULT_DAILY_GOAL_XP,
  getDailyGoal,
  getDailyGoalConfig,
  questionsToday,
  setDailyGoalConfig,
  getGamificationSummary,
  getUnseenRewards,
  markRewardsSeen,
  setDailyGoal,
  sessionXpStatus,
  sessionXpWouldBe,
} from "../gamification";

afterAll(() => {
  closeDb();
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // ignore transient Windows file lock
  }
});

function xpTotal(childId: string, kind?: string): number {
  const row = getDb()
    .prepare(
      `SELECT COALESCE(SUM(xp), 0) AS n FROM xp_events WHERE child_id = ?${kind ? " AND kind = ?" : ""}`,
    )
    .get(childId, ...(kind ? [kind] : [])) as { n: number };
  return Number(row.n || 0);
}

function hasBadge(childId: string, code: string): boolean {
  const row = getDb()
    .prepare(
      "SELECT COUNT(*) AS n FROM child_rewards WHERE child_id = ? AND kind = 'badge' AND code = ?",
    )
    .get(childId, code) as { n: number };
  return Number(row.n || 0) > 0;
}

function insertChild(id: string) {
  getDb()
    .prepare(
      "INSERT INTO children (id, parent_id, name, grade_level, avatar, color, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .run(id, "parent-1", "Test", "", "🦁", "#E05A2B", 0, new Date().toISOString());
}

describe("BADGES", () => {
  it("defines 14 badges with unique codes", () => {
    expect(BADGES).toHaveLength(14);
    expect(new Set(BADGES.map((b) => b.code)).size).toBe(14);
  });
});

describe("awardWordXp", () => {
  it("awards 2 XP for a correct normal answer, 3 for dictation/pronunciation, and 0 for a wrong answer", () => {
    const childId = "word-xp";
    awardWordXp(childId, "w1", true, "normal");
    awardWordXp(childId, "w2", true, "dictation");
    awardWordXp(childId, "w3", true, "pronunciation");
    awardWordXp(childId, "w4", false, "normal");
    expect(xpTotal(childId, "word")).toBe(2 + 3 + 3 + 0);
  });

  it("awards 0 XP for a wrong answer and records no XP event", () => {
    const childId = "word-xp-wrong";
    awardWordXp(childId, "w1", false, "normal");
    awardWordXp(childId, "w2", false, "dictation");
    expect(xpTotal(childId, "word")).toBe(0);
  });

  it("caps word XP at 300 per day so points cannot be farmed", () => {
    const childId = "cap-word";
    for (let i = 0; i < 200; i++) {
      awardWordXp(childId, `w${i}`, true, "normal");
    }
    expect(xpTotal(childId, "word")).toBe(300);
  });

  it("caps XP per word per day so repeating 6 words cannot farm ~300", () => {
    const childId = "cap-per-word";
    for (let round = 0; round < 24; round++) {
      for (let w = 0; w < 6; w++) awardWordXp(childId, `farm-${w}`, true, "normal");
    }
    expect(xpTotal(childId, "word")).toBe(6 * 6); // 6 XP cap x 6 words
  });
});

describe("awardSessionXp", () => {
  it("awards XP proportional to correct answers, 0 for all-wrong", () => {
    const childId = "session-xp";
    expect(awardSessionXp(childId, "s1", 8, 10)).toBe(8);
    expect(awardSessionXp(childId, "s2", 9, 10)).toBe(14); // 9 + 5 bonus (90%+ of 10+)
    expect(awardSessionXp(childId, "s3", 0, 30)).toBe(0);
    expect(awardSessionXp(childId, "s4", 3, 30)).toBe(3);
    expect(xpTotal(childId, "session")).toBe(25);
  });

  it("repeating the same set today only pays the improvement", () => {
    const childId = "session-repeat";
    expect(awardSessionXp(childId, "a", 8, 10, "set:quiz:f1:abc")).toBe(8);
    expect(awardSessionXp(childId, "b", 8, 10, "set:quiz:f1:abc")).toBe(0);
    expect(awardSessionXp(childId, "c", 10, 10, "set:quiz:f1:abc")).toBe(7); // 15 - 8
    expect(awardSessionXp(childId, "d", 10, 10, "set:quiz:f1:xyz")).toBe(15);
  });

  it("awards 0 XP when there are no questions (no division by zero)", () => {
    const childId = "session-empty";
    expect(awardSessionXp(childId, "s1", 0, 0)).toBe(0);
    expect(xpTotal(childId, "session")).toBe(0);
  });

  it("caps session XP at 200 per day and grants 0 afterwards", () => {
    const childId = "cap-session";
    let granted = 0;
    let last = -1;
    for (let i = 0; i < 35; i++) {
      last = awardSessionXp(childId, `s${i}`, 10, 10);
      granted += last;
    }
    expect(granted).toBe(200);
    expect(last).toBe(0);
    expect(xpTotal(childId, "session")).toBe(200);
    // The UI warns from this status instead of showing a silent +0.
    expect(sessionXpStatus(childId)).toEqual({ earnedToday: 200, cap: 200, remaining: 0 });
    expect(sessionXpWouldBe(15, 15)).toBe(20);
    expect(sessionXpWouldBe(13, 15)).toBe(13);
  });

  it("grants the perfect_quiz badge only for a perfect score on 5+ questions", () => {
    const perfect = "badge-perfect";
    awardSessionXp(perfect, "s1", 5, 5);
    expect(hasBadge(perfect, "perfect_quiz")).toBe(true);

    const tooShort = "badge-short";
    awardSessionXp(tooShort, "s1", 4, 4);
    expect(hasBadge(tooShort, "perfect_quiz")).toBe(false);

    const imperfect = "badge-imperfect";
    awardSessionXp(imperfect, "s1", 4, 5);
    expect(hasBadge(imperfect, "perfect_quiz")).toBe(false);
  });
});

describe("awardActivityXp", () => {
  it("grants the requested XP and rounds to whole points", () => {
    const childId = "activity-xp";
    expect(awardActivityXp(childId, "review", 10.6, "r1")).toBe(11);
    expect(xpTotal(childId, "review")).toBe(11);
  });

  it("caps XP per kind per day at 150 by default", () => {
    const childId = "activity-cap";
    expect(awardActivityXp(childId, "review", 100, "r1")).toBe(100);
    expect(awardActivityXp(childId, "review", 100, "r2")).toBe(50);
    expect(awardActivityXp(childId, "review", 100, "r3")).toBe(0);
    expect(xpTotal(childId, "review")).toBe(150);
  });

  it("respects a custom daily cap and grants nothing for zero or negative XP", () => {
    const childId = "activity-custom";
    expect(awardActivityXp(childId, "exam", 200, "e1", 50)).toBe(50);
    expect(awardActivityXp(childId, "exam", 0, "e2")).toBe(0);
    expect(awardActivityXp(childId, "exam", -5, "e3")).toBe(0);
    expect(xpTotal(childId, "exam")).toBe(50);
  });
});

describe("awardBattleXp", () => {
  it("reports capped (not already) when the 90 XP daily battle cap stops the reward", () => {
    const childId = "battle-cap";
    expect(awardBattleXp(childId, "set-a", 80)).toEqual({ xp: 80, already: false, capped: false, dailyCap: 90 });
    // Partial grant: only 10 of the 20 XP fit under today's cap.
    expect(awardBattleXp(childId, "set-b", 20)).toEqual({ xp: 10, already: false, capped: true, dailyCap: 90 });
    // Cap full: a brand-new set grants 0 because of the cap, not a repeat.
    expect(awardBattleXp(childId, "set-c", 20)).toEqual({ xp: 0, already: false, capped: true, dailyCap: 90 });
    // Repeating the same set is the only "already" case.
    expect(awardBattleXp(childId, "set-a", 20)).toEqual({ xp: 0, already: true, capped: false, dailyCap: 90 });
    expect(xpTotal(childId, "battle")).toBe(90);
  });
});

describe("daily goal", () => {
  it("defaults to 40 XP for a child without a saved goal", () => {
    expect(DEFAULT_DAILY_GOAL_XP).toBe(40);
    expect(getDailyGoal("no-such-child")).toBe(40);
  });

  it("clamps the goal to 10..300 and rounds it", () => {
    insertChild("goal-child");
    expect(setDailyGoal("goal-child", 5)).toBe(10);
    expect(getDailyGoal("goal-child")).toBe(10);
    expect(setDailyGoal("goal-child", 500)).toBe(300);
    expect(getDailyGoal("goal-child")).toBe(300);
    expect(setDailyGoal("goal-child", 123.6)).toBe(124);
    expect(getDailyGoal("goal-child")).toBe(124);
  });
});

describe("rewards", () => {
  it("grants first_steps on the first XP and xp_500 at 500 total XP", () => {
    const childId = "rewards-badges";
    awardActivityXp(childId, "a", 150, "r1");
    expect(hasBadge(childId, "first_steps")).toBe(true);
    expect(hasBadge(childId, "xp_500")).toBe(false);

    awardActivityXp(childId, "b", 150, "r2");
    awardActivityXp(childId, "c", 150, "r3");
    awardActivityXp(childId, "d", 50, "r4");
    expect(xpTotal(childId)).toBe(500);
    expect(hasBadge(childId, "xp_500")).toBe(true);
  });

  it("lists unseen rewards and clears them once seen", () => {
    const childId = "rewards-seen";
    awardActivityXp(childId, "a", 10, "r1");
    const unseen = getUnseenRewards(childId);
    expect(unseen.some((r) => r.code === "first_steps")).toBe(true);
    markRewardsSeen(childId);
    expect(getUnseenRewards(childId)).toEqual([]);
  });
});

describe("getGamificationSummary", () => {
  it("reports zeros and level 1 for a fresh child", () => {
    const s = getGamificationSummary("fresh-child");
    expect(s.xpTotal).toBe(0);
    expect(s.xpToday).toBe(0);
    expect(s.level).toBe(1);
    expect(s.levelProgress).toBe(0);
    expect(s.dailyGoal).toBe(40);
    expect(s.goalReachedToday).toBe(false);
    expect(s.streak).toBe(0);
    expect(s.badges).toHaveLength(13); // times_master is hidden for unknown grades
    expect(s.badges.every((b) => b.earned === false)).toBe(true);
  });

  it("computes level and progress from total XP and marks the daily goal reached", () => {
    const childId = "summary-child";
    awardActivityXp(childId, "a", 150, "r1");
    awardActivityXp(childId, "b", 100, "r2");
    const s = getGamificationSummary(childId);
    expect(s.xpTotal).toBe(250);
    expect(s.xpToday).toBe(250);
    expect(s.level).toBe(3); // floor(250 / 100) + 1
    expect(s.levelProgress).toBe(50);
    expect(s.goalReachedToday).toBe(true);
    expect(s.badges.find((b) => b.code === "xp_500")?.earned).toBe(false);
  });

  it("marks the xp_500 badge earned after 500 XP", () => {
    const childId = "summary-500";
    awardActivityXp(childId, "a", 150, "r1");
    awardActivityXp(childId, "b", 150, "r2");
    awardActivityXp(childId, "c", 150, "r3");
    awardActivityXp(childId, "d", 50, "r4");
    const s = getGamificationSummary(childId);
    expect(s.level).toBe(6);
    expect(s.levelProgress).toBe(0);
    expect(s.badges.find((b) => b.code === "xp_500")?.earned).toBe(true);
    expect(s.badges.find((b) => b.code === "first_steps")?.earned).toBe(true);
  });
});

describe("daily goal as a question count (phase 5)", () => {
  it("defaults to an XP goal and switches to questions, keeping both values", () => {
    insertChild("qgoal-child");
    expect(getDailyGoalConfig("qgoal-child")).toEqual({ type: "xp", xpGoal: 40, questionsGoal: 20 });
    expect(setDailyGoalConfig("qgoal-child", "questions", 30)).toEqual({
      type: "questions",
      xpGoal: 40,
      questionsGoal: 30,
    });
    expect(setDailyGoalConfig("qgoal-child", "questions", 999).questionsGoal).toBe(200);
    expect(setDailyGoalConfig("qgoal-child", "xp", 60)).toEqual({
      type: "xp",
      xpGoal: 60,
      questionsGoal: 200,
    });
  });

  it("counts today's finished session questions and reaches a question goal", () => {
    insertChild("qcount-child");
    setDailyGoalConfig("qcount-child", "questions", 10);
    const now = new Date().toISOString();
    const ins = getDb().prepare(
      "INSERT INTO practice_sessions (id, folder_id, child_id, mode, score, total, stars_earned, duration_sec, created_at) VALUES (?, NULL, ?, 'quiz', ?, ?, 0, 60, ?)"
    );
    ins.run("qs-1", "qcount-child", 6, 8, now);
    ins.run("qs-2", "qcount-child", 4, 5, now);
    ins.run("qs-old", "qcount-child", 9, 9, "2020-01-01T00:00:00.000Z");
    expect(questionsToday("qcount-child")).toBe(13);
    const s = getGamificationSummary("qcount-child");
    expect(s.dailyGoalType).toBe("questions");
    expect(s.questionsToday).toBe(13);
    expect(s.goalCurrent).toBe(13);
    expect(s.goalTarget).toBe(10);
    expect(s.goalPct).toBe(100);
    expect(s.goalReachedToday).toBe(true);
  });
});

describe("awardHomeworkXp", () => {
  it("pays by result once per homework", () => {
    const childId = "homework-xp";
    expect(awardHomeworkXp(childId, "hw-1", 91, 11)).toBe(20); // ~10 correct x2
    expect(awardHomeworkXp(childId, "hw-1", 91, 11)).toBe(0); // no double pay
    expect(awardHomeworkXp(childId, "hw-2", 50, 5)).toBe(5); // 2.5 x2
    expect(awardHomeworkXp(childId, "hw-3", 0, 10)).toBe(0);
    expect(xpTotal(childId, "homework")).toBe(25);
  });
});
