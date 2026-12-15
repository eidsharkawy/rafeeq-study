import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-student-history-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

import { afterAll, describe, expect, it } from "vitest";
import { closeDb, getDb } from "../db";
import { dayKey } from "../dates";
import { ensureLearningSchema } from "../learning";
import { ensureParentQuizzesSchema } from "../parent-quizzes";
import { POINTS_RECOVERY_DDL } from "../points-recovery";
import { getStudentHistory, studentHistoryWeekStart } from "../student-history";

afterAll(() => {
  closeDb();
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // ignore transient Windows file lock
  }
});

ensureLearningSchema();
ensureParentQuizzesSchema();
const db = getDb();
db.exec(POINTS_RECOVERY_DDL);

const now = new Date();
const nowIso = now.toISOString();
const today = dayKey(now);
const childId = "history-hazem";
const otherId = "history-other";

db.prepare(
  "INSERT INTO children (id, parent_id, name, grade_level, avatar, created_at) VALUES (?, 'parent-owner', 'حازم', 'الصف الثاني الإعدادي', '🦁', ?)"
).run(childId, nowIso);
db.prepare(
  "INSERT INTO children (id, parent_id, name, grade_level, avatar, created_at) VALUES (?, 'parent-owner', 'أخوه', 'الصف الرابع الابتدائي', '🐯', ?)"
).run(otherId, nowIso);
db.prepare(
  "INSERT INTO folders (id, parent_id, child_id, name, kind, subject_type, created_at) VALUES ('hist-science', NULL, 'lib:m2', 'العلوم', 'subject', 'science', ?)"
).run(nowIso);
db.prepare(
  "INSERT INTO folders (id, parent_id, child_id, name, kind, subject_type, created_at) VALUES ('hist-unit', 'hist-science', 'lib:m2', 'الوحدة الأولى', 'unit', 'science', ?)"
).run(nowIso);

// 9/10 mock exam. Its duplicate practice session must not appear twice.
db.prepare(
  `INSERT INTO mock_exams
   (id, child_id, subject_folder_id, title, score, total, report_json, time_limit_sec, status, started_at, finished_at)
   VALUES ('hist-exam', ?, 'hist-science', 'امتحان العلوم', 9, 10, '{"xp":33}', 600, 'done', ?, ?)`
).run(childId, nowIso, nowIso);
db.prepare(
  "INSERT INTO practice_sessions (id, folder_id, child_id, mode, score, total, stars_earned, created_at) VALUES ('hist-exam-session', 'hist-science', ?, 'mock-exam', 9, 10, 15, ?)"
).run(childId, nowIso);

// Parent quiz attempt and its duplicate practice session.
db.prepare(
  "INSERT INTO parent_quizzes (id, parent_id, title, subject_name, subject_type, created_at) VALUES ('hist-quiz', 'parent-owner', 'اختبار الدراسات', 'الدراسات الاجتماعية', 'social', ?)"
).run(nowIso);
db.prepare(
  "INSERT INTO parent_quiz_assignments (id, quiz_id, child_id, status, assigned_at, finished_at, score, total, xp) VALUES ('hist-assign', 'hist-quiz', ?, 'done', ?, ?, 8, 10, 26)"
).run(childId, nowIso, nowIso);
db.prepare(
  `INSERT INTO parent_quiz_attempts
   (id, assignment_id, attempt_no, score, total, xp, started_at, finished_at)
   VALUES ('hist-attempt', 'hist-assign', 1, 8, 10, 26, ?, ?)`
).run(nowIso, nowIso);
db.prepare(
  "INSERT INTO practice_sessions (id, folder_id, child_id, mode, score, total, stars_earned, created_at) VALUES ('hist-quiz-session', NULL, ?, 'parent-quiz', 8, 10, 10, ?)"
).run(childId, nowIso);

// Times challenge: 30/30, 150 points, 30 XP.
db.prepare(
  "INSERT INTO family_challenges (id, parent_id, week_key, kind, title, payload_json, created_at) VALUES ('hist-times', 'parent-owner', ?, 'times', 'تحدي اليوم: جدول الضرب', '{}', ?)"
).run(today, nowIso);
db.prepare(
  "INSERT INTO challenge_entries (challenge_id, child_id, started_at, completed_at, score, total, points) VALUES ('hist-times', ?, ?, ?, 30, 30, 150)"
).run(childId, nowIso, nowIso);

