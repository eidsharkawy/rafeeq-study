import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-family-challenge-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

import { afterAll, describe, expect, it } from "vitest";
import { getDb, closeDb } from "../db";
import { scoreChildWeek } from "../sibling-competition-core";
import {
  checkPrizeClaim,
  DEFAULT_PRIZE_OPTIONS,
  isPrizeWeekKey,
  rankFamily,
  validatePrizeOptions,
} from "../family-challenge-core";
import {
  chooseFamilyPrize,
  ensureFamilyChallengeSchema,
  getFamilyChallengeForChild,
  getFamilyChallengeForParent,
  markFamilyPrizeDelivered,
  setFamilyPrizeOptions,
} from "../family-challenge";

afterAll(() => {
  closeDb();
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // ignore transient Windows file lock
  }
});

// Sat 2026-12-19 noon Riyadh: current week 12-19, previous (finished) 12-12..17.
const MS = Date.parse("2026-12-19T12:00:00+03:00");
const PREV_DAYS = ["2026-12-12", "2026-12-13", "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17"];

describe("family ranking core (fair points, ties share rank)", () => {
  it("younger child tops the table with fewer raw answers; tie shares rank 1", () => {
    const days = PREV_DAYS.map((day) => ({ day, answered: 0, correct: 0, sets: 1 }));
    const prep = scoreChildWeek("prep", "الصف الثاني الإعدادي", "2026-12-12",
      days.map((d) => ({ ...d, answered: 35, correct: 28 })));
    const primary = scoreChildWeek("primary", "الصف الرابع الابتدائي", "2026-12-12",
      days.map((d) => ({ ...d, answered: 25, correct: 23 })));
    const primary2 = scoreChildWeek("primary2", "الصف الرابع الابتدائي", "2026-12-12",
      days.map((d) => ({ ...d, answered: 25, correct: 23 })));
    const ranked = rankFamily([
      { child: { id: "prep" }, score: prep },
      { child: { id: "primary" }, score: primary },
      { child: { id: "primary2" }, score: primary2 },
    ]);
    expect(ranked.map((r) => [r.child.id, r.rank, r.isLeader])).toEqual([
      ["primary", 1, true],
      ["primary2", 1, true],
      ["prep", 3, false],
    ]);
    expect(primary.answered).toBeLessThan(prep.answered);
  });

  it("nobody played -> no leader", () => {
    const empty = scoreChildWeek("a", "الصف الرابع الابتدائي", "2026-12-12", []);
    expect(rankFamily([{ child: { id: "a" }, score: empty }])[0].isLeader).toBe(false);
  });

  it("default prize options are the family's five rewards", () => {
    expect([...DEFAULT_PRIZE_OPTIONS]).toEqual([
      "🍔 عزومة على وجبة من بره",
      "⚽ يروح الملعب يوم الجمعة",
      "🎮 يلعب بلايستيشن يوم الخميس",
      "💵 ياخد 10 ريال",
      "📱 يلعب شوية على الجوال",
    ]);
    expect(validatePrizeOptions([...DEFAULT_PRIZE_OPTIONS]).ok).toBe(true);
  });

  it("prize options validation and week keys", () => {
    expect(validatePrizeOptions(["فيلم", "أكلة"])).toEqual({ ok: true, options: ["فيلم", "أكلة"] });
    expect(validatePrizeOptions(["واحدة بس"]).ok).toBe(false);
    expect(validatePrizeOptions(["أ", "ب", "ج", "د", "هـ", "و"]).ok).toBe(false);
    expect(validatePrizeOptions(["مكررة", "مكررة"]).ok).toBe(false);
    expect(isPrizeWeekKey("2026-12-12", MS)).toBe(true); // Saturday, last week
    expect(isPrizeWeekKey("2026-12-13", MS)).toBe(false); // Sunday
    expect(isPrizeWeekKey("2026-12-26", MS)).toBe(false); // future
    expect(isPrizeWeekKey("2026-11-07", MS)).toBe(false); // too old
  });

  it("claim rules: finished week + winner + offered option + once", () => {
    const base = {
      weekKey: "2026-12-12",
      childId: "w",
      winners: ["w"],
      options: ["فيلم", "أكلة"],
      chosenOption: "فيلم",
      alreadyChosen: false,
      ms: MS,
    };
    expect(checkPrizeClaim(base).ok).toBe(true);
    expect(checkPrizeClaim({ ...base, childId: "loser" })).toMatchObject({ ok: false, status: 403 });
    expect(checkPrizeClaim({ ...base, alreadyChosen: true })).toMatchObject({ ok: false, status: 409 });
    expect(checkPrizeClaim({ ...base, chosenOption: "مش معروضة" })).toMatchObject({ ok: false, status: 400 });
    expect(
      checkPrizeClaim({ ...base, weekKey: "2026-12-19", winners: ["w"] })
    ).toMatchObject({ ok: false, status: 409 }); // current week not finished
  });
});

