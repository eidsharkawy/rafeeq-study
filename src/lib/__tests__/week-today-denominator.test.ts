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
