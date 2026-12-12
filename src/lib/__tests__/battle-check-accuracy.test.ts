import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-battle-check-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

import { afterAll, describe, expect, it } from "vitest";
import { closeDb, getDb } from "../db";
import { checkWordSprintAnswer, startWordSprint } from "../ten-more";
import { checkDuelAnswer, createDuel } from "../next-ten";
import { checkFamilyAnswer, createFamilyRoom } from "../wow";
import { checkChallengePlusAnswer } from "../perf-ideas";
import { checkChildQuizAnswer, ensureParentQuizzesSchema, startChildAssignment } from "../parent-quizzes";
import {
  checkChallengeAnswer,
  checkMockExamAnswer,
  createMockExam,
  ensureLearningSchema,
  getChallengesHub,
  startChallenge,
} from "../learning";
import { STORIES } from "../stories-core";

afterAll(() => {
  closeDb();
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // ignore transient Windows lock
  }
});

describe("deferred battle answer checks evaluate true right/wrong without leaking answers", () => {
  ensureLearningSchema();
  ensureParentQuizzesSchema();
  const db = getDb();
  const now = new Date().toISOString();

  db.prepare(
    "INSERT INTO parents (id, email, name, role, status, created_at, last_login_at) VALUES ('p-chk', 'chk@test.local', 'Parent', 'owner', 'active', ?, ?)"
  ).run(now, now);
  db.prepare(
    "INSERT INTO children (id, parent_id, name, grade_level, created_at) VALUES ('c-chk1', 'p-chk', 'Kid1', 'الصف الرابع الابتدائي', ?)"
  ).run(now);
  db.prepare(
    "INSERT INTO children (id, parent_id, name, grade_level, created_at) VALUES ('c-chk2', 'p-chk', 'Kid2', 'الصف الرابع الابتدائي', ?)"
  ).run(now);
  db.prepare(
    "INSERT INTO folders (id, parent_id, child_id, name, kind, subject_type, created_at) VALUES ('f-subj', NULL, 'lib:p4', 'إنجليزي', 'subject', 'english', ?)"
  ).run(now);
  db.prepare(
    "INSERT INTO folders (id, parent_id, child_id, name, kind, subject_type, created_at) VALUES ('f-unit', 'f-subj', 'lib:p4', 'Unit 1', 'unit', 'english', ?)"
  ).run(now);

  const letters = ["alpha", "beta", "gamma", "delta", "epsilon", "zeta", "eta", "theta", "iota", "kappa"];
  for (let i = 1; i <= 10; i++) {
    db.prepare(
      `INSERT INTO vocab_words (id, folder_id, word, meaning_ar, phonetic_ar, example_en, example_ar, emoji, difficulty, created_at)
       VALUES (?, 'f-unit', ?, ?, '', '', '', '⭐', 1, ?)`
    ).run(`w-chk-${i}`, `word${letters[i - 1]}`, `معنى_${i}`, now);

    db.prepare(
      `INSERT INTO questions (id, folder_id, question_type, prompt, options_json, correct_answer, explanation_ar, difficulty, created_at)
       VALUES (?, 'f-unit', 'mcq', ?, ?, ?, 'شرح', 2, ?)`
    ).run(
      `q-chk-${i}`,
      `سؤال رقم ${i}`,
      JSON.stringify([`إجابة_${i}`, `خطأ_أ_${i}`, `خطأ_ب_${i}`]),
      `إجابة_${i}`,
      now
    );
  }

  it("checkWordSprintAnswer distinguishes right vs wrong without leaking meaning", () => {
    const start = startWordSprint("c-chk1");
    expect(start.ok).toBe(true);
    if (!start.ok) return;
    const first = start.deck[0];
    const indexNum = letters.findIndex((l) => first.word === `word${l}`) + 1;
    const rightMeaning = `معنى_${indexNum}`;
    const wrongMeaning = first.options.find((o) => o !== rightMeaning) || "معنى_مختلف";

    const okRes = checkWordSprintAnswer("c-chk1", start.sessionId, first.word_id, rightMeaning);
    expect(okRes).toEqual({ ok: true, correct: true });
    expect("correct_answer" in okRes).toBe(false);

    const badRes = checkWordSprintAnswer("c-chk1", start.sessionId, first.word_id, wrongMeaning);
    expect(badRes).toEqual({ ok: true, correct: false });
  });

  it("checkDuelAnswer & checkFamilyAnswer return true for right and false for wrong", () => {
    const duel = createDuel("c-chk1", "f-subj");
    expect(duel.ok).toBe(true);
    if (duel.ok && duel.room) {
      const q0 = duel.room.questions[0];
      const idx = q0.prompt.match(/\d+/)?.[0];
      const right = `إجابة_${idx}`;
      const wrong = `خطأ_أ_${idx}`;
      expect(checkDuelAnswer("c-chk1", duel.room.code, 0, right)).toEqual({ ok: true, correct: true });
      expect(checkDuelAnswer("c-chk1", duel.room.code, 0, wrong)).toEqual({ ok: true, correct: false });
    }

    const fam = createFamilyRoom("c-chk1", "إنجليزي", "حازم", "أخ");
    expect(fam.ok).toBe(true);
    if (fam.ok) {
      const q0 = fam.room.questions[0];
      const idx = q0.prompt.match(/\d+/)?.[0];
      const right = `إجابة_${idx}`;
      const wrong = `خطأ_أ_${idx}`;
      expect(checkFamilyAnswer("c-chk1", fam.room.code, 0, right)).toEqual({ ok: true, correct: true });
      expect(checkFamilyAnswer("c-chk1", fam.room.code, 0, wrong)).toEqual({ ok: true, correct: false });
    }
  });

  it("checkChildQuizAnswer, checkMockExamAnswer, checkChallengePlusAnswer, and checkChallengeAnswer validate both cases", () => {
    db.prepare(
      "INSERT INTO parent_quizzes (id, parent_id, title, subject_name, status, created_at) VALUES ('pq-1', 'p-chk', 'Quiz', 'إنجليزي', 'active', ?)"
    ).run(now);
    db.prepare(
      "INSERT INTO parent_quiz_questions (id, quiz_id, position, source, bank_question_id, question_type, prompt, options_json, correct_answer) VALUES ('pqq-1', 'pq-1', 0, 'bank', 'q-chk-1', 'mcq', 'سؤال', '[\"أ\",\"ب\"]', 'أ')"
    ).run();
    db.prepare(
      "INSERT INTO parent_quiz_assignments (id, quiz_id, child_id, status, assigned_at) VALUES ('pqa-1', 'pq-1', 'c-chk1', 'pending', ?)"
    ).run(now);
    startChildAssignment("c-chk1", "pqa-1");
    expect(checkChildQuizAnswer("c-chk1", "pqa-1", "pqq-1", "أ")).toEqual({ ok: true, correct: true });
    expect(checkChildQuizAnswer("c-chk1", "pqa-1", "pqq-1", "ب")).toEqual({ ok: true, correct: false });

    const ex = createMockExam("c-chk1", "f-subj", [], 5, 60);
    expect("id" in ex && Boolean(ex.id)).toBe(true);
    if ("id" in ex && ex.id) {
      const row = db
        .prepare("SELECT question_ids_json FROM mock_exams WHERE id = ?")
        .get(ex.id) as { question_ids_json: string };
      const firstId = (JSON.parse(row.question_ids_json) as Array<{ id: string }>)[0].id;
      const idx = firstId.split("-")[2];
      expect(checkMockExamAnswer("c-chk1", ex.id, firstId, `إجابة_${idx}`)).toEqual({ ok: true, correct: true });
      expect(checkMockExamAnswer("c-chk1", ex.id, firstId, `خطأ_أ_${idx}`)).toEqual({ ok: true, correct: false });
    }

    expect(checkChallengePlusAnswer("c-chk1", "q-chk-2", "إجابة_2")).toEqual({ ok: true, correct: true });
    expect(checkChallengePlusAnswer("c-chk1", "q-chk-2", "خطأ_أ_2")).toEqual({ ok: true, correct: false });

    const hub = getChallengesHub("c-chk1");
    const gradeCh = hub?.challenges.find((c) => c.kind === "grade");
    if (gradeCh) {
      const started = startChallenge("c-chk1", gradeCh.id);
      if ("kind" in started && started.kind === "grade") {
        const q0 = started.questions[0];
        const idx = q0.id.split("-")[2];
        expect(checkChallengeAnswer("c-chk1", gradeCh.id, q0.id, `إجابة_${idx}`)).toEqual({ ok: true, correct: true });
        expect(checkChallengeAnswer("c-chk1", gradeCh.id, q0.id, `خطأ_أ_${idx}`)).toEqual({ ok: true, correct: false });
      }
    }
  });

  it("stories dataset always has valid correctIndex and no page hardcodes correct: true in setLastBattle", () => {
    for (const s of STORIES) {
      for (const q of s.questions) {
        expect(q.correctIndex).toBeGreaterThanOrEqual(0);
        expect(q.correctIndex).toBeLessThan(q.options.length);
      }
    }

    const appDir = path.join(process.cwd(), "src", "app");
    const walk = (dir: string): string[] =>
      fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const full = path.join(dir, entry.name);
        return entry.isDirectory() ? walk(full) : entry.name.endsWith(".tsx") ? [full] : [];
      });
    for (const file of walk(appDir)) {
      const text = fs.readFileSync(file, "utf8");
      expect(text, file).not.toMatch(/setLastBattle\s*\([^)]*correct\s*:\s*true/);
    }
  });
});
