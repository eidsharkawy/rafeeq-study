import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Fresh throwaway database for this file (same pattern as parent-quizzes.test.ts).
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-finals-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb, closeDb } from "../db";
import {
  buildFinalsSchedule,
  completeFinalsDay,
  computeSubjectWeakness,
  createFinalsPlan,
  DEFAULT_FINALS_WINDOWS,
  ensureFinalsSchema,
  getFinalsDaySet,
  getFinalsPlanView,
  isFriday,
  studyDaysBetween,
  type SubjectWeakness,
} from "../finals-revision";

afterAll(() => {
  closeDb();
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // ignore transient Windows file lock
  }
});

const NOW = new Date().toISOString();

function subject(partial: Partial<SubjectWeakness>): SubjectWeakness {
  return {
    folderId: "f",
    name: "مادة",
    subjectType: "science",
    weakness: 0,
    evidence: 0,
    weakUnits: [],
    lapses: 0,
    weakWordWrongs: 0,
    practicePct: null,
    sessions: 0,
    ...partial,
  };
}

describe("finals schedule (pure)", () => {
  it("never schedules a Friday, from 8 Dec 2026 to 7 Jan 2027", () => {
    const days = studyDaysBetween("2026-12-08", "2027-01-07");
    expect(days[0]).toBe("2026-12-08");
    expect(days[days.length - 1]).toBe("2027-01-07");
    expect(days.some((d) => isFriday(d))).toBe(false);
    // Fridays in range: 11, 18, 25 Dec and 1 Jan.
    for (const fri of ["2026-12-11", "2026-12-18", "2026-12-25", "2027-01-01"]) {
      expect(days).not.toContain(fri);
    }
    expect(days.length).toBe(27);
  });

  it("gives the weakest subject more days and marks thin subjects as even coverage", () => {
    const schedule = buildFinalsSchedule(
      [
        subject({ folderId: "sci", name: "العلوم", subjectType: "science", weakness: 40, evidence: 30, weakUnits: ["حالات المادة"] }),
        subject({ folderId: "eng", name: "English", subjectType: "english", weakness: 10, evidence: 20 }),
        subject({ folderId: "ara", name: "العربي", subjectType: "arabic", weakness: 0, evidence: 2 }),
      ],
      DEFAULT_FINALS_WINDOWS
    );
    const count = (id: string) => schedule.filter((d) => d.subjectFolderId === id).length;
    expect(count("sci")).toBeGreaterThan(count("ara"));
    expect(schedule.every((d) => !isFriday(d.day))).toBe(true);
    const arabicDays = schedule.filter((d) => d.subjectFolderId === "ara");
    expect(arabicDays.length).toBeGreaterThan(0);
    expect(arabicDays.every((d) => d.source === "even" && d.focusUnits.length === 0)).toBe(true);
    const scienceDays = schedule.filter((d) => d.subjectFolderId === "sci");
    expect(scienceDays.every((d) => d.source === "weak" && d.focusUnits.includes("حالات المادة"))).toBe(true);
  });

  it("keeps oral-window days to language subjects plus the weakest, with lighter written sets", () => {
    const schedule = buildFinalsSchedule(
      [
        subject({ folderId: "sci", name: "العلوم", subjectType: "science", weakness: 40, evidence: 30 }),
        subject({ folderId: "eng", name: "English", subjectType: "english", weakness: 5, evidence: 20 }),
        subject({ folderId: "math", name: "الرياضيات", subjectType: "math", weakness: 20, evidence: 20 }),
      ],
      DEFAULT_FINALS_WINDOWS
    );
    const oral = schedule.filter((d) => d.phase === "oral");
    expect(oral.map((d) => d.day)).toEqual(["2026-12-20", "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24"]);
    // Math is neither a language nor the weakest subject, so it stays out of the oral window.
    expect(oral.every((d) => d.subjectFolderId !== "math")).toBe(true);
    const written = schedule.filter((d) => d.phase === "written");
    expect(written.map((d) => d.day)).toEqual(["2027-01-03", "2027-01-04", "2027-01-05", "2027-01-06", "2027-01-07"]);
    expect(written.every((d) => d.setSize === 6)).toBe(true);
  });
});

// --------------------------------------------------------------------------- DB-backed queue

