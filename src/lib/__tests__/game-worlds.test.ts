import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-game-worlds-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

import { afterAll, describe, expect, it } from "vitest";
import { closeDb, getDb } from "../db";
import {
  SCIENCE_STATIONS,
  WORLD_ID,
  getScienceWorldState,
  getWorldProgress,
  isScienceSubject,
  listWorldPets,
  pickScienceCaveMission,
  starsForAttempts,
  submitCaveAnswer,
  submitWorldAnswer,
} from "../game-worlds";
import { recordItemReview } from "../learning";

afterAll(() => {
  closeDb();
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // ignore transient Windows file lock
  }
});

interface Seeded {
  scienceQuestionIds: string[];
  mathQuestionId: string;
}

function seedChild(childId: string, scienceCount = 3): Seeded {
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(
    "INSERT OR IGNORE INTO children (id, name, grade_level, avatar, color, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
  ).run(childId, "طالب المختبر", "الصف الرابع", "lion", "#146B5E", 1, now);
  const gradeId = `grade-${childId}`;
  db.prepare(
    "INSERT OR IGNORE INTO folders (id, parent_id, child_id, name, kind, subject_type, grade_level, color, icon, description, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
  ).run(gradeId, null, childId, "الصف الرابع", "grade", "other", "الصف الرابع", "#146B5E", "book", "", 0, now);
  const scienceId = `sci-${childId}`;
  db.prepare(
    "INSERT OR IGNORE INTO folders (id, parent_id, child_id, name, kind, subject_type, grade_level, color, icon, description, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
  ).run(scienceId, gradeId, childId, "العلوم", "subject", "science", "الصف الرابع", "#0F766E", "flask", "", 1, now);
  const mathId = `math-${childId}`;
  db.prepare(
    "INSERT OR IGNORE INTO folders (id, parent_id, child_id, name, kind, subject_type, grade_level, color, icon, description, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
  ).run(mathId, gradeId, childId, "الرياضيات", "subject", "math", "الصف الرابع", "#2563EB", "calculator", "", 2, now);

  const scienceQuestionIds: string[] = [];
  for (let i = 0; i < scienceCount; i++) {
    const qid = `q-sci-${childId}-${i}`;
    db.prepare(
      "INSERT OR IGNORE INTO questions (id, folder_id, question_type, prompt, options_json, correct_answer, explanation_ar, difficulty, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
    ).run(
      qid,
      scienceId,
      "mcq",
      `سؤال علوم رقم ${i + 1}؟`,
      JSON.stringify([`إجابة صحيحة ${i}`, `اختيار آخر ${i}`, `اختيار ثالث ${i}`]),
      `إجابة صحيحة ${i}`,
      `شرح السؤال ${i}.`,
      1,
      now
    );
    scienceQuestionIds.push(qid);
  }
  const mathQuestionId = `q-math-${childId}`;
  db.prepare(
    "INSERT OR IGNORE INTO questions (id, folder_id, question_type, prompt, options_json, correct_answer, explanation_ar, difficulty, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
  ).run(
    mathQuestionId,
    mathId,
    "mcq",
    "كم يساوي اثنان زائد اثنين؟",
    JSON.stringify(["أربعة", "خمسة", "ستة"]),
    "أربعة",
    "اثنان زائد اثنين يساوي أربعة.",
    1,
    now
  );
  return { scienceQuestionIds, mathQuestionId };
}

function expectNoAnswerLeak(payload: unknown) {
  const json = JSON.stringify(payload);
  expect(json).not.toContain("correctAnswer");
  expect(json).not.toContain("correct_answer");
  expect(json).not.toContain("explanation");
}