describe("family challenge server (temp DB)", () => {
  it("whole-family standings, winner chooses, parent delivers, ownership", () => {
    const db = getDb();
    ensureFamilyChallengeSchema();
    const now = new Date(MS).toISOString();
    const kid = db.prepare(
      "INSERT INTO children (id, parent_id, name, grade_level, avatar, color, sort_order, created_at) VALUES (?, ?, ?, ?, '🦁', '#E05A2B', ?, ?)"
    );
    kid.run("fc-prep", "parent-fc", "حازم", "الصف الثاني الإعدادي", 1, now);
    kid.run("fc-primary", "parent-fc", "حذيفة", "الصف الرابع الابتدائي", 2, now);
    kid.run("fc-kg", "parent-fc", "الصغير", "KG2", 3, now);
    kid.run("fc-other", "parent-fc-other", "غريب", "الصف الرابع الابتدائي", 1, now);

    const session = db.prepare(
      "INSERT INTO practice_sessions (id, folder_id, child_id, mode, score, total, stars_earned, duration_sec, created_at) VALUES (?, NULL, ?, 'quiz', ?, ?, 0, 60, ?)"
    );
    const iso = (day: string) => new Date(`${day}T10:00:00+03:00`).toISOString();
    PREV_DAYS.forEach((d, i) => {
      session.run(`fc-z-${i}`, "fc-prep", 28, 35, iso(d));
      session.run(`fc-h-${i}`, "fc-primary", 23, 25, iso(d));
      session.run(`fc-k-${i}`, "fc-kg", 8, 10, iso(d));
    });
    // Friday grind must not change the result.
    session.run("fc-z-fri", "fc-prep", 100, 100, iso("2026-12-18"));

    // Parent reward title is suggested to the parent only.
    db.prepare(
      `INSERT INTO parent_rewards (id, parent_id, child_id, title, kind, target, baseline, status, created_at)
       VALUES ('fc-reward', 'parent-fc', 'fc-primary', 'لعبة جديدة', 'stars', 100, 0, 'active', ?)`
    ).run(now);

    const parentView = getFamilyChallengeForParent("parent-fc", MS)!;
    expect(parentView.previous.standings.map((s) => s.id)).toEqual(["fc-primary", "fc-prep", "fc-kg"]);
    expect(parentView.previous.winner_ids).toEqual(["fc-primary"]);
    expect(parentView.previous.prize.custom_options).toBe(false);
    expect(parentView.reward_suggestions.map((r) => r.title)).toContain("لعبة جديدة");

    const childView = getFamilyChallengeForChild("fc-kg", MS)!;
    expect(childView.me).toBe("fc-kg");
    expect(childView.reward_suggestions).toEqual([]);
    expect(getFamilyChallengeForChild("fc-other", MS)!.previous.standings).toHaveLength(1);
    expect(getFamilyChallengeForParent("parent-nobody", MS)).toBeNull();

    // Non-winner cannot choose; winner chooses a default option once.
    expect(chooseFamilyPrize("fc-prep", "2026-12-12", parentView.previous.prize.options[0], MS))
      .toMatchObject({ ok: false, status: 403 });
    const option = parentView.previous.prize.options[1];
    expect(chooseFamilyPrize("fc-primary", "2026-12-12", option, MS)).toEqual({ ok: true, option });
    expect(chooseFamilyPrize("fc-primary", "2026-12-12", option, MS)).toMatchObject({ ok: false, status: 409 });

    // Options freeze after a choice; delivery is parent-only per own child.
    expect(setFamilyPrizeOptions("parent-fc", "2026-12-12", ["أ", "ب"], MS)).toMatchObject({ ok: false, status: 409 });
    expect(markFamilyPrizeDelivered("parent-fc-other", "2026-12-12", "fc-primary")).toMatchObject({ ok: false, status: 404 });
    expect(markFamilyPrizeDelivered("parent-fc", "2026-12-12", "fc-primary")).toEqual({ ok: true });

    // Parent sets custom options for the current week (incl. reward title).
    expect(setFamilyPrizeOptions("parent-fc", "2026-12-19", ["لعبة جديدة", "خروجة"], MS).ok).toBe(true);
    const after = getFamilyChallengeForParent("parent-fc", MS)!;
    expect(after.current.prize).toMatchObject({ custom_options: true, options: ["لعبة جديدة", "خروجة"] });
    expect(after.previous.prize.choices[0]).toMatchObject({ child_id: "fc-primary", option });
    expect(after.previous.prize.choices[0].delivered_at).toBeTruthy();
  });
});