function seedChild(childId: string, grade: string) {
  const db = getDb();
  db.prepare(
    "INSERT OR IGNORE INTO parents (id, email, name, role, status, created_at, last_login_at) VALUES ('parent-1', 'o@test.local', 'Owner', 'owner', 'active', ?, ?)"
  ).run(NOW, NOW);
  db.prepare("INSERT INTO children (id, parent_id, name, grade_level, created_at) VALUES (?, 'parent-1', ?, ?, ?)").run(
    childId, childId, grade, NOW
  );
}

function seedFolder(id: string, parentId: string | null, owner: string, name: string, kind: string, subjectType: string) {
  getDb()
    .prepare(
      "INSERT INTO folders (id, parent_id, child_id, name, kind, subject_type, grade_level, created_at) VALUES (?, ?, ?, ?, ?, ?, '', ?)"
    )
    .run(id, parentId, owner, name, kind, subjectType, NOW);
}

function seedQuestion(id: string, folderId: string, prompt: string, correct: string) {
  getDb()
    .prepare(
      "INSERT INTO questions (id, folder_id, question_type, prompt, options_json, correct_answer, created_at) VALUES (?, ?, 'mcq', ?, ?, ?, ?)"
    )
    .run(id, folderId, prompt, JSON.stringify([correct, "غلط١", "غلط٢", "غلط٣"]), correct, NOW);
}

beforeAll(() => {
  ensureFinalsSchema();
  // Two children in the same grade library, with different weak spots.
  seedChild("kid-a", "الصف الرابع الابتدائي");
  seedChild("kid-b", "الصف الرابع الابتدائي");
  seedFolder("sub-eng", null, "lib:p4", "English Primary 4", "subject", "english");
  seedFolder("unit-eng-1", "sub-eng", "lib:p4", "Unit 1: The Five Senses", "unit", "english");
  seedFolder("sub-sci", null, "lib:p4", "العلوم", "subject", "science");
  seedFolder("unit-sci-1", "sub-sci", "lib:p4", "حالات المادة", "unit", "science");
  seedFolder("sub-math", null, "lib:p4", "الرياضيات", "subject", "math");
  seedFolder("unit-math-1", "sub-math", "lib:p4", "الكسور", "unit", "math");
  for (let i = 1; i <= 12; i++) seedQuestion(`ftq-eng-${i}`, "unit-eng-1", `English question ${i}?`, `answer-${i}`);
  for (let i = 1; i <= 12; i++) seedQuestion(`ftq-sci-${i}`, "unit-sci-1", `سؤال علوم ${i}؟`, `إجابة-${i}`);
  for (let i = 1; i <= 12; i++) seedQuestion(`ftq-math-${i}`, "unit-math-1", `سؤال رياضيات ${i}؟`, `${i * 2}`);

  const db = getDb();
  // kid-a is weak in English questions (many lapses); kid-b is weak in science instead.
  const review = db.prepare(
    `INSERT INTO item_reviews (child_id, item_type, item_id, ease, interval_days, reps, lapses, due_at, last_result, last_source, updated_at)
     VALUES (?, 'question', ?, 2.5, 1, 3, ?, '2026-12-01T00:00:00.000Z', 0, 'test', ?)`
  );
  for (let i = 1; i <= 10; i++) review.run("kid-a", `ftq-eng-${i}`, 3, NOW);
  for (let i = 1; i <= 10; i++) review.run("kid-b", `ftq-sci-${i}`, 3, NOW);
  // kid-a also has weak English words and weak times facts.
  for (let i = 1; i <= 6; i++) {
    db.prepare("INSERT INTO vocab_words (id, folder_id, word, meaning_ar, created_at) VALUES (?, 'unit-eng-1', ?, ?, ?)").run(
      `ftw-${i}`, `word${i}`, `معنى${i}`, NOW
    );
    db.prepare(
      "INSERT INTO word_progress (child_id, word_id, mastery_level, correct_count, wrong_count, next_review_at, updated_at) VALUES ('kid-a', ?, 0, 1, 4, '2026-12-01', ?)"
    ).run(`ftw-${i}`, NOW);
  }
  db.prepare(
    "INSERT INTO tt_facts (child_id, a, b, attempts, wrong, review_stage, next_review_at, last_seen_at) VALUES ('kid-a', 7, 8, 5, 3, 1, '2026-12-01', ?)"
  ).run(NOW);
});

