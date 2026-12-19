import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-sibling-competition-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

import { afterAll, describe, expect, it } from "vitest";
import { getDb, closeDb } from "../db";
import {
  canChildView,
  competitionDays,
  competitionTargetForChild,
  competitionWeekKey,
  dailyTargetForGrade,
  elapsedCompetitionDays,
  isWeekFinished,
  pickPair,
  scoreChildWeek,
  scoreDay,
  weekOutcome,
  weekStatus,
  type DayActivity,
} from "../sibling-competition-core";
import {
  ensureSiblingCompetitionSchema,
  getSiblingCompetitionForChild,
  getSiblingCompetitionForParent,
} from "../sibling-competition";

afterAll(() => {
  closeDb();
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // ignore transient Windows file lock
  }
});

// Riyadh noon: 2026-12-12 Sat, 12-17 Thu, 12-18 Fri, 12-19 Sat.
const at = (day: string, time = "12:00:00") => Date.parse(`${day}T${time}+03:00`);
const act = (day: string, answered: number, correct: number, sets = 1): DayActivity => ({
  day,
  answered,
  correct,
  sets,
});
const PREP = "الصف الثاني الإعدادي"; // Hazem
const PRIMARY = "الصف الرابع الابتدائي"; // Hudhaifa

describe("competition week calendar (Sat-Thu, Friday excluded, Riyadh)", () => {
  it("starts every week on Saturday, Friday belongs to the finished week", () => {
    expect(competitionWeekKey(at("2026-12-12"))).toBe("2026-12-12"); // Sat
    expect(competitionWeekKey(at("2026-12-13"))).toBe("2026-12-12"); // Sun
    expect(competitionWeekKey(at("2026-12-17"))).toBe("2026-12-12"); // Thu
    expect(competitionWeekKey(at("2026-12-18"))).toBe("2026-12-12"); // Fri -> same week, finished
    expect(competitionWeekKey(at("2026-12-19"))).toBe("2026-12-19"); // next Sat
  });

  it("has exactly six scoring days and never Friday", () => {
    expect(competitionDays("2026-12-12")).toEqual([
      "2026-12-12",
      "2026-12-13",
      "2026-12-14",
      "2026-12-15",
      "2026-12-16",
      "2026-12-17",
    ]);
  });

  it("uses Riyadh boundaries, not UTC", () => {
    // 2026-12-12T01:00+03:00 is still 2026-12-11 (Friday) in UTC.
    expect(competitionWeekKey(at("2026-12-12", "01:00:00"))).toBe("2026-12-12");
    expect(weekStatus(at("2026-12-18", "00:30:00")).is_friday).toBe(true);
    expect(weekStatus(at("2026-12-17", "23:30:00")).phase).toBe("live");
  });

  it("counts days left excluding Friday; Friday is finished/results", () => {
    expect(weekStatus(at("2026-12-12")).days_left).toBe(6); // Sat
    expect(weekStatus(at("2026-12-17")).days_left).toBe(1); // Thu, last day
    const fri = weekStatus(at("2026-12-18"));
    expect(fri).toMatchObject({ is_friday: true, phase: "finished", days_left: 0, next_week_key: "2026-12-19" });
    expect(isWeekFinished("2026-12-12", at("2026-12-17"))).toBe(false);
    expect(isWeekFinished("2026-12-12", at("2026-12-18"))).toBe(true);
  });
});

