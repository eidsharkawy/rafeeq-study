import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-exam-plan-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb, closeDb } from "../db";
import { isFriday, studyDaysBetween } from "../finals-revision";
import {
  allocatePlanDays,
  buildExamStudySchedule,
  calendarDaysUntil,
  examCountdownLabel,
  isValidDayKey,
  type PlanUnitWeakness,
} from "../exam-study-plan-core";
import {
  completeExamPlanDay,
  computeUnitWeakness,
  createExamStudyPlan,
  ensureExamStudyPlanSchema,
  getExamPlanDaySet,
  getTodayExamStudyPlan,
  listExamStudyPlans,
  revisionDaysBeforeExam,
  setExamStudyPlanEnabled,
} from "../exam-study-plan";

afterAll(() => {
  closeDb();
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // ignore transient Windows file lock
  }
});

function unit(partial: Partial<PlanUnitWeakness>): PlanUnitWeakness {
  return { unitId: "u", name: "وحدة", weakness: 0, evidence: 0, questions: 10, ...partial };
}

describe("schedule builder (pure)", () => {
  it("weakest unit gets the most days, every unit covered, last day is final review", () => {
    // Wed 9 Dec → exam Thu 17 Dec 2026: revision days skip Friday 11 Dec.
    const days = studyDaysBetween("2026-12-09", "2026-12-16");
    expect(days).toEqual(["2026-12-09", "2026-12-10", "2026-12-12", "2026-12-13", "2026-12-14", "2026-12-15", "2026-12-16"]);
    const schedule = buildExamStudySchedule(
      [
        unit({ unitId: "weak", name: "الضعيفة", weakness: 30, evidence: 20 }),
        unit({ unitId: "mid", name: "المتوسطة", weakness: 8, evidence: 12 }),
        unit({ unitId: "thin", name: "من غير بيانات", weakness: 0, evidence: 1 }),
      ],
      days
    );
    expect(schedule.map((d) => d.day)).toEqual(days);
    expect(schedule.every((d) => !isFriday(d.day))).toBe(true);
    const focus = schedule.filter((d) => d.kind === "focus");
    const count = (id: string) => focus.filter((d) => d.units.some((u) => u.unitId === id)).length;
    expect(count("weak")).toBeGreaterThan(count("mid"));
    expect(count("thin")).toBeGreaterThanOrEqual(1);
    // Weakest first, and marked weak; thin data marked even.
    expect(focus[0].units[0].unitId).toBe("weak");
    expect(focus.flatMap((d) => d.units).find((u) => u.unitId === "weak")!.source).toBe("weak");
    expect(focus.flatMap((d) => d.units).find((u) => u.unitId === "thin")!.source).toBe("even");
    const last = schedule[schedule.length - 1];
    expect(last.kind).toBe("final");
    expect(last.focusLabel).toBe("مراجعة أخيرة شاملة");
    expect(last.units.map((u) => u.unitId)).toContain("thin");
    expect(last.setSize).toBeLessThan(focus[0].setSize);
  });

  it("groups units weakest-first when there are fewer days than units", () => {
    const allocated = allocatePlanDays(
      [
        unit({ unitId: "a", weakness: 30, evidence: 20 }),
        unit({ unitId: "b", weakness: 20, evidence: 20 }),
        unit({ unitId: "c", weakness: 0, evidence: 0 }),
        unit({ unitId: "d", weakness: 0, evidence: 0 }),
      ],
      2
    );
    expect(allocated).toHaveLength(2);
    expect(allocated.flat().map((u) => u.unitId).sort()).toEqual(["a", "b", "c", "d"]);
    // The two weakest are not dumped on the same day.
    expect(allocated[0].map((u) => u.unitId)).not.toContain("b");
  });

  it("countdown labels and date validation", () => {
    expect(calendarDaysUntil("2026-12-09", "2026-12-17")).toBe(8);
    expect(examCountdownLabel("2026-12-09", "2026-12-09")).toBe("الامتحان النهارده");
    expect(examCountdownLabel("2026-12-09", "2026-12-10")).toBe("الامتحان بكرة");
    expect(examCountdownLabel("2026-12-09", "2026-12-17")).toBe("الامتحان بعد 8 يوم");
    expect(examCountdownLabel("2026-12-09", "2026-12-01")).toBe("الامتحان عدى");
    expect(isValidDayKey("2026-12-17")).toBe(true);
    expect(isValidDayKey("2026-02-30")).toBe(false);
    expect(isValidDayKey("17/12/2026")).toBe(false);
    expect(isValidDayKey(20261217)).toBe(false);
  });

  it("revision days: Friday exam means Thursday is the last revision day", () => {
    // Exam Fri 11 Dec, today Wed 9 Dec → Wed + Thu only.
    expect(revisionDaysBeforeExam("2026-12-09", "2026-12-11")).toEqual(["2026-12-09", "2026-12-10"]);
    // Exam tomorrow (Thu), today Wed → today only.
    expect(revisionDaysBeforeExam("2026-12-09", "2026-12-10")).toEqual(["2026-12-09"]);
    // Exam today → today (final push), unless today is Friday.
    expect(revisionDaysBeforeExam("2026-12-09", "2026-12-09")).toEqual(["2026-12-09"]);
    expect(revisionDaysBeforeExam("2026-12-11", "2026-12-11")).toEqual([]);
    // Today Friday, exam Saturday → no revision day left.
    expect(revisionDaysBeforeExam("2026-12-11", "2026-12-12")).toEqual([]);
    expect(revisionDaysBeforeExam("2026-12-09", "2026-12-01")).toEqual([]);
  });
});