describe("science lab world (game-worlds)", () => {
  it("exposes the science-lab constants and pure star math", () => {
    expect(WORLD_ID).toBe("science-lab");
    expect(SCIENCE_STATIONS.map((s) => s.kind)).toEqual(["heat", "states", "energy"]);
    expect(starsForAttempts(0)).toBe(3);
    expect(starsForAttempts(1)).toBe(2);
    expect(starsForAttempts(2)).toBe(1);
    expect(starsForAttempts(9)).toBe(1);
    expect(isScienceSubject({ name: "العلوم", subjectType: "other" })).toBe(true);
    expect(isScienceSubject({ name: "Science", subjectType: "other" })).toBe(true);
    expect(isScienceSubject({ name: "أي مادة", subjectType: "science" })).toBe(true);
    expect(isScienceSubject({ name: "الرياضيات", subjectType: "math" })).toBe(false);
  });

  it("builds state with science subjects only and a distinct public question per station, no answer leak", () => {
    const childId = "child-world-state";
    seedChild(childId);
    const state = getScienceWorldState(childId);
    expect(state.worldId).toBe("science-lab");
    expect(state.student.name).toBe("طالب");
    expect(state.scienceSubjects).toHaveLength(1);
    expect(state.scienceSubjects[0].name).toBe("العلوم");
    expect(state.scienceSubjects[0].subjectType).toBe("science");
    expect(state.stations).toHaveLength(3);
    const questionIds = state.stations.map((s) => s.question?.questionId);
    expect(questionIds.every(Boolean)).toBe(true);
    expect(new Set(questionIds).size).toBe(3);
    for (const qid of questionIds) expect(qid).toContain(`q-sci-${childId}-`);
    for (const station of state.stations) {
      expect(station.status).toBe("available");
      expect(station.attempts).toBe(0);
      expect(station.stars).toBe(0);
    }
    expect(state.caveMission).toBeNull();
    expect(state.progress.completedCount).toBe(0);
    expect(state.pets).toEqual([]);
    expectNoAnswerLeak(state);
  });

  it("marks stations locked honestly when there are not enough science questions", () => {
    const childId = "child-world-locked";
    seedChild(childId, 1);
    const state = getScienceWorldState(childId);
    const withQuestion = state.stations.filter((s) => s.question);
    const locked = state.stations.filter((s) => !s.question);
    expect(withQuestion).toHaveLength(1);
    expect(locked).toHaveLength(2);
    for (const station of locked) {
      expect(station.question).toBeNull();
      expect(station.status).toBe("locked");
    }
    expectNoAnswerLeak(state);
  });

  it("grades on the server: wrong answers bump attempts, stars follow attempts, progress persists", () => {
    const childId = "child-world-stars";
    const { scienceQuestionIds } = seedChild(childId);
    const [q0, q1, q2] = scienceQuestionIds;

    // Station heat: two wrongs then correct -> 1 star, attempts kept.
    const w1 = submitWorldAnswer(childId, "heat", q0, "اختيار آخر 0");
    expect(w1.ok).toBe(true);
    if (!w1.ok) throw new Error("expected ok");
    expect(w1.correct).toBe(false);
    expect(w1.stars).toBe(0);
    expect(w1.attempts).toBe(1);
    expect(w1.xpEarned).toBe(0);
    expect(w1.completedCount).toBe(0);

    const w2 = submitWorldAnswer(childId, "heat", q0, "اختيار ثالث 0");
    if (!w2.ok) throw new Error("expected ok");
    expect(w2.attempts).toBe(2);

    const r0 = submitWorldAnswer(childId, "heat", q0, "إجابة صحيحة 0");
    if (!r0.ok) throw new Error("expected ok");
    expect(r0.correct).toBe(true);
    expect(r0.correctAnswer).toBe("إجابة صحيحة 0");
    expect(r0.explanation).toBe("شرح السؤال 0.");
    expect(r0.stars).toBe(1);
    expect(r0.attempts).toBe(2);
    expect(r0.xpEarned).toBe(5);
    expect(r0.completedCount).toBe(1);
    expect(r0.totalStations).toBe(3);

    // Station states: first-try correct -> 3 stars.
    const r1 = submitWorldAnswer(childId, "states", q1, "إجابة صحيحة 1");
    if (!r1.ok) throw new Error("expected ok");
    expect(r1.stars).toBe(3);
    expect(r1.completedCount).toBe(2);

    // Station energy: one wrong then correct -> 2 stars.
    submitWorldAnswer(childId, "energy", q2, "اختيار آخر 2");
    const r2 = submitWorldAnswer(childId, "energy", q2, "إجابة صحيحة 2");
    if (!r2.ok) throw new Error("expected ok");
    expect(r2.stars).toBe(2);
    expect(r2.completedCount).toBe(3);

    const progress = getWorldProgress(childId);
    expect(progress.completedCount).toBe(3);
    expect(progress.totalStars).toBe(6);
    expect(progress.stations.find((s) => s.stationId === "heat")?.completedAt).toBeTruthy();

    // Re-answering a completed station never changes stars or double-awards XP.
    const again = submitWorldAnswer(childId, "heat", q0, "إجابة صحيحة 0");
    if (!again.ok) throw new Error("expected ok");
    expect(again.stars).toBe(1);
    expect(again.xpEarned).toBe(0);
    expect(getWorldProgress(childId).totalStars).toBe(6);
  });

  it("rejects non-science, foreign and unknown-station answers", () => {
    const childId = "child-world-reject";
    const { scienceQuestionIds, mathQuestionId } = seedChild(childId);
    const otherId = "child-world-other";
    const other = seedChild(otherId);

    const math = submitWorldAnswer(childId, "heat", mathQuestionId, "أربعة");
    expect(math.ok).toBe(false);

    const foreign = submitWorldAnswer(childId, "heat", other.scienceQuestionIds[0], "إجابة صحيحة 0");
    expect(foreign.ok).toBe(false);

    const badStation = submitWorldAnswer(childId, "nope", scienceQuestionIds[0], "إجابة صحيحة 0");
    expect(badStation.ok).toBe(false);
    if (!badStation.ok) expect(badStation.status).toBe(404);

    expect(getWorldProgress(childId).completedCount).toBe(0);
    expect(getWorldProgress(childId).stations.every((s) => s.attempts === 0)).toBe(true);
  });

  it("cave: serves only science mistakes publicly, tames the pet exactly once on correct", () => {
    const childId = "child-world-cave";
    const { scienceQuestionIds, mathQuestionId } = seedChild(childId);
    const scienceQ = scienceQuestionIds[0];

    // A math mistake alone never enters the science cave.
    recordItemReview(childId, "question", mathQuestionId, false, "quiz");
    expect(pickScienceCaveMission(childId)).toBeNull();
    const mathCave = submitCaveAnswer(childId, mathQuestionId, "أربعة");
    expect(mathCave.ok).toBe(false);

    recordItemReview(childId, "question", scienceQ, false, "quiz");
    const mission = pickScienceCaveMission(childId);
    expect(mission?.question.questionId).toBe(scienceQ);
    expect(mission?.subjectName).toBe("العلوم");
    expectNoAnswerLeak(mission);
    expect(listWorldPets(childId)).toEqual([]);

    const wrong = submitCaveAnswer(childId, scienceQ, "اختيار آخر 0");
    expect(wrong.ok).toBe(true);
    if (!wrong.ok) throw new Error("expected ok");
    expect(wrong.correct).toBe(false);
    expect(wrong.petTamed).toBe(false);
    expect(wrong.pet).toBeNull();
    expect(listWorldPets(childId)).toEqual([]);

    const right = submitCaveAnswer(childId, scienceQ, "إجابة صحيحة 0");
    if (!right.ok) throw new Error("expected ok");
    expect(right.correct).toBe(true);
    expect(right.xpEarned).toBe(5);
    expect(right.petTamed).toBe(true);
    expect(right.pet?.questionId).toBe(scienceQ);
    expect(right.pets).toHaveLength(1);
    expect(listWorldPets(childId)).toHaveLength(1);

    // Tamed questions are not offered again, and a repeat can never tame twice.
    expect(pickScienceCaveMission(childId)).toBeNull();
    const again = submitCaveAnswer(childId, scienceQ, "إجابة صحيحة 0");
    if (again.ok) {
      expect(again.petTamed).toBe(false);
      expect(again.xpEarned).toBe(0);
    }
    expect(listWorldPets(childId)).toHaveLength(1);

    // Another student's cave question is rejected.
    const foreign = submitCaveAnswer(childId, "q-sci-child-world-state-0", "إجابة صحيحة 0");
    expect(foreign.ok).toBe(false);
  });
});
