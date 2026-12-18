import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-competition-snapshot-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

import { afterAll, describe, expect, it } from "vitest";
import { getDb, closeDb } from "../db";
import { competitionActivityFor } from "../competition-activity";
import { scoreChildWeek } from "../sibling-competition-core";
import { buildCompetitionFixture } from "./competition-snapshot-fixture";

afterAll(() => {
  closeDb();
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    /* ignore */
  }
});

/**
 * SNAPSHOT — pinned from the ORIGINAL (pre-optimisation) implementation on
 * 2026-12-18, on the rich synthetic fixture in
 * competition-snapshot-fixture.ts (sessions incl. zero-total and Riyadh
 * midnight edges, grade/times/empty/fallback challenges, homework percent
 * + clamping + unfinished, word sprint finished/unfinished, KG/Game3D log
 * incl. correct>answered clamping, listening XP incl. a listening-only
 * day, and an empty child). Any refactor of competition-activity must
 * reproduce these numbers 1:1.
 */
const FROM = "2026-12-12";
const TO = "2026-12-17";

type Pin = { day: string; answered: number; correct: number; sets: number; listeningXp?: number };
const PIN_A: Pin[] = [
  { day: "2026-12-12", answered: 48, correct: 41, sets: 5, listeningXp: 10 },
  { day: "2026-12-13", answered: 88, correct: 75.01, sets: 5 },
  { day: "2026-12-14", answered: 25, correct: 25, sets: 3 },
  { day: "2026-12-16", answered: 0, correct: 0, sets: 0, listeningXp: 7 },
  { day: "2026-12-17", answered: 5, correct: 5, sets: 1 },
];
const PIN_B: Pin[] = [
  { day: "2026-12-12", answered: 25, correct: 20, sets: 1, listeningXp: 20 },
  { day: "2026-12-13", answered: 10, correct: 10, sets: 1 },
  { day: "2026-12-14", answered: 10, correct: 8, sets: 1 },
  { day: "2026-12-15", answered: 20, correct: 10, sets: 1 },
  { day: "2026-12-16", answered: 40, correct: 30, sets: 1 },
  { day: "2026-12-17", answered: 3, correct: 3, sets: 1 },
];

function expectBuckets(childId: string, pin: Pin[]) {
  const got = [...competitionActivityFor(childId, FROM, TO)].sort((a, b) => a.day.localeCompare(b.day));
  expect(got.map((b) => b.day)).toEqual(pin.map((p) => p.day));
  got.forEach((b, i) => {
    expect(b.answered).toBe(pin[i].answered);
    expect(b.correct).toBeCloseTo(pin[i].correct, 9);
    expect(b.sets).toBe(pin[i].sets);
    expect(b.listeningXp).toBe(pin[i].listeningXp);
  });
  return got;
}

describe("competition activity snapshot (pre-refactor numbers, must stay 1:1)", () => {
  it("pins every source bucket for two rich children and an empty child", () => {
    buildCompetitionFixture(getDb());
    expectBuckets("snap-a", PIN_A);
    expectBuckets("snap-b", PIN_B);
    expect(competitionActivityFor("snap-empty", FROM, TO)).toEqual([]);
    // Outside-range isolation: the Dec-11/Dec-18 edge sessions never leak in.
    expect(competitionActivityFor("snap-a", "2026-12-11", "2026-12-11")).toEqual([
      { day: "2026-12-11", answered: 9, correct: 9, sets: 1 },
    ]);
    const wkA = scoreChildWeek("snap-a", "الصف الرابع الابتدائي", FROM, competitionActivityFor("snap-a", FROM, TO), 6, null, "2026-12-18");
    const wkB = scoreChildWeek("snap-b", "الصف الرابع الابتدائي", FROM, competitionActivityFor("snap-b", FROM, TO), 6, null, "2026-12-18");
    // Week scores pinned from the original implementation too.
    expect([wkA.score, wkA.answered, wkA.sets, wkA.active_days]).toEqual([49.8, 166, 14, 5]);
    expect(wkA.correct).toBeCloseTo(146.01, 9);
    expect(wkA.days.map((d) => d.points)).toEqual([90.4, 85.2, 100, 0, 3, 20]);
    expect([wkB.score, wkB.answered, wkB.correct, wkB.sets, wkB.active_days]).toEqual([48.2, 108, 81, 6, 6]);
    expect(wkB.days.map((d) => d.points)).toEqual([90, 40, 32, 40, 75, 12]);
  });
});
