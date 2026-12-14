import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-points-recovery-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

import { afterAll, describe, expect, it } from "vitest";
import { closeDb, getDb } from "../db";
import { ensureLearningSchema, recordItemReview } from "../learning";
import { getRecoverySummary } from "../points-recovery";
import {
  POINTS_PER_MISTAKE,
  RECOVERY_DAILY_CAP,
  nextRecoveryState,
  recoveryFeedback,
} from "../points-recovery-core";

afterAll(() => {
  closeDb();
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // ignore transient Windows lock
  }
});

describe("قواعد استرجاع النقط", () => {
  it("a wrong answer carries pending points, repeated wrongs never stack", () => {
    let s = nextRecoveryState(null, { type: "wrong", source: "quiz", today: "2026-12-14" });
    expect(s.pending).toBe(POINTS_PER_MISTAKE);
    s = nextRecoveryState(s, { type: "wrong", source: "exam", today: "2026-12-14" });
    expect(s.pending).toBe(POINTS_PER_MISTAKE);
  });

  it("wrong inside the recovery test loses nothing extra", () => {
    const s = { pending: POINTS_PER_MISTAKE, recoveredTotal: 0, lastRecoveredDay: null };
    expect(nextRecoveryState(s, { type: "wrong", source: "mistakes", today: "2026-12-14" }).pending).toBe(
      POINTS_PER_MISTAKE
    );
    expect(nextRecoveryState(s, { type: "wrong", source: "saturday-test", today: "2026-12-14" }).pending).toBe(
      POINTS_PER_MISTAKE
    );
  });

  it("correct returns exactly the pending points, never more", () => {
    const s = { pending: POINTS_PER_MISTAKE, recoveredTotal: 0, lastRecoveredDay: null };
    const next = nextRecoveryState(s, { type: "correct", granted: 99, today: "2026-12-14" });
    expect(next.pending).toBe(0);
    expect(next.recoveredTotal).toBe(POINTS_PER_MISTAKE);
    expect(next.lastRecoveredDay).toBe("2026-12-14");
  });

  it("daily-cap remainder stays pending for later", () => {
    const s = { pending: POINTS_PER_MISTAKE, recoveredTotal: 0, lastRecoveredDay: null };
    const next = nextRecoveryState(s, { type: "correct", granted: 1, today: "2026-12-14" });
    expect(next.pending).toBe(POINTS_PER_MISTAKE - 1);
    expect(next.recoveredTotal).toBe(1);
  });

  it("a question recovered today cannot farm new pending points until tomorrow", () => {
    const recovered = { pending: 0, recoveredTotal: POINTS_PER_MISTAKE, lastRecoveredDay: "2026-12-14" };
    expect(nextRecoveryState(recovered, { type: "wrong", source: "quiz", today: "2026-12-14" }).pending).toBe(0);
    expect(nextRecoveryState(recovered, { type: "wrong", source: "quiz", today: "2026-12-15" }).pending).toBe(
      POINTS_PER_MISTAKE
    );
  });

  it("feedback encourages and never threatens a loss", () => {
    expect(recoveryFeedback(true, 3, 0)).toContain("رجعتلك 3");
    expect(recoveryFeedback(false, 0, 3)).toContain("ما خسرتش");
  });
});