describe("level-normalized fair scoring", () => {
  it("gives the younger child a lower daily target", () => {
    expect(dailyTargetForGrade(PREP)).toBe(40);
    expect(dailyTargetForGrade(PRIMARY)).toBe(25);
    expect(dailyTargetForGrade("KG2")).toBe(15);
    expect(dailyTargetForGrade("")).toBe(30);
  });

  it("lets the younger child win with fewer raw answers", () => {
    const days = competitionDays("2026-12-12");
    // Hazem: 35/day at 80% accuracy (210 raw). Hudhaifa: 25/day at 90% (150 raw).
    const hazem = scoreChildWeek("ch-4b858222", PREP, "2026-12-12", days.map((d) => act(d, 35, 28)));
    const hudhaifa = scoreChildWeek("child-default", PRIMARY, "2026-12-12", days.map((d) => act(d, 25, 23)));
    expect(hudhaifa.answered).toBeLessThan(hazem.answered);
    expect(hudhaifa.score).toBeGreaterThan(hazem.score);
    expect(weekOutcome(hazem, hudhaifa)).toEqual({ kind: "leader", child_id: "child-default" });
  });

  it("caps the day at the target so grinding adds nothing", () => {
    const atTarget = scoreDay(act("2026-12-12", 25, 25), 25);
    const grind = scoreDay(act("2026-12-12", 200, 200), 25);
    expect(atTarget.points).toBe(100);
    expect(grind.points).toBe(100);
    // Extra volume with worse accuracy cannot beat a clean target day.
    expect(scoreDay(act("2026-12-12", 200, 100), 25).points).toBeLessThan(100);
  });

  it("zero accuracy earns zero points — no guaranteed floor", () => {
    expect(scoreDay(act("2026-12-12", 40, 0), 40).points).toBe(0);
    expect(scoreDay(act("2026-12-12", 200, 0), 40).points).toBe(0);
    // Accuracy carries full weight at the target: 70% -> 70, 46% -> 46.
    expect(scoreDay(act("2026-12-12", 100, 70), 40).points).toBe(70);
    expect(scoreDay(act("2026-12-12", 100, 46), 40).points).toBe(46);
  });

  it("uses the child's configured daily questions goal as the target", () => {
    expect(competitionTargetForChild(PREP, 20)).toBe(20);
    expect(competitionTargetForChild("KG1", 10)).toBe(10);
    expect(competitionTargetForChild(PREP, 999)).toBe(200);
    expect(competitionTargetForChild(PREP, null)).toBe(40); // grade fallback
    expect(competitionTargetForChild(PREP, 0)).toBe(40);
    const week = scoreChildWeek("x", PREP, "2026-12-12", [act("2026-12-12", 20, 20)], 1, 20);
    expect(week.target).toBe(20);
    expect(week.score).toBe(100);
  });

  it("rewards accuracy within the same effort", () => {
    expect(scoreDay(act("2026-12-12", 25, 25), 25).points).toBeGreaterThan(
      scoreDay(act("2026-12-12", 25, 10), 25).points
    );
    // A single lucky answer is not a big day.
    expect(scoreDay(act("2026-12-12", 1, 1), 25).points).toBeLessThan(5);
  });

  it("ignores Friday activity completely", () => {
    const fridayOnly = scoreChildWeek("child-default", PRIMARY, "2026-12-12", [
      act("2026-12-18", 100, 100), // Friday
    ]);
    expect(fridayOnly.score).toBe(0);
    expect(fridayOnly.answered).toBe(0);
  });

  it("missed days score 0 with no penalty and the week is still winnable", () => {
    const days = competitionDays("2026-12-12");
    // Hudhaifa misses Sat+Sun, then perfect Mon-Thu.
    const hudhaifa = scoreChildWeek("child-default", PRIMARY, "2026-12-12", days.slice(2).map((d) => act(d, 25, 25)));
    // Hazem plays every day at half his target, perfect accuracy.
    const hazem = scoreChildWeek("ch-4b858222", PREP, "2026-12-12", days.map((d) => act(d, 20, 20)));
    expect(hudhaifa.days[0].points).toBe(0);
    expect(hudhaifa.score).toBeCloseTo(66.7, 1);
    expect(weekOutcome(hazem, hudhaifa)).toEqual({ kind: "leader", child_id: "child-default" });
  });

  it("detects tie and nobody-played", () => {
    const days = competitionDays("2026-12-12");
    const a = scoreChildWeek("a", PRIMARY, "2026-12-12", days.map((d) => act(d, 25, 20)));
    const b = scoreChildWeek("b", PRIMARY, "2026-12-12", days.map((d) => act(d, 25, 20)));
    expect(weekOutcome(a, b)).toEqual({ kind: "tie" });
    const empty = scoreChildWeek("c", PRIMARY, "2026-12-12", []);
    expect(weekOutcome(empty, scoreChildWeek("d", PREP, "2026-12-12", []))).toEqual({ kind: "none" });
  });
});

