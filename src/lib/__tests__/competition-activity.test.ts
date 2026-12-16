import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-competition-activity-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

import { afterAll, describe, expect, it } from "vitest";
import { getDb, closeDb } from "../db";
import {
  competitionActivityFor,
  ensureCompetitionActivitySchema,
  recordCompetitionActivity,
  recountChallenge,
} from "../competition-activity";
import { ensureLearningSchema } from "../learning";
import { ensureTenMoreSchema } from "../ten-more";

afterAll(() => {
  closeDb();
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    /* ignore */
  }
});

const DAY = "2026-12-16"; // Wednesday
const iso = (time = "10:00:00") => new Date(`${DAY}T${time}+03:00`).toISOString();

describe("competition activity sources (answered only)", () => {
  it("counts homework, word sprint, KG and Game3D alongside sessions", () => {
    const db = getDb();
    ensureLearningSchema();
    ensureTenMoreSchema();
    ensureCompetitionActivitySchema();
    const now = new Date().toISOString();
    db.prepare(
      "INSERT OR IGNORE INTO children (id, parent_id, name, grade_level, avatar, color, sort_order, created_at) VALUES ('kid-act', 'parent-owner', 'نشيط', 'الصف الثاني الإعدادي', '🦁', '#000', 9, ?)"
    ).run(now);

    db.prepare(
      "INSERT INTO practice_sessions (id, folder_id, child_id, mode, score, total, stars_earned, duration_sec, created_at) VALUES ('act-s1', NULL, 'kid-act', 'quiz', 8, 10, 0, 60, ?)"
    ).run(iso());
    // Finished homework 91% of 11 questions.
    db.prepare(
      `INSERT INTO homework_sessions (id, child_id, parent_id, title, subject, status, score, total, created_at, updated_at, finished_at)
       VALUES ('hw-act', 'kid-act', 'parent-owner', 'واجب علوم', 'science', 'done', 91, 11, ?, ?, ?)`
    ).run(iso("09:00:00"), iso("20:45:00"), iso("20:45:00"));
    // Word sprint 59/67.
    db.prepare(
      "INSERT INTO word_sprint_sessions (id, child_id, deck_json, started_at, finished_at, score, answered) VALUES ('ws-act', 'kid-act', '[]', ?, ?, 59, 67)"
    ).run(iso("19:00:00"), iso("19:01:00"));
    // KG + Game3D via the activity log.
    db.prepare(
      "INSERT INTO competition_activity_log (child_id, source, answered, correct, ref, created_at) VALUES ('kid-act', 'kg', 15, 13, 'u:a', ?)"
    ).run(iso("12:00:00"));
    db.prepare(
      "INSERT INTO competition_activity_log (child_id, source, answered, correct, ref, created_at) VALUES ('kid-act', 'game3d', 12, 12, 'q1', ?)"
    ).run(iso("13:00:00"));

    const buckets = competitionActivityFor("kid-act", DAY, DAY);
    expect(buckets).toHaveLength(1);
    // 10 + 11 + 67 + 15 + 12 answered; correct 8 + 10.01 + 59 + 13 + 12.
    expect(buckets[0].answered).toBe(115);
    expect(buckets[0].correct).toBeCloseTo(102.01, 2);
  });

  it("recordCompetitionActivity writes dated log rows", () => {
    recordCompetitionActivity("kid-act", "game3d", 1, 0, "q-wrong");
    const row = getDb()
      .prepare(
        "SELECT answered, correct FROM competition_activity_log WHERE child_id = 'kid-act' AND ref = 'q-wrong'"
      )
      .get() as { answered: number; correct: number };
    expect(row).toEqual({ answered: 1, correct: 0 });
  });

  it("recounts challenges from stored answers: empty = 0, timeout-zeroed times count given answers", () => {
    expect(recountChallenge("grade", "[]", 0, 10)).toEqual({ answered: 0, correct: 0 });
    const grade = JSON.stringify([
      { id: "q1", given: "صح", ok: true },
      { id: "q2", given: "", ok: false },
      { id: "q3", given: "غلط", ok: false },
    ]);
    expect(recountChallenge("grade", grade, 1, 3)).toEqual({ answered: 2, correct: 1 });
    const times = JSON.stringify([
      { a: 8, b: 12, given: 96, answer: 96 },
      { a: 8, b: 6, given: 63, answer: 48 },
      { a: 2, b: 2, given: null, answer: 4 },
    ]);
    // Stored score was zeroed by the old timeout bug; recount fixes it.
    expect(recountChallenge("times", times, 0, 30)).toEqual({ answered: 2, correct: 1 });
  });
});