// --------------------------------------------------------------------------- DB-backed plan

const NOW = new Date().toISOString();
const TODAY = "2026-12-09"; // Wednesday

beforeAll(() => {
  ensureExamStudyPlanSchema();
  const db = getDb();
  db.prepare(
    "INSERT OR IGNORE INTO parents (id, email, name, role, status, created_at, last_login_at) VALUES ('plan-parent', 'p@test.local', 'Owner', 'owner', 'active', ?, ?)"
  ).run(NOW, NOW);
  db.prepare("INSERT INTO children (id, parent_id, name, grade_level, created_at) VALUES ('plan-kid', 'plan-parent', 'حازم', 'الصف الثاني الإعدادي', ?)").run(NOW);
  db.prepare("INSERT INTO children (id, parent_id, name, grade_level, created_at) VALUES ('plan-other', 'plan-parent', 'حذيفة', 'الصف الثاني الإعدادي', ?)").run(NOW);
  const folder = (id: string, parent: string | null, name: string, kind: string) =>
    db.prepare("INSERT INTO folders (id, parent_id, child_id, name, kind, subject_type, created_at) VALUES (?, ?, 'lib:m2', ?, ?, 'science', ?)").run(id, parent, name, kind, NOW);
  folder("plan-sci", null, "علوم", "subject");
  folder("plan-sci-u1", "plan-sci", "الوحدة الأولى", "unit");
  folder("plan-sci-u2", "plan-sci", "الوحدة الثانية", "unit");
  folder("plan-sci-u3", "plan-sci", "الوحدة الثالثة", "unit");
  for (const u of [1, 2, 3]) {
    for (let i = 1; i <= 12; i++) {
      db.prepare(
        `INSERT INTO questions (id, folder_id, question_type, prompt, options_json, correct_answer, explanation_ar, created_at)
         VALUES (?, ?, 'mcq', ?, ?, ?, 'شرح', ?)`
      ).run(`plan-u${u}-q${i}`, `plan-sci-u${u}`, `سؤال وحدة ${u} رقم ${i}`, JSON.stringify([`صح${i}`, "غلط١", "غلط٢"]), `صح${i}`, NOW);
    }
  }
  // plan-kid is weak in unit 1: many lapses there, nothing elsewhere.
  const review = db.prepare(
    `INSERT INTO item_reviews (child_id, item_type, item_id, ease, interval_days, reps, lapses, due_at, last_result, last_source, updated_at)
     VALUES ('plan-kid', 'question', ?, 2.5, 1, 3, 4, '2026-12-01T00:00:00.000Z', 0, 'test', ?)`
  );
  for (let i = 1; i <= 10; i++) review.run(`plan-u1-q${i}`, NOW);
});

