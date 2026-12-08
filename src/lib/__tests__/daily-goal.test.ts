import { describe, expect, it } from "vitest";
import { clampDailyGoal, dailyGoalProgress, normalizeDailyGoalType } from "../daily-goal";
import { msUntilReminder, reminderMinutes, shouldShowReminder } from "../reminder";

describe("daily goal clamping", () => {
  it("clamps XP goals to 10..300 and question goals to 5..200", () => {
    expect(clampDailyGoal("xp", 5)).toBe(10);
    expect(clampDailyGoal("xp", 500)).toBe(300);
    expect(clampDailyGoal("xp", 60.4)).toBe(60);
    expect(clampDailyGoal("questions", 1)).toBe(5);
    expect(clampDailyGoal("questions", 999)).toBe(200);
    expect(clampDailyGoal("questions", 25)).toBe(25);
  });
  it("falls back to defaults for non-finite input and unknown types", () => {
    expect(clampDailyGoal("xp", Number.NaN)).toBe(40);
    expect(clampDailyGoal("questions", Number.POSITIVE_INFINITY)).toBe(20);
    expect(normalizeDailyGoalType("questions")).toBe("questions");
    expect(normalizeDailyGoalType("bogus")).toBe("xp");
    expect(normalizeDailyGoalType(undefined)).toBe("xp");
  });
});

describe("daily goal progress", () => {
  const base = { xpToday: 30, questionsToday: 12, xpGoal: 40, questionsGoal: 20 };
  it("tracks XP goals from xpToday", () => {
    const p = dailyGoalProgress({ ...base, type: "xp" });
    expect(p).toMatchObject({ current: 30, target: 40, pct: 75, remaining: 10, reached: false });
  });
  it("tracks question goals from questionsToday, ignoring XP", () => {
    const p = dailyGoalProgress({ ...base, type: "questions", xpToday: 999 });
    expect(p).toMatchObject({ current: 12, target: 20, pct: 60, remaining: 8, reached: false, unitLabel: "سؤال" });
  });
  it("caps pct at 100 and marks reached at/over target", () => {
    const p = dailyGoalProgress({ ...base, type: "questions", questionsToday: 35 });
    expect(p).toMatchObject({ current: 35, pct: 100, remaining: 0, reached: true });
    expect(dailyGoalProgress({ ...base, type: "xp", xpToday: 40 }).reached).toBe(true);
  });
  it("never goes negative", () => {
    const p = dailyGoalProgress({ ...base, type: "xp", xpToday: -5 });
    expect(p).toMatchObject({ current: 0, pct: 0, remaining: 40, reached: false });
  });
});

describe("local reminder logic", () => {
  it("parses HH:MM and rejects malformed times", () => {
    expect(reminderMinutes("17:00")).toBe(1020);
    expect(reminderMinutes("09:30")).toBe(570);
    expect(reminderMinutes("25:00")).toBeNull();
    expect(reminderMinutes("")).toBeNull();
  });
  const ok = {
    enabled: true,
    permission: "granted",
    nowMinutes: 18 * 60,
    time: "17:00",
    lastShownDay: "2026-12-07",
    today: "2026-12-08",
    dueCount: 5,
  };
  it("shows after the chosen time when review is waiting", () => {
    expect(shouldShowReminder(ok)).toBe(true);
    expect(shouldShowReminder({ ...ok, dueCount: -1 })).toBe(true); // unknown count still reminds
  });
  it("stays quiet when disabled, unpermitted, early, already shown, or nothing due", () => {
    expect(shouldShowReminder({ ...ok, enabled: false })).toBe(false);
    expect(shouldShowReminder({ ...ok, permission: "denied" })).toBe(false);
    expect(shouldShowReminder({ ...ok, permission: "default" })).toBe(false);
    expect(shouldShowReminder({ ...ok, nowMinutes: 16 * 60 })).toBe(false);
    expect(shouldShowReminder({ ...ok, lastShownDay: ok.today })).toBe(false);
    expect(shouldShowReminder({ ...ok, dueCount: 0 })).toBe(false);
  });
  it("computes the wait until today's reminder, null once passed", () => {
    const now = new Date(2026, 11, 8, 16, 30, 0);
    expect(msUntilReminder(now, "17:00")).toBe(30 * 60 * 1000);
    expect(msUntilReminder(now, "16:00")).toBeNull();
    expect(msUntilReminder(now, "bogus")).toBeNull();
  });
});
