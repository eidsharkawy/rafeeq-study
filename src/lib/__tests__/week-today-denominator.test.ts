import { describe, expect, it } from "vitest";
import { scoreChildWeek, type DayActivity } from "../sibling-competition-core";

const act = (day: string, answered: number, correct: number): DayActivity =>
  ({ day, answered, correct, sets: 1 });
// Sat 2026-12-12 .. Thu 2026-12-17; goal 20.
const fiveDays88 = [
  act("2026-12-12", 20, 18), act("2026-12-13", 20, 18), act("2026-12-14", 20, 17),
  act("2026-12-15", 20, 18), act("2026-12-16", 20, 17),
]; // points 90,90,85,90,85 -> mean 88

describe("unfinished today never drags the week score down", () => {
  it("no activity yet today: yesterday's 88 stands on Thursday morning", () => {
    const w = scoreChildWeek("hazem", "الصف الثاني الإعدادي", "2026-12-12", fiveDays88, 6, 20, "2026-12-17");
    expect(w.score).toBe(88);
    expect(w.elapsed_days).toBe(5);
  });

  it("activity today: today joins the denominator", () => {
    const w = scoreChildWeek("hazem", "الصف الثاني الإعدادي", "2026-12-12",
      [...fiveDays88, act("2026-12-17", 20, 20)], 6, 20, "2026-12-17");
    expect(w.elapsed_days).toBe(6);
    expect(w.score).toBe(90); // (440 + 100) / 6
  });

  it("listening-only today also counts as activity", () => {
    const w = scoreChildWeek("hazem", "الصف الثاني الإعدادي", "2026-12-12",
      [...fiveDays88, { day: "2026-12-17", answered: 0, correct: 0, sets: 0, listeningXp: 20 }],
      6, 20, "2026-12-17");
    expect(w.elapsed_days).toBe(6);
  });

  it("a finished day with no activity stays zero (Friday/final result)", () => {
    const w = scoreChildWeek("hazem", "الصف الثاني الإعدادي", "2026-12-12", fiveDays88, 6, 20, "2026-12-18");
    expect(w.elapsed_days).toBe(6);
    expect(w.score).toBe(73.3); // 440 / 6 once Thursday has finished
  });

  it("mid-week morning: today excluded, finished missed day still zero", () => {
    const w = scoreChildWeek("x", "الصف الرابع الابتدائي", "2026-12-12",
      [act("2026-12-12", 20, 20)], 3, 20, "2026-12-14");
    expect(w.elapsed_days).toBe(2); // Sat counted, Sun missed = 0, Mon (today) not yet
    expect(w.score).toBe(50);
  });
});

describe("week-start boundary: the denominator never reaches 0 (Saturday NaN regression)", () => {
  // Week of Sat 2026-12-19 .. Thu 2026-12-24, Friday 2026-12-25; goal 20.
  const SAT = "2026-12-19";

  it("Saturday morning, child with no activity at all: elapsed_days stays 1, score 0 and finite", () => {
    const w = scoreChildWeek("idle", "الصف الثاني الإعدادي", SAT, [], 1, 20, SAT);
    expect(w.elapsed_days).toBe(1);
    expect(w.score).toBe(0);
    expect(Number.isFinite(w.score)).toBe(true);
    // The invariant every consumer relies on: score is the mean of the
    // first elapsed_days day-points — with elapsed_days = 0 this mean
    // was 0/0 = NaN and poisoned the sibling-competition server test
    // (and any consumer averaging over elapsed_days) every Saturday.
    const pts = w.days.slice(0, w.elapsed_days).map((d) => d.points);
    expect(w.score).toBeCloseTo(pts.reduce((s, x) => s + x, 0) / w.elapsed_days, 1);
  });

  it("Saturday with solving activity: today counts in full", () => {
    const w = scoreChildWeek("active", "الصف الثاني الإعدادي", SAT, [act(SAT, 20, 18)], 1, 20, SAT);
    expect(w.elapsed_days).toBe(1);
    expect(w.score).toBe(90);
  });

  it("Saturday listening-only counts as activity, elapsed stays 1, score is the listening bonus", () => {
    const w = scoreChildWeek("listener", "الصف الثاني الإعدادي", SAT,
      [{ day: SAT, answered: 0, correct: 0, sets: 0, listeningXp: 20 }], 1, 20, SAT);
    expect(w.elapsed_days).toBe(1);
    expect(w.score).toBe(10);
    expect(Number.isFinite(w.score)).toBe(true);
  });

  it("Sunday morning: inactive today excluded, Saturday's score stands alone", () => {
    const w = scoreChildWeek("x", "الصف الرابع الابتدائي", SAT, [act(SAT, 20, 20)], 2, 20, "2026-12-20");
    expect(w.elapsed_days).toBe(1);
    expect(w.score).toBe(100);
  });

  it("no activity all week, seen on Thursday: finished days are zero, score 0 and finite", () => {
    const w = scoreChildWeek("idle", "الصف الثاني الإعدادي", SAT, [], 6, 20, "2026-12-24");
    expect(w.score).toBe(0);
    expect(Number.isFinite(w.score)).toBe(true);
    expect(w.elapsed_days).toBeGreaterThanOrEqual(1);
  });

  it("Friday (week finished): all six days in the denominator, no-activity child scores 0", () => {
    const w = scoreChildWeek("idle", "الصف الثاني الإعدادي", SAT, [], 6, 20, "2026-12-25");
    expect(w.elapsed_days).toBe(6);
    expect(w.score).toBe(0);
  });
});
