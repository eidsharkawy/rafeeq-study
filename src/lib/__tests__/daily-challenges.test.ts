import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-daily-challenge-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

import { afterAll, describe, expect, it, vi } from "vitest";
import { getDb, closeDb } from "../db";
import { dayKey } from "../dates";
import {
  challengeDayEndsAt,
  challengeDayKey,
  ensureLearningSchema,
  getChallengesHub,
  nextChallengeDayKey,
  checkChallengeAnswer,
  saveChallengeAnswers,
  startChallenge,
  submitChallenge,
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

describe("times challenge overtime never zeroes correct answers", () => {
  it("30/30 correct in 119s scores 30, base points 150 (no bonus), XP once; saved answers survive {} submit", () => {
    // Tuesday 2026-12-15 14:36 Riyadh — a challenge day.
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-15T11:36:08.000Z"));
    try {
      const db = getDb();
      ensureLearningSchema();
      const hub = getChallengesHub("kid-daily-1")!;
      const times = hub.challenges.find((c) => c.kind === "times")!;
      expect(times).toBeTruthy();
      const started = startChallenge("kid-daily-1", times.id) as unknown as {
        facts: Array<{ a: number; b: number }>;
        saved_answers: unknown[];
      };
      expect(started.facts).toHaveLength(30);
      const answers = started.facts.map((f) => ({ a: f.a, b: f.b, given: f.a * f.b }));
      // Save as the child goes, then reopen: answers restore.
      saveChallengeAnswers("kid-daily-1", times.id, answers);
      saveChallengeAnswers("kid-daily-1", times.id, []);
      const reopened = startChallenge("kid-daily-1", times.id) as unknown as { saved_answers: unknown[] };
      expect(reopened.saved_answers).toHaveLength(30);
      // Finish overtime: 119 seconds after the server start.
      vi.setSystemTime(new Date("2026-12-15T11:38:07.000Z"));
      const res = submitChallenge("kid-daily-1", times.id, { answers: [] }) as unknown as {
        score: number; total: number; points: number; duration_sec: number; xp: number;
      };
      expect(res.score).toBe(30);
      expect(res.total).toBe(30);
      expect(res.duration_sec).toBe(119);
      expect(res.points).toBe(150); // 30*5 base, >=25 bonus only in time
      expect(res.xp).toBe(30);
      // Double submit is refused, XP granted exactly once.
      const again = submitChallenge("kid-daily-1", times.id, { answers }) as unknown as { error?: string };
      expect(again.error).toBeTruthy();
      const xpRows = db.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(xp),0) AS xp FROM xp_events WHERE child_id = 'kid-daily-1' AND kind = 'challenge' AND ref = ?")
        .get(times.id) as { n: number; xp: number };
      expect(xpRows).toEqual({ n: 1, xp: 30 });
      const entry = db.prepare("SELECT score, points FROM challenge_entries WHERE challenge_id = ? AND child_id = 'kid-daily-1'")
        .get(times.id) as { score: number; points: number };
      expect(entry).toEqual({ score: 30, points: 150 });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("grade challenge resume after a long gap", () => {
  it("reports resumed answers and excludes the away gap from duration", () => {
    vi.useFakeTimers();
    // Wednesday 2026-12-16 12:46 Riyadh.
    vi.setSystemTime(new Date("2026-12-16T09:46:00.000Z"));
    try {
      const hub = getChallengesHub("kid-daily-2")!;
      const grade = hub.challenges.find((c) => c.kind === "grade")!;
      const started = startChallenge("kid-daily-2", grade.id) as unknown as {
        questions: Array<{ id: string }>;
        resumed_answered: number;
      };
      expect(started.resumed_answered).toBe(0);
      // Answer the first six, one minute apart, then leave for hours.
      for (let i = 0; i < 6; i++) {
        vi.setSystemTime(new Date(Date.parse("2026-12-16T09:46:00.000Z") + (i + 1) * 60_000));
        checkChallengeAnswer("kid-daily-2", grade.id, started.questions[i].id, "صح");
      }
      // Resume at 19:44 Riyadh: first open question is the seventh, and the
      // student is told six answers were already saved.
      vi.setSystemTime(new Date("2026-12-16T16:44:00.000Z"));
      const resumed = startChallenge("kid-daily-2", grade.id) as unknown as {
        questions: Array<{ id: string }>;
        saved_answers: Record<string, string>;
        resumed_answered: number;
        active_sec: number;
      };
      expect(resumed.resumed_answered).toBe(6);
      expect(Object.keys(resumed.saved_answers)).toHaveLength(6);
      expect(resumed.active_sec).toBe(360);
      const answers: Record<string, string> = { ...resumed.saved_answers };
      for (let i = 6; i < resumed.questions.length; i++) answers[resumed.questions[i].id] = "صح";
      vi.setSystemTime(new Date("2026-12-16T16:45:00.000Z"));
      const res = submitChallenge("kid-daily-2", grade.id, { answers }) as unknown as {
        score: number; total: number; duration_sec: number;
      };
      expect(res.total).toBe(resumed.questions.length);
      // 6 active minutes + 1 after resume; the ~7h gap is excluded.
      expect(res.duration_sec).toBe(420);
    } finally {
      vi.useRealTimers();
    }
  });
});