describe("elapsed-days weekly average (future days never count as zero)", () => {
  it("counts elapsed scoring days Sat=1 … Mon=3 … Thu/Fri=6, Friday adds nothing", () => {
    expect(elapsedCompetitionDays("2026-12-12", at("2026-12-12"))).toBe(1); // Sat
    expect(elapsedCompetitionDays("2026-12-12", at("2026-12-13"))).toBe(2); // Sun
    expect(elapsedCompetitionDays("2026-12-12", at("2026-12-14"))).toBe(3); // Mon
    expect(elapsedCompetitionDays("2026-12-12", at("2026-12-17"))).toBe(6); // Thu
    expect(elapsedCompetitionDays("2026-12-12", at("2026-12-18"))).toBe(6); // Fri excluded
    expect(elapsedCompetitionDays("2026-12-12", at("2026-12-25"))).toBe(6); // past week
    expect(elapsedCompetitionDays("2026-12-19", at("2026-12-14"))).toBe(0); // future week
  });

  it("week start: Saturday with no activity that day keeps elapsed_days at 1, never 0", () => {
    const days = competitionDays("2026-12-12");
    const w = scoreChildWeek("ch-4b858222", PREP, "2026-12-12", [], 1, undefined, days[0]);
    expect(w.elapsed_days).toBe(1);
    expect(w.score).toBe(0);
    expect(Number.isFinite(w.score)).toBe(true);
  });

  it("averages only elapsed days at week start, middle and end, same for both siblings", () => {
    const days = competitionDays("2026-12-12");
    // Hazem (prep, target 40): Sat missed, then perfect Sun+Mon.
    const hazemActs = [act(days[1], 40, 40), act(days[2], 40, 40)];
    // Saturday: only Saturday counts (0), Sunday's future work is not in yet.
    expect(scoreChildWeek("ch-4b858222", PREP, "2026-12-12", hazemActs, 1, undefined, days[0]).score).toBe(0);
    // Monday: (0 + 100 + 100) / 3, not / 6.
    const mon = scoreChildWeek("ch-4b858222", PREP, "2026-12-12", hazemActs, 3, undefined, days[2]);
    expect(mon.score).toBeCloseTo(66.7, 1);
    expect(mon.elapsed_days).toBe(3);
    // Hudhaifa (primary, target 25) perfect Sat+Sun, missed Mon: same /3 rule.
    const hudhaifa = scoreChildWeek(
      "child-default",
      PRIMARY,
      "2026-12-12",
      [act(days[0], 25, 25), act(days[1], 25, 25)],
      3, undefined, "2026-12-18" // Monday finished with no activity: zero counts
    );
    expect(hudhaifa.score).toBeCloseTo(66.7, 1);
    // Thursday/Friday final: all six days, (0+100+100+0+0+0)/6.
    expect(scoreChildWeek("ch-4b858222", PREP, "2026-12-12", hazemActs, 6, undefined, "2026-12-18").score).toBeCloseTo(33.3, 1);
    // Default (finished week) stays the full six-day average.
    expect(scoreChildWeek("ch-4b858222", PREP, "2026-12-12", hazemActs, 6, undefined, "2026-12-18").score).toBeCloseTo(33.3, 1);
    // Friday activity still never counts, even in the final average.
    const fri = scoreChildWeek("ch-4b858222", PREP, "2026-12-12", [...hazemActs, act("2026-12-18", 100, 100)], 6, undefined, "2026-12-18");
    expect(fri.score).toBeCloseTo(33.3, 1);
  });

  it("exposes today_points next to the weekly score in the card", () => {
    const card = fs.readFileSync(
      path.join(process.cwd(), "src/components/SiblingCompetitionCard.tsx"),
      "utf8"
    );
    expect(card).toContain("نقاط اليوم {p.today_points} من ١٠٠");
    expect(card).toContain("sibling-today-points-");
    expect(card).toContain("نتيجة الأسبوع من ١٠٠");
  });
});

describe("pair selection and ownership", () => {
  it("picks Hazem vs Hudhaifa when both are in the family", () => {
    const kids = [{ id: "kid-x" }, { id: "child-default" }, { id: "ch-4b858222" }];
    expect(pickPair(kids)?.map((k) => k.id)).toEqual(["ch-4b858222", "child-default"]);
    expect(pickPair([{ id: "a" }, { id: "b" }, { id: "c" }])?.map((k) => k.id)).toEqual(["a", "b"]);
    expect(pickPair([{ id: "a" }])).toBeNull();
  });

  it("only family members can view", () => {
    expect(canChildView("ch-4b858222", ["ch-4b858222", "child-default"])).toBe(true);
    expect(canChildView("outsider", ["ch-4b858222", "child-default"])).toBe(false);
  });
});