// Normal training in a unit, subject resolved through its parent.
db.prepare(
  "INSERT INTO practice_sessions (id, folder_id, child_id, mode, score, total, stars_earned, created_at) VALUES ('hist-training', 'hist-unit', ?, 'subject-quiz', 7, 10, 10, ?)"
).run(childId, nowIso);

// XP: represented activities + recovery + word training.
const xp = db.prepare(
  "INSERT INTO xp_events (child_id, kind, xp, ref, day, created_at) VALUES (?, ?, ?, ?, ?, ?)"
);
xp.run(childId, "exam", 18, "hist-exam", today, nowIso);
xp.run(childId, "session", 15, "hist-exam-session", today, nowIso);
xp.run(childId, "challenge", 30, "hist-times", today, nowIso);
xp.run(childId, "session", 10, "hist-training", today, nowIso);
xp.run(childId, "recovery", 3, "q1", today, nowIso);
xp.run(childId, "recovery-mastery", 6, "q2", today, nowIso);
xp.run(childId, "word", 4, "w1", today, nowIso);
xp.run(otherId, "exam", 999, "other-exam", today, nowIso);

db.prepare(
  "INSERT INTO mistake_points (child_id, question_id, pending, recovered_total, updated_at) VALUES (?, 'q3', 12, 9, ?)"
).run(childId, nowIso);

describe("student history", () => {
  it("shows the student's own exams, challenges, training, points and XP without duplicates", () => {
    const history = getStudentHistory(childId, now);
    expect(history.child?.name).toBe("حازم");

    const exam = history.entries.find((e) => e.id === "exam:hist-exam");
    expect(exam).toMatchObject({ category: "exam", subject: "العلوم", score: 9, total: 10, xp: 33 });
    expect(history.entries.filter((e) => e.score === 9 && e.total === 10)).toHaveLength(1);

    const quiz = history.entries.find((e) => e.id === "parent-quiz:hist-attempt");
    expect(quiz).toMatchObject({ category: "exam", score: 8, total: 10, xp: 26 });
    expect(history.entries.filter((e) => e.title === "اختبار الدراسات")).toHaveLength(1);

    const challenge = history.entries.find((e) => e.id === "challenge:hist-times");
    expect(challenge).toMatchObject({
      category: "challenge",
      score: 30,
      total: 30,
      points: 150,
      xp: 30,
    });

    const training = history.entries.find((e) => e.id === "practice:hist-training");
    expect(training).toMatchObject({ subject: "العلوم", detail: "الوحدة الأولى", score: 7, total: 10, xp: 10, stars: 10 });

    const recovery = history.entries.find((e) => e.id === `recovery:${today}`);
    expect(recovery).toMatchObject({ points: 9, xp: 9 });
    expect(history.entries.some((e) => e.title === "تدريب كلمات" && e.xp === 4)).toBe(true);
  });

  it("summarizes only this student's XP and recovery points", () => {
    const history = getStudentHistory(childId, now);
    expect(history.summary.totalXp).toBe(86);
    expect(history.summary.todayXp).toBe(86);
    expect(history.summary.weekXp).toBe(86);
    expect(history.summary.recoveredPoints).toBe(9);
    expect(history.summary.pendingRecoveryPoints).toBe(12);
    expect(history.summary.todayActivities).toBe(history.entries.length);
    expect(history.summary.weekActivities).toBe(history.entries.length);
  });

  it("does not leak another student's history", () => {
    const other = getStudentHistory(otherId, now);
    expect(other.child?.name).toBe("أخوه");
    expect(other.entries.some((e) => e.title === "امتحان العلوم")).toBe(false);
    expect(other.summary.totalXp).toBe(999);
  });

  it("starts the school week on Saturday", () => {
    // Tuesday 15 Dec 2026 -> Saturday 12 Dec; Friday 18 Dec -> same Saturday.
    expect(studentHistoryWeekStart(new Date("2026-12-15T12:00:00+03:00"))).toBe("2026-12-12");
    expect(studentHistoryWeekStart(new Date("2026-12-18T12:00:00+03:00"))).toBe("2026-12-12");
    expect(studentHistoryWeekStart(new Date("2026-12-19T12:00:00+03:00"))).toBe("2026-12-19");
  });
});
