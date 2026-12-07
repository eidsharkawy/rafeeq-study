import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Fresh throwaway database for this file. getDb() is lazy, so setting the
// path here (before any parent-quizzes call) is enough.
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-parent-quizzes-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "../db";
import { ensureParentQuizzesSchema, getChildAssignment, submitChildAssignment } from "../parent-quizzes";

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

const NOW = new Date().toISOString();
const STARTED = new Date(Date.now() - 60_000).toISOString();

function seedOwnerAndChild() {
  ensureParentQuizzesSchema();
  const db = getDb();
  db.prepare(
    "INSERT INTO parents (id, email, name, role, status, created_at, last_login_at) VALUES (?, ?, ?, 'owner', 'active', ?, ?)",
  ).run("parent-1", "owner@test.local", "Owner", NOW, NOW);
  db.prepare(
    "INSERT INTO children (id, parent_id, name, grade_level, created_at) VALUES (?, ?, ?, ?, ?)",
  ).run("child-1", "parent-1", "Kid", "4", NOW);
}

function seedQuiz(
  quizId: string,
  questions: Array<{
    id: string;
    bankId: string | null;
    options: string[];
    correct: string;
  }>,
) {
  const db = getDb();
  db.prepare(
    "INSERT INTO parent_quizzes (id, parent_id, title, subject_name, status, created_at) VALUES (?, 'parent-1', 'Quiz', 'Math', 'active', ?)",
  ).run(quizId, NOW);
  questions.forEach((q, i) => {
    db.prepare(
      `INSERT INTO parent_quiz_questions
         (id, quiz_id, position, source, bank_question_id, question_type, prompt, options_json, correct_answer)
       VALUES (?, ?, ?, 'bank', ?, 'mcq', ?, ?, ?)`,
    ).run(q.id, quizId, i, q.bankId, `Q${i + 1}`, JSON.stringify(q.options), q.correct);
  });
}

function seedAssignment(aid: string, quizId: string) {
  getDb()
    .prepare(
      "INSERT INTO parent_quiz_assignments (id, quiz_id, child_id, status, assigned_at, started_at) VALUES (?, ?, 'child-1', 'started', ?, ?)",
    )
    .run(aid, quizId, NOW, STARTED);
}

function seedPendingAssignment(aid: string, quizId: string) {
  getDb()
    .prepare(
      "INSERT INTO parent_quiz_assignments (id, quiz_id, child_id, status, assigned_at, started_at) VALUES (?, ?, 'child-1', 'pending', ?, NULL)",
    )
    .run(aid, quizId, NOW);
}

function readAssignment(aid: string): { score: number; total: number; status: string } {
  const row = getDb()
    .prepare("SELECT score, total, status FROM parent_quiz_assignments WHERE id = ?")
    .get(aid) as { score: number; total: number; status: string };
  if (!row) throw new Error(`no assignment ${aid}`);
  return row;
}

function hasReview(bankId: string): boolean {
  const row = getDb()
    .prepare(
      "SELECT 1 AS x FROM item_reviews WHERE child_id = 'child-1' AND item_type = 'question' AND item_id = ?",
    )
    .get(bankId) as { x: number } | undefined;
  return Boolean(row);
}