describe("server computation from real activity (temp DB)", () => {
  it("scores from practice/challenge/tt rows, excludes Friday, snapshots history, enforces ownership", () => {
    const db = getDb();
    ensureSiblingCompetitionSchema();
    const now = new Date().toISOString();
    db.prepare(
      "INSERT OR IGNORE INTO parents (id, email, name, role, status, created_at, last_login_at) VALUES (?, ?, ?, 'parent', 'active', ?, ?)"
    ).run("parent-sib", "sib@example.test", "ولي أمر", now, now);
    db.prepare(
      "INSERT OR IGNORE INTO parents (id, email, name, role, status, created_at, last_login_at) VALUES (?, ?, ?, 'parent', 'active', ?, ?)"
    ).run("parent-other", "other@example.test", "ولي أمر آخر", now, now);
    const kid = db.prepare(
      "INSERT OR IGNORE INTO children (id, parent_id, name, grade_level, avatar, color, sort_order, created_at) VALUES (?, ?, ?, ?, '🦁', '#E05A2B', ?, ?)"
    );
    kid.run("ch-4b858222", "parent-sib", "حازم", PREP, 1, now);
    kid.run("child-default", "parent-sib", "حذيفة", PRIMARY, 2, now);
    // Fresh DBs seed child-default under parent-owner; move him to the test family.
    db.prepare("UPDATE children SET parent_id = ?, name = ?, grade_level = ?, sort_order = 2 WHERE id = ?").run(
      "parent-sib",
      "حذيفة",
      PRIMARY,
      "child-default"
    );
    kid.run("kid-other", "parent-other", "غريب", PRIMARY, 1, now);

    // Activity in a finished past week relative to whenever tests run:
    // use the week before the current competition week.
    const status = weekStatus();
    const pastWeek = competitionDays(status.week_key)[0];
    const prevSat = new Date(`${pastWeek}T12:00:00+03:00`).getTime() - 7 * 24 * 60 * 60 * 1000;
    const prevDays = competitionDays(new Date(prevSat).toISOString().slice(0, 10) === pastWeek ? pastWeek : competitionWeekKey(prevSat));
    const friAfter = prevDays[5]; // Thursday; Friday is +1 day
    const friday = new Date(`${friAfter}T12:00:00+03:00`).getTime() + 24 * 60 * 60 * 1000;
    const iso = (day: string) => new Date(`${day}T10:00:00+03:00`).toISOString();

    const session = db.prepare(
      "INSERT INTO practice_sessions (id, folder_id, child_id, mode, score, total, stars_earned, duration_sec, created_at) VALUES (?, NULL, ?, 'quiz', ?, ?, 0, 60, ?)"
    );
    // Hudhaifa: full target, high accuracy, every scoring day.
    prevDays.forEach((d, i) => session.run(`sib-h-${i}`, "child-default", 23, 25, iso(d)));
    // Hazem: more raw answers, lower target ratio.
    prevDays.forEach((d, i) => session.run(`sib-z-${i}`, "ch-4b858222", 28, 35, iso(d)));
    // Friday grind for Hazem must not count.
    session.run("sib-z-fri", "ch-4b858222", 100, 100, new Date(friday).toISOString());

    const view = getSiblingCompetitionForChild("child-default");
    expect(view).not.toBeNull();
    expect(view!.current.players.map((p) => p.id)).toEqual(["ch-4b858222", "child-default"]);
    // Live week: elapsed-days average + today's points beside the weekly score
    // (Friday is rest day: today_points is null there, elapsed stays 6).
    for (const p of view!.current.players) {
      // Unfinished today with no activity yet is excluded from the denominator.
      const calElapsed = elapsedCompetitionDays(view!.current.week_key);
      expect(p.elapsed_days).toBeGreaterThanOrEqual(Math.max(0, calElapsed - 1));
      expect(p.elapsed_days).toBeLessThanOrEqual(calElapsed);
      if (view!.is_friday) {
        expect(p.today_points).toBeNull();
        expect(p.elapsed_days).toBe(6);
      } else {
        expect(p.today_points).toBe(p.days.find((d) => d.day === view!.today)?.points);
      }
      const elapsedPts = p.days.slice(0, p.elapsed_days).map((d) => d.points);
      expect(p.score).toBeCloseTo(elapsedPts.reduce((s, x) => s + x, 0) / p.elapsed_days, 1);
    }
    const past = view!.history[0];
    expect(past.finished).toBe(true);
    const [hazem, hudhaifa] = past.players;
    expect(hudhaifa.answered).toBe(150);
    expect(hazem.answered).toBe(210); // Friday's 100 excluded
    expect(past.winner_id).toBe("child-default");

    // Finished week snapshot stored once (idempotent on re-view).
    getSiblingCompetitionForChild("ch-4b858222");
    const snaps = db
      .prepare("SELECT COUNT(*) AS c FROM sibling_competition_weeks WHERE parent_id = ? AND week_key = ?")
      .get("parent-sib", past.week_key) as { c: number };
    expect(snaps.c).toBe(1);

    // Parent sees only own children; other parent has <2 kids -> null.
    const parentView = getSiblingCompetitionForParent("parent-sib");
    expect(parentView!.current.players.map((p) => p.name)).toEqual(["حازم", "حذيفة"]);
    expect(getSiblingCompetitionForParent("parent-other")).toBeNull();
    // A child from another family never sees this family's competition.
    expect(getSiblingCompetitionForChild("kid-other")).toBeNull();
    expect(getSiblingCompetitionForChild("does-not-exist")).toBeNull();
  });
});