describe("استرجاع النقط من دفتر الأخطاء (تكامل)", () => {
  ensureLearningSchema();
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(
    "INSERT INTO parents (id, email, name, role, status, created_at, last_login_at) VALUES ('p-rec', 'rec@test.local', 'Parent', 'owner', 'active', ?, ?)"
  ).run(now, now);
  db.prepare(
    "INSERT INTO children (id, parent_id, name, grade_level, created_at) VALUES ('c-rec', 'p-rec', 'حازم', 'الصف الثاني الإعدادي', ?)"
  ).run(now);
  db.prepare(
    "INSERT INTO folders (id, parent_id, child_id, name, kind, subject_type, created_at) VALUES ('f-rec', NULL, 'c-rec', 'علوم', 'subject', 'science', ?)"
  ).run(now);
  for (let i = 1; i <= 12; i++) {
    db.prepare(
      `INSERT INTO questions (id, folder_id, question_type, prompt, options_json, correct_answer, explanation_ar, difficulty, created_at)
       VALUES (?, 'f-rec', 'mcq', ?, '["أ","ب"]', 'أ', '', 1, ?)`
    ).run(`q-rec-${i}`, `سؤال ${i}`, now);
  }

  it("wrong in a quiz makes points recoverable; fixing it in the notebook returns them once", () => {
    const wrong = recordItemReview("c-rec", "question", "q-rec-1", false, "quiz");
    expect(wrong).toEqual({ recoveredPoints: 0, pendingPoints: POINTS_PER_MISTAKE });
    expect(getRecoverySummary("c-rec").pendingPoints).toBe(POINTS_PER_MISTAKE);

    const fixed = recordItemReview("c-rec", "question", "q-rec-1", true, "mistakes");
    expect(fixed.recoveredPoints).toBe(POINTS_PER_MISTAKE);
    expect(fixed.pendingPoints).toBe(0);
    expect(getRecoverySummary("c-rec").pendingPoints).toBe(0);
    expect(getRecoverySummary("c-rec").recoveredToday).toBe(POINTS_PER_MISTAKE);

    // Once only: answering it correctly again returns nothing extra.
    const again = recordItemReview("c-rec", "question", "q-rec-1", true, "mistakes");
    expect(again.recoveredPoints).toBe(0);
  });

  it("wrong again in the recovery test keeps the points waiting, no extra loss", () => {
    recordItemReview("c-rec", "question", "q-rec-2", false, "quiz");
    const stillWrong = recordItemReview("c-rec", "question", "q-rec-2", false, "mistakes");
    expect(stillWrong.pendingPoints).toBe(POINTS_PER_MISTAKE);
    const fixed = recordItemReview("c-rec", "question", "q-rec-2", true, "saturday-test");
    expect(fixed.recoveredPoints).toBe(POINTS_PER_MISTAKE);
  });

  it("daily cap bounds total recovery XP", () => {
    // Already recovered 2 * POINTS_PER_MISTAKE today; add many mistakes.
    for (let i = 3; i <= 12; i++) recordItemReview("c-rec", "question", `q-rec-${i}`, false, "quiz");
    let granted = 0;
    for (let i = 3; i <= 12; i++) {
      granted += recordItemReview("c-rec", "question", `q-rec-${i}`, true, "mistakes").recoveredPoints;
    }
    expect(getRecoverySummary("c-rec").recoveredToday).toBeLessThanOrEqual(RECOVERY_DAILY_CAP);
    expect(granted).toBe(RECOVERY_DAILY_CAP - 2 * POINTS_PER_MISTAKE);
    // The capped remainder stays pending instead of vanishing.
    expect(getRecoverySummary("c-rec").pendingPoints).toBeGreaterThan(0);
  });
});