describe("finals queue (DB)", () => {
  it("computes per-child weakness from recorded lapses and weak words", () => {
    const a = computeSubjectWeakness("kid-a");
    const engA = a.find((s) => s.folderId === "sub-eng")!;
    const sciA = a.find((s) => s.folderId === "sub-sci")!;
    expect(engA.lapses).toBe(30);
    expect(engA.weakWordWrongs).toBe(24);
    expect(engA.weakness).toBeGreaterThan(0);
    expect(engA.weakUnits).toContain("Unit 1: The Five Senses");
    expect(sciA.evidence).toBe(0);
    expect(sciA.weakness).toBe(0);

    const b = computeSubjectWeakness("kid-b");
    expect(b.find((s) => s.folderId === "sub-sci")!.weakness).toBeGreaterThan(0);
    expect(b.find((s) => s.folderId === "sub-eng")!.weakness).toBe(0);
  });

  it("creates separate dated plans per child with no Friday and thin subjects marked even", () => {
    const planA = createFinalsPlan("kid-a");
    const planB = createFinalsPlan("kid-b");
    for (const plan of [planA, planB]) {
      expect(plan.days.length).toBe(27);
      expect(plan.days.every((d) => !isFriday(d.day))).toBe(true);
      expect(plan.days[0].day).toBe("2026-12-08");
      expect(plan.days[plan.days.length - 1].day).toBe("2027-01-07");
    }
    // Each child's plan leans on their own weak subject.
    const engDaysA = planA.days.filter((d) => d.subjectFolderId === "sub-eng").length;
    const sciDaysB = planB.days.filter((d) => d.subjectFolderId === "sub-sci").length;
    const mathDaysA = planA.days.filter((d) => d.subjectFolderId === "sub-math").length;
    expect(engDaysA).toBeGreaterThan(mathDaysA);
    expect(sciDaysB).toBeGreaterThan(planB.days.filter((d) => d.subjectFolderId === "sub-math").length);
    // Math has no evidence for either child: even coverage, clearly marked.
    expect(planA.days.filter((d) => d.subjectFolderId === "sub-math").every((d) => d.source === "even")).toBe(true);
  });

  it("serves a short weak-first set on a study day and nothing on Friday", () => {
    const plan = getFinalsPlanView("kid-a")!;
    const englishDay = plan.days.find((d) => d.subjectFolderId === "sub-eng" && d.phase === "build")!;
    const set = getFinalsDaySet("kid-a", englishDay.day)!;
    expect(set).not.toBeNull();
    expect(set.items.length).toBeLessThanOrEqual(englishDay.setSize);
    expect(set.items.length).toBeGreaterThan(0);
    // Weak words lead the English set.
    expect(set.items.some((i) => i.kind === "word")).toBe(true);
    // Weak questions (the lapsed ones) come before fresh bank questions.
    const questionIds = set.items.filter((i) => i.kind === "question").map((i) => i.id);
    expect(questionIds.every((id) => Number(id.split("-")[2]) <= 10)).toBe(true);

    expect(getFinalsDaySet("kid-a", "2026-12-11")).toBeNull(); // Friday
    expect(getFinalsDaySet("kid-a", "2027-02-01")).toBeNull(); // outside the plan
  });

  it("completing a day records into existing review tables and preserves the plan", () => {
    const plan = getFinalsPlanView("kid-a")!;
    const day = plan.days.find((d) => d.subjectFolderId === "sub-eng" && d.phase === "build")!;
    const set = getFinalsDaySet("kid-a", day.day)!;
    const answers = set.items.map((i) => ({ kind: i.kind, id: i.id, correct: true }));
    expect(completeFinalsDay("kid-a", day.day, answers)).toEqual({ done: true });
    expect(getFinalsDaySet("kid-a", day.day)!.status).toBe("done");
    // Regenerating the plan keeps the done day and all existing progress rows.
    const before = getDb().prepare("SELECT count(*) AS c FROM item_reviews WHERE child_id = 'kid-a'").get() as { c: number };
    const regenerated = createFinalsPlan("kid-a");
    expect(regenerated.days.find((d) => d.day === day.day)!.status).toBe("done");
    const after = getDb().prepare("SELECT count(*) AS c FROM item_reviews WHERE child_id = 'kid-a'").get() as { c: number };
    expect(after.c).toBe(before.c);
  });
});