describe("exam study plan (DB)", () => {
  it("computes per-unit weakness from recorded lapses", () => {
    const units = computeUnitWeakness("plan-kid", "plan-sci");
    const u1 = units.find((u) => u.unitId === "plan-sci-u1")!;
    const u2 = units.find((u) => u.unitId === "plan-sci-u2")!;
    expect(u1.weakness).toBeGreaterThan(0);
    expect(u1.evidence).toBe(10);
    expect(u2.weakness).toBe(0);
    expect(computeUnitWeakness("plan-kid", "missing-subject")).toEqual([]);
  });

  it("creates a dated plan skipping Friday, weakest unit first and most often", () => {
    const result = createExamStudyPlan("plan-kid", "plan-sci", "2026-12-17", "parent", TODAY);
    expect("plan" in result).toBe(true);
    const plan = (result as { plan: ReturnType<typeof listExamStudyPlans>[number] }).plan;
    expect(plan.subjectName).toBe("علوم");
    expect(plan.createdBy).toBe("parent");
    expect(plan.countdownLabel).toBe("الامتحان بعد 8 يوم");
    expect(plan.days.map((d) => d.day)).toEqual([
      "2026-12-09", "2026-12-10", "2026-12-12", "2026-12-13", "2026-12-14", "2026-12-15", "2026-12-16",
    ]);
    expect(plan.days.every((d) => !isFriday(d.day))).toBe(true);
    expect(plan.days[0].units[0].unitId).toBe("plan-sci-u1");
    const focus = plan.days.filter((d) => d.kind === "focus");
    const count = (id: string) => focus.filter((d) => d.units.some((u) => u.unitId === id)).length;
    expect(count("plan-sci-u1")).toBeGreaterThan(count("plan-sci-u2"));
    expect(plan.days[plan.days.length - 1].kind).toBe("final");
    expect(listExamStudyPlans("plan-kid", TODAY).map((p) => p.id)).toContain(plan.id);
    // The other child has no plan.
    expect(listExamStudyPlans("plan-other", TODAY)).toEqual([]);
  });

  it("rejects past dates, bad dates, unknown subjects and no-revision-day exams", () => {
    expect(createExamStudyPlan("plan-kid", "plan-sci", "2026-12-01", "parent", TODAY)).toEqual({
      error: "تاريخ الامتحان عدى خلاص، اختار تاريخ جاي",
    });
    expect(createExamStudyPlan("plan-kid", "plan-sci", "مش تاريخ", "parent", TODAY)).toEqual({
      error: "تاريخ الامتحان مش صحيح",
    });
    expect("error" in createExamStudyPlan("plan-kid", "nope", "2026-12-17", "parent", TODAY)).toBe(true);
    // Today Friday, exam Saturday: no study day in between.
    const noDays = createExamStudyPlan("plan-kid", "plan-sci", "2026-12-12", "parent", "2026-12-11");
    expect("error" in noDays && noDays.error).toContain("مفيش أيام مذاكرة");
  });

  it("today's plan is the «النهارده» integration point; Friday returns null", () => {
    const today = getTodayExamStudyPlan("plan-kid", TODAY)!;
    expect(today).not.toBeNull();
    expect(today.day).toBe(TODAY);
    expect(today.items).toHaveLength(1);
    expect(today.items[0].subjectName).toBe("علوم");
    expect(today.items[0].focusLabel).toContain("الوحدة الأولى");
    expect(today.items[0].href).toContain("/exam-plan?plan=");
    expect(today.items[0].status).toBe("pending");
    expect(getTodayExamStudyPlan("plan-kid", "2026-12-11")).toBeNull(); // Friday
    expect(getTodayExamStudyPlan("plan-kid", "2026-12-20")).toBeNull(); // after the exam
    expect(getTodayExamStudyPlan("plan-other", TODAY)).toBeNull();
  });

  it("serves a weak-first set, completes idempotently, records into item_reviews", () => {
    const plan = listExamStudyPlans("plan-kid", TODAY)[0];
    const set = getExamPlanDaySet("plan-kid", plan.id, TODAY)!;
    expect(set).not.toBeNull();
    expect(set.items.length).toBeGreaterThan(0);
    expect(set.items.length).toBeLessThanOrEqual(12);
    // Weak unit questions (the lapsed ones) lead the set.
    const qids = set.items.filter((i) => i.kind === "question").map((i) => i.id);
    expect(qids.every((id) => id.startsWith("plan-u1-"))).toBe(true);
    expect(getExamPlanDaySet("plan-kid", plan.id, "2026-12-11")).toBeNull(); // Friday
    expect(getExamPlanDaySet("plan-other", plan.id, TODAY)).toBeNull(); // not their plan

    const answers = set.items.map((i) => ({ kind: i.kind, id: i.id, correct: true }));
    expect(completeExamPlanDay("plan-kid", plan.id, TODAY, answers)).toEqual({ done: true });
    const after = listExamStudyPlans("plan-kid", TODAY)[0];
    const todayRow = after.days.find((d) => d.day === TODAY)!;
    expect(todayRow.status).toBe("done");
    expect(todayRow.score).toBe(answers.length);
    expect(todayRow.total).toBe(answers.length);
    // Idempotent: a second completion does not re-record.
    const before = getDb().prepare("SELECT coalesce(sum(reps),0) AS s FROM item_reviews WHERE child_id = 'plan-kid'").get() as { s: number };
    expect(completeExamPlanDay("plan-kid", plan.id, TODAY, answers)).toEqual({ done: true, alreadyDone: true });
    const afterReps = getDb().prepare("SELECT coalesce(sum(reps),0) AS s FROM item_reviews WHERE child_id = 'plan-kid'").get() as { s: number };
    expect(afterReps.s).toBe(before.s);
    expect(completeExamPlanDay("plan-other", plan.id, TODAY, answers)).toEqual({ done: false });
  });

  it("a new plan for the same subject replaces (disables) the old one; disable hides today", () => {
    const first = listExamStudyPlans("plan-kid", TODAY)[0];
    const result = createExamStudyPlan("plan-kid", "plan-sci", "2026-12-24", "child", TODAY);
    expect("plan" in result).toBe(true);
    const plans = listExamStudyPlans("plan-kid", TODAY);
    expect(plans).toHaveLength(1);
    expect(plans[0].id).not.toBe(first.id);
    expect(plans[0].examDate).toBe("2026-12-24");
    // Old plan row still exists, just disabled — progress not deleted.
    const old = getDb().prepare("SELECT enabled FROM exam_study_plans WHERE id = ?").get(first.id) as { enabled: number };
    expect(old.enabled).toBe(0);

    expect(setExamStudyPlanEnabled("plan-kid", plans[0].id, false)).toBe(true);
    expect(listExamStudyPlans("plan-kid", TODAY)).toEqual([]);
    expect(getTodayExamStudyPlan("plan-kid", TODAY)).toBeNull();
    expect(setExamStudyPlanEnabled("plan-other", plans[0].id, true)).toBe(false);
  });
});