describe("إصلاح تعليق النقط على أسئلة متقنة (2026-12-14)", () => {
  const db = getDb();
  const now = new Date().toISOString();
  const mkChild = (id: string) => {
    db.prepare(
      "INSERT INTO children (id, parent_id, name, grade_level, created_at) VALUES (?, 'p-rec', ?, 'الصف الثاني الإعدادي', ?)"
    ).run(id, id, now);
    db.prepare(
      "INSERT INTO folders (id, parent_id, child_id, name, kind, subject_type, created_at) VALUES (?, NULL, ?, 'علوم', 'subject', 'science', ?)"
    ).run(`f-${id}`, id, now);
  };
  const mkQ = (childId: string, qid: string) =>
    db
      .prepare(
        `INSERT INTO questions (id, folder_id, question_type, prompt, options_json, correct_answer, explanation_ar, difficulty, created_at)
         VALUES (?, ?, 'mcq', ?, '["أ","ب"]', 'أ', '', 1, ?)`
      )
      .run(qid, `f-${childId}`, `سؤال ${qid}`, now);

  it("mastering after the daily cap is spent still pays the full points (any path)", async () => {
    const { getMistakeNotebook } = await import("../eight-ideas");
    mkChild("c-fix1");
    for (let i = 1; i <= 12; i++) mkQ("c-fix1", `q-fix1-${i}`);
    for (let i = 1; i <= 12; i++) recordItemReview("c-fix1", "question", `q-fix1-${i}`, false, "quiz");
    let granted = 0;
    for (let i = 1; i <= 12; i++)
      granted += recordItemReview("c-fix1", "question", `q-fix1-${i}`, true, "mistakes").recoveredPoints;
    // Cap spent on the first 10; questions 11-12 are streak-1 with points waiting.
    expect(granted).toBe(RECOVERY_DAILY_CAP);
    expect(getRecoverySummary("c-fix1").pendingPoints).toBe(2 * POINTS_PER_MISTAKE);
    expect(getRecoverySummary("c-fix1").capRemainingToday).toBe(0);
    // Second correct in a row via an ordinary quiz masters it: full pay despite cap.
    const mastered = recordItemReview("c-fix1", "question", "q-fix1-11", true, "quiz");
    expect(mastered.recoveredPoints).toBe(POINTS_PER_MISTAKE);
    expect(mastered.pendingPoints).toBe(0);
    const nb = getMistakeNotebook("c-fix1");
    expect(nb.recovery.pendingPoints).toBe(POINTS_PER_MISTAKE);
    expect(nb.recoveryQueue.map((i) => i.question_id)).toEqual(["q-fix1-12"]);
    expect(nb.openCount).toBe(11); // streak-1 questions stay open until mastered
  });

  it("legacy pending on a mastered question is settled once, in full", () => {
    mkChild("c-fix2");
    mkQ("c-fix2", "q-fix2-1");
    // Simulate the stranded state: mastered with streak 2, 3 points pending.
    recordItemReview("c-fix2", "question", "q-fix2-1", false, "quiz");
    db.prepare(
      "UPDATE mistake_notebook SET status = 'mastered', correct_streak = 2, mastered_at = ? WHERE child_id = 'c-fix2'"
    ).run(now);
    const before = db
      .prepare("SELECT COALESCE(SUM(xp),0) AS n FROM xp_events WHERE child_id = 'c-fix2'")
      .get() as { n: number };
    const summary = getRecoverySummary("c-fix2");
    expect(summary.pendingPoints).toBe(0);
    expect(summary.recoveredToday).toBe(POINTS_PER_MISTAKE);
    const after = db
      .prepare("SELECT COALESCE(SUM(xp),0) AS n FROM xp_events WHERE child_id = 'c-fix2'")
      .get() as { n: number };
    expect(after.n - before.n).toBe(POINTS_PER_MISTAKE);
    // Idempotent: a second look grants nothing more.
    expect(getRecoverySummary("c-fix2").recoveredToday).toBe(POINTS_PER_MISTAKE);
  });

  it("seeding never puts points on already-mastered questions; orphan pending is not promised", async () => {
    const { MISTAKE_NOTEBOOK_DDL } = await import("../eight-ideas-core");
    const { POINTS_RECOVERY_DDL } = await import("../points-recovery");
    db.exec(MISTAKE_NOTEBOOK_DDL);
    db.exec(POINTS_RECOVERY_DDL);
    mkChild("c-fix3");
    mkQ("c-fix3", "q-fix3-open");
    mkQ("c-fix3", "q-fix3-mastered");
    mkQ("c-fix3", "q-fix3-orphan");
    const ins = db.prepare(
      `INSERT INTO mistake_notebook (child_id, question_id, folder_id, status, wrong_count, correct_streak, updated_at)
       VALUES ('c-fix3', ?, 'f-c-fix3', ?, 1, ?, ?)`
    );
    ins.run("q-fix3-open", "open", 0, now);
    ins.run("q-fix3-mastered", "mastered", 2, now);
    const summary = getRecoverySummary("c-fix3");
    expect(summary.pendingPoints).toBe(POINTS_PER_MISTAKE);
    expect(summary.pendingQuestions).toBe(1);
    // Orphan pending row (no notebook entry) must not inflate the counter.
    db.prepare(
      "INSERT INTO mistake_points (child_id, question_id, pending, recovered_total, updated_at) VALUES ('c-fix3', 'q-fix3-orphan', 3, 0, ?)"
    ).run(now);
    expect(getRecoverySummary("c-fix3").pendingPoints).toBe(POINTS_PER_MISTAKE);
  });

  it("notebook queue and counter stay honest when open is 0 but points remain", async () => {
    const { getMistakeNotebook } = await import("../eight-ideas");
    mkChild("c-fix4");
    mkQ("c-fix4", "q-fix4-1");
    recordItemReview("c-fix4", "question", "q-fix4-1", false, "quiz");
    // Mastered in the notebook but streak not documented as 2: not auto-settled,
    // so it must stay reachable in the recovery queue with an honest counter.
    db.prepare(
      "UPDATE mistake_notebook SET status = 'mastered', correct_streak = 1 WHERE child_id = 'c-fix4'"
    ).run();
    const nb = getMistakeNotebook("c-fix4");
    expect(nb.openCount).toBe(0);
    expect(nb.recovery.pendingPoints).toBe(POINTS_PER_MISTAKE);
    expect(nb.recovery.pendingQuestions).toBe(1);
    expect(nb.recoveryQueue.map((i) => i.question_id)).toEqual(["q-fix4-1"]);
    // Answering it correctly from the queue pays and clears the counter.
    const fixed = recordItemReview("c-fix4", "question", "q-fix4-1", true, "mistakes");
    expect(fixed.recoveredPoints).toBe(POINTS_PER_MISTAKE);
    expect(getMistakeNotebook("c-fix4").recovery.pendingPoints).toBe(0);
  });
});