describe("submitChildAssignment skips corrupt questions at grading", () => {
  seedOwnerAndChild();
  seedQuiz("quiz-1", [
    { id: "pq-q1", bankId: "bank-q1", options: ["أ", "ب", "ج"], correct: "أ" },
    // Corrupt: correct answer "د" is not among the options — never shown.
    { id: "pq-q2", bankId: "bank-q2", options: ["أ", "ب", "ج"], correct: "د" },
    { id: "pq-q3", bankId: "bank-q3", options: ["س", "ص"], correct: "ص" },
  ]);
  seedAssignment("asg-1", "quiz-1");

  it("scores only the questions the child saw (2 of 2, not 2 of 3)", () => {
    const warn = console.warn;
    console.warn = () => {};
    try {
      const res = submitChildAssignment("child-1", "asg-1", {
        "pq-q1": "أ",
        "pq-q2": "أ",
        "pq-q3": "ص",
      });
      expect("assignment" in res && res.assignment).toBeTruthy();
      const assignment = (res as { assignment: { score: number; total: number; pct: number } })
        .assignment;
      expect(assignment.score).toBe(2);
      expect(assignment.total).toBe(2);
      expect(assignment.pct).toBe(100);
    } finally {
      console.warn = warn;
    }
    const row = readAssignment("asg-1");
    expect(row.status).toBe("done");
    expect(row.score).toBe(2);
    expect(row.total).toBe(2);
  });

  it("records reviews only for the graded questions", () => {
    expect(hasReview("bank-q1")).toBe(true);
    expect(hasReview("bank-q3")).toBe(true);
    expect(hasReview("bank-q2")).toBe(false);
  });

  it("review after finishing lists only the shown questions", () => {
    const assignment = getChildAssignment("child-1", "asg-1") as unknown as {
      status: string;
      review: Array<{ id: string; given: string; ok: boolean }>;
    };
    expect(assignment.status).toBe("done");
    expect(assignment.review.map((r) => r.id).sort()).toEqual(["pq-q1", "pq-q3"]);
    // The corrupt question never appears — not even with an empty answer marked wrong.
    expect(assignment.review.some((r) => r.id === "pq-q2")).toBe(false);
  });
});

describe("submitChildAssignment with only corrupt questions", () => {
  seedQuiz("quiz-2", [
    { id: "pq2-q1", bankId: "bank2-q1", options: ["أ", "ب"], correct: "ج" },
  ]);
  seedAssignment("asg-2", "quiz-2");

  it("finishes with total 0 and score 0 instead of counting a wrong answer", () => {
    const warn = console.warn;
    console.warn = () => {};
    try {
      const res = submitChildAssignment("child-1", "asg-2", { "pq2-q1": "أ" });
      expect("assignment" in res && res.assignment).toBeTruthy();
      const assignment = (res as { assignment: { score: number; total: number; pct: number } })
        .assignment;
      expect(assignment.score).toBe(0);
      expect(assignment.total).toBe(0);
      expect(assignment.pct).toBe(0);
    } finally {
      console.warn = warn;
    }
    const row = readAssignment("asg-2");
    expect(row.status).toBe("done");
    expect(row.score).toBe(0);
    expect(row.total).toBe(0);
    expect(hasReview("bank2-q1")).toBe(false);
  });
});

describe("getChildAssignment pending total counts only shown questions", () => {
  seedQuiz("quiz-3", [
    { id: "pq3-q1", bankId: "bank3-q1", options: ["أ", "ب", "ج"], correct: "أ" },
    // Corrupt: correct answer "د" is not among the options — never shown.
    { id: "pq3-q2", bankId: "bank3-q2", options: ["أ", "ب", "ج"], correct: "د" },
    { id: "pq3-q3", bankId: "bank3-q3", options: ["س", "ص"], correct: "ص" },
  ]);
  seedPendingAssignment("asg-3", "quiz-3");

  it("shows total 2 of 3 before the quiz starts", () => {
    const assignment = getChildAssignment("child-1", "asg-3") as unknown as {
      status: string;
      total: number;
    };
    expect(assignment).not.toBeNull();
    expect(assignment.status).toBe("pending");
    expect(assignment.total).toBe(2);
  });

  it("shows total 0 when every question is corrupt", () => {
    seedQuiz("quiz-4", [
      { id: "pq4-q1", bankId: "bank4-q1", options: ["أ", "ب"], correct: "ج" },
    ]);
    seedPendingAssignment("asg-4", "quiz-4");
    const assignment = getChildAssignment("child-1", "asg-4") as unknown as {
      status: string;
      total: number;
    };
    expect(assignment).not.toBeNull();
    expect(assignment.status).toBe("pending");
    expect(assignment.total).toBe(0);
  });
});
