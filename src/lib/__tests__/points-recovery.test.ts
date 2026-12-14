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
