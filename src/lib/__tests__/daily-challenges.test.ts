import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-daily-challenge-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

import { afterAll, describe, expect, it } from "vitest";
import { getDb, closeDb } from "../db";
import { dayKey } from "../dates";
import {
  challengeDayEndsAt,
  challengeDayKey,
  ensureLearningSchema,
  getChallengesHub,
  nextChallengeDayKey,
  weekKey,
} from "../learning";

afterAll(() => {
  closeDb();
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // ignore transient Windows file lock
  }
});

// Riyadh noon timestamps: 2026-12-12 is a Saturday, 2026-12-18 a Friday.
const at = (day: string) => Date.parse(`${day}T12:00:00+03:00`);

describe("daily challenge calendar (Sat-Thu, Friday holiday)", () => {
  it("gives a challenge day Saturday through Thursday", () => {
    expect(challengeDayKey(at("2026-12-12"))).toBe("2026-12-12"); // Saturday
    expect(challengeDayKey(at("2026-12-13"))).toBe("2026-12-13"); // Sunday
    expect(challengeDayKey(at("2026-12-17"))).toBe("2026-12-17"); // Thursday
  });

  it("gives no challenge on Friday and points to Saturday", () => {
    expect(challengeDayKey(at("2026-12-18"))).toBeNull(); // Friday
    expect(nextChallengeDayKey(at("2026-12-18"))).toBe("2026-12-19");
    expect(nextChallengeDayKey(at("2026-12-17"))).toBe("2026-12-19"); // Thu -> Sat
    expect(nextChallengeDayKey(at("2026-12-12"))).toBe("2026-12-13");
  });

  it("uses Riyadh day boundaries", () => {
    // 2026-12-12T01:00+03:00 is still 2026-12-11 in UTC.
    expect(challengeDayKey(Date.parse("2026-12-12T01:00:00+03:00"))).toBe("2026-12-12");
    expect(challengeDayEndsAt("2026-12-12")).toBe("2026-12-12T21:00:00.000Z");
  });
});

describe("challenges hub after the daily switch", () => {
  it("creates today's challenge (none on Friday) and keeps legacy weekly points", () => {
    const db = getDb();
    ensureLearningSchema();
    const now = new Date().toISOString();
    db.prepare(
      "INSERT OR IGNORE INTO parents (id, email, name, role, status, created_at, last_login_at) VALUES (?, ?, ?, 'parent', 'active', ?, ?)"
    ).run("parent-daily", "daily@example.test", "ولي أمر", now, now);
    for (const [id, name] of [["kid-daily-1", "الأول"], ["kid-daily-2", "الثاني"]] as const) {
      db.prepare(
        "INSERT OR IGNORE INTO children (id, parent_id, name, grade_level, created_at) VALUES (?, ?, ?, ?, ?)"
      ).run(id, "parent-daily", name, "الصف الرابع الابتدائي", now);
    }
    // 12 grade questions in the shared p4 library so a grade challenge can form.
    db.prepare(
      "INSERT OR IGNORE INTO folders (id, parent_id, child_id, name, kind, created_at) VALUES ('daily-unit', NULL, 'lib:p4', 'وحدة', 'unit', ?)"
    ).run(now);
    for (let i = 1; i <= 12; i++) {
      db.prepare(
        "INSERT OR IGNORE INTO questions (id, folder_id, question_type, prompt, options_json, correct_answer, created_at) VALUES (?, 'daily-unit', 'mcq', ?, ?, 'صح', ?)"
      ).run(`daily-q-${i}`, `سؤال ${i}`, JSON.stringify(["صح", "خطأ"]), now);
    }
    // Legacy weekly challenge from this week (Saturday key) with finished entries.
    const week = weekKey();
    db.prepare(
      `INSERT OR IGNORE INTO family_challenges (id, parent_id, week_key, kind, library_id, title, payload_json, created_at)
       VALUES ('legacy-weekly', 'parent-daily', ?, 'grade', 'lib:p4', 'تحدي الصف الرابع الابتدائي', '{}', ?)`
    ).run(week, now);
    db.prepare(
      `INSERT OR IGNORE INTO challenge_entries (challenge_id, child_id, started_at, completed_at, score, total, points)
       VALUES ('legacy-weekly', 'kid-daily-1', ?, ?, 8, 10, 90)`
    ).run(now, now);

    const hub = getChallengesHub("kid-daily-1")!;
    expect(hub).not.toBeNull();
    const today = dayKey();
    if (challengeDayKey() === null) {
      expect(hub.is_friday).toBe(true);
      expect(hub.challenges).toHaveLength(0);
      const fridayRows = db
        .prepare("SELECT COUNT(*) AS n FROM family_challenges WHERE parent_id = 'parent-daily' AND week_key = ?")
        .get(today) as { n: number };
      expect(fridayRows.n).toBe(0);
    } else {
      expect(hub.is_friday).toBe(false);
      expect(hub.day).toBe(today);
      // Grade + times challenges for today (legacy Saturday row doubles as
      // Saturday's grade challenge when today is Saturday).
      expect(hub.challenges.map((c) => c.kind).sort()).toEqual(["grade", "times"]);
      expect(hub.challenges.find((c) => c.kind === "times")!.title).toContain("تحدي اليوم");
    }
    // Legacy points survive in this week's and all-time totals.
    const me = hub.leaderboard.find((p) => p.id === "kid-daily-1")!;
    expect(me.week_points).toBeGreaterThanOrEqual(90);
    expect(me.total_points).toBeGreaterThanOrEqual(90);
  });
});
