import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-teacher-phase2-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");
delete process.env.TEACHER_CLASSES;
delete process.env.PARENT_QUIZZES_ALL;

import { afterAll, describe, expect, it } from "vitest";
import { closeDb, getDb } from "../db";
import { dayKey } from "../dates";
import {
  buildClassResultsCsv,
  createClass,
  createCompetition,
  createQuizSchedule,
  createSchool,
  decideMember,
  getParentClassOverview,
  getStudentClassState,
  getTeacherDashboard,
  getTeacherWeeklyReport,
  issueCertificate,
  listQuizSchedules,
  listTeacherCertificates,
  listTeacherCompetitions,
  materializeClassSchedules,
  requestJoin,
  scheduleOccurrence,
  setTeacherClassesEnabled,
  teacherClassesEnabled,
  updateQuizSchedule,
} from "../teacher-classes";
import { listChildQuizzes, retakeChildAssignment, startChildAssignment, submitChildAssignment } from "../parent-quizzes";

afterAll(() => {
  closeDb();
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // ignore
  }
});

const NOW = new Date().toISOString();
const GRADE4 = "الصف الرابع الابتدائي";
const CUSTOM = [
  { prompt: "٥+٥؟", options: ["٩", "١٠"], correct: 1 },
  { prompt: "٦+٦؟", options: ["١٢", "١١"], correct: 0 },
];
const ANSWERS: Record<string, string> = { "٥+٥؟": "١٠", "٦+٦؟": "١٢" };

function seed() {
  const db = getDb();
  db.prepare("UPDATE parents SET google_sub = 'sub-owner' WHERE id = 'parent-owner'").run();
  const insParent = db.prepare(
    "INSERT INTO parents (id, email, name, role, status, created_at, last_login_at) VALUES (?, ?, ?, ?, 'active', ?, ?)"
  );
  insParent.run("teacher-1", "t1@test.local", "أستاذ سامي", "teacher", NOW, NOW);
  insParent.run("teacher-2", "t2@test.local", "أستاذة منى", "teacher", NOW, NOW);
  insParent.run("parent-a", "a@test.local", "ولي أمر أ", "parent", NOW, NOW);
  insParent.run("parent-b", "b@test.local", "ولي أمر ب", "parent", NOW, NOW);
  const insChild = db.prepare(
    "INSERT INTO children (id, parent_id, name, grade_level, avatar, created_at) VALUES (?, ?, ?, ?, ?, ?)"
  );
  insChild.run("kid-a1", "parent-a", "حازم محمد", GRADE4, "🦁", NOW);
  insChild.run("kid-a2", "parent-a", "حذيفة محمد", GRADE4, "🐯", NOW);
  insChild.run("kid-b1", "parent-b", "سارة أحمد", GRADE4, "🦊", NOW);
}
seed();

const memberIdOf = (classId: string, childId: string) =>
  (getDb().prepare("SELECT id FROM class_members WHERE class_id = ? AND child_id = ?").get(classId, childId) as { id: string }).id;
const todayDow = new Date(`${dayKey()}T12:00:00Z`).getUTCDay();
const todayDom = Number(dayKey().slice(8, 10));

function solveByTitle(childId: string, titlePart: string, correctCount: number) {
  const mine = listChildQuizzes(childId);
  const item = mine.pending.find((q) => q.title.includes(titlePart));
  if (!item) throw new Error(`quiz not visible: ${titlePart} for ${childId}`);
  const started = startChildAssignment(childId, item.assignment_id);
  if (!("assignment" in started) || !started.assignment) throw new Error("start failed");
  const questions = (started.assignment as { questions: Array<{ id: string; prompt: string }> }).questions;
  const answers: Record<string, string> = {};
  questions.forEach((q, i) => {
    answers[q.id] = i < correctCount ? ANSWERS[q.prompt] : "غلط";
  });
  const submitted = submitChildAssignment(childId, item.assignment_id, answers);
  if (!("assignment" in submitted) || !submitted.assignment) throw new Error("submit failed");
  return item.assignment_id;
}

let classId = "";
let joinCode = "";

describe("phase 2 flag stays off by default", () => {
  it("blocks schedules, competitions and certificates while off", () => {
    expect(teacherClassesEnabled()).toBe(false);
    expect(
      createQuizSchedule("teacher-1", { title: "أسبوعي", cadence: "weekly", weekday: todayDow, subjectId: "", unitIds: [], bankCount: 0, custom: CUSTOM })
    ).toHaveProperty("error");
    expect(
      createCompetition({ id: "teacher-1" }, {
        title: "مسابقة", startsAt: new Date(Date.now() - 3600e3).toISOString(),
        endsAt: new Date(Date.now() + 3600e3).toISOString(),
        subjectId: "", unitIds: [], bankCount: 0, custom: CUSTOM,
      })
    ).toHaveProperty("error");
    expect(issueCertificate("teacher-1", { memberId: "x", title: "شهادة", reason: "سبب" })).toHaveProperty("error");
    expect(materializeClassSchedules("whatever")).toEqual([]);
    setTeacherClassesEnabled(true);
    const s1 = createSchool({ id: "parent-owner" }, { name: "مدرسة ١", coordinatorId: "teacher-1" });
    if ("error" in s1) throw new Error(s1.error);
    const s2 = createSchool({ id: "parent-owner" }, { name: "مدرسة ٢", coordinatorId: "teacher-2" });
    if ("error" in s2) throw new Error(s2.error);
  });

  it("sets up a class with two approved students and one pending", () => {
    const res = createClass({ id: "teacher-1" }, { name: "فصل الرياضيات", subject: "رياضيات", grade_level: GRADE4 });
    if ("error" in res) throw new Error(res.error);
    classId = res.class.id;
    joinCode = res.class.join_code;
    for (const kid of ["kid-a1", "kid-a2", "kid-b1"]) expect(requestJoin(kid, joinCode)).toMatchObject({ ok: true });
    decideMember("teacher-1", memberIdOf(classId, "kid-a1"), true);
    decideMember("teacher-1", memberIdOf(classId, "kid-a2"), true);
    // kid-b1 stays pending
  });
});

describe("scheduled recurring quizzes", () => {
  let scheduleId = "";

  it("occurrence math: weekly period keys and monthly clamping", () => {
    const weekly = scheduleOccurrence("weekly", 6, null, new Date("2026-12-19T12:00:00+03:00")); // Saturday
    expect(weekly).toEqual({ occurrence_day: "2026-12-19", period_key: "W:2026-12-19" });
    const monthly = scheduleOccurrence("monthly", null, 31, new Date("2027-02-28T12:00:00+03:00"));
    expect(monthly).toEqual({ occurrence_day: "2027-02-28", period_key: "M:2027-02" });
    const beforeDay = scheduleOccurrence("monthly", null, 15, new Date("2027-03-10T12:00:00+03:00"));
    expect(beforeDay).toEqual({ occurrence_day: "2027-02-15", period_key: "M:2027-02" });
  });

  it("weekly schedule due today materializes once for approved students only, however often pages open", () => {
    const res = createQuizSchedule("teacher-1", {
      title: "اختبار أسبوعي", cadence: "weekly", weekday: todayDow, dueDays: 3,
      subjectId: "", unitIds: [], bankCount: 0, custom: CUSTOM, timeLimitMin: 10,
    });
    if ("error" in res) throw new Error(res.error);
    scheduleId = res.id;
    // Creation already materialized today's occurrence.
    expect(listChildQuizzes("kid-a1").pending.some((q) => q.title.includes("اختبار أسبوعي"))).toBe(true);
    expect(listChildQuizzes("kid-b1").pending).toHaveLength(0); // pending member gets nothing
    // Repeated lazy materialization (dashboard + student page) never duplicates the period.
    materializeClassSchedules(classId);
    getTeacherDashboard("teacher-1");
    getStudentClassState("kid-a1");
    materializeClassSchedules(classId);
    const runs = getDb().prepare("SELECT * FROM class_schedule_runs WHERE schedule_id = ?").all(scheduleId) as unknown[];
    expect(runs).toHaveLength(1);
    const quizzes = getDb()
      .prepare("SELECT COUNT(*) AS n FROM parent_quizzes WHERE title LIKE 'اختبار أسبوعي%'")
      .get() as { n: number };
    expect(quizzes.n).toBe(1);
    const assigned = getDb()
      .prepare(
        `SELECT COUNT(*) AS n FROM parent_quiz_assignments a JOIN class_schedule_runs r ON r.quiz_id = a.quiz_id WHERE r.schedule_id = ?`
      )
      .get(scheduleId) as { n: number };
    expect(assigned.n).toBe(2);
  });

  it("monthly schedule due today materializes once; other teachers cannot touch schedules", () => {
    const res = createQuizSchedule("teacher-1", {
      title: "اختبار شهري", cadence: "monthly", monthDay: todayDom, dueDays: 5,
      subjectId: "", unitIds: [], bankCount: 0, custom: CUSTOM,
    });
    if ("error" in res) throw new Error(res.error);
    materializeClassSchedules(classId);
    const runs = getDb().prepare("SELECT * FROM class_schedule_runs WHERE schedule_id = ?").all(res.id) as unknown[];
    expect(runs).toHaveLength(1);
    expect(listQuizSchedules("teacher-2")).toHaveLength(0);
    expect(updateQuizSchedule("teacher-2", scheduleId, "pause")).toHaveProperty("error");
    expect(updateQuizSchedule("teacher-2", scheduleId, "delete")).toHaveProperty("error");
  });

  it("paused schedule does not materialize next period; resumed one does", () => {
    expect(updateQuizSchedule("teacher-1", scheduleId, "pause")).toMatchObject({ ok: true });
    const nextWeek = new Date(Date.now() + 7 * 24 * 3600e3);
    expect(materializeClassSchedules(classId, nextWeek).filter((r) => r.schedule_id === scheduleId)).toHaveLength(0);
    expect(updateQuizSchedule("teacher-1", scheduleId, "resume")).toMatchObject({ ok: true });
    const created = materializeClassSchedules(classId, nextWeek).filter((r) => r.schedule_id === scheduleId);
    expect(created).toHaveLength(1);
    expect(created[0].status).toBe("created");
    // And the same future period is not duplicated either.
    expect(materializeClassSchedules(classId, nextWeek).filter((r) => r.schedule_id === scheduleId)).toHaveLength(0);
  });

  it("empty class skips the period and records it", () => {
    const res = createClass({ id: "teacher-2" }, { name: "فصل منى", subject: "علوم", grade_level: GRADE4 });
    if ("error" in res) throw new Error(res.error);
    const emptyClassId = res.class.id;
    const sch = createQuizSchedule("teacher-2", {
      title: "أسبوعي فاضي", cadence: "weekly", weekday: todayDow, dueDays: 2,
      subjectId: "", unitIds: [], bankCount: 0, custom: CUSTOM,
    });
    if ("error" in sch) throw new Error(sch.error);
    const listed = listQuizSchedules("teacher-2");
    expect(listed[0].last_run?.status).toBe("skipped_empty");
    expect(listed[0].quizzes_created).toBe(0);
    // A student joining later in the same period does not resurrect it.
    expect(requestJoin("kid-b1", res.class.join_code)).toMatchObject({ ok: true });
    decideMember("teacher-2", memberIdOf(emptyClassId, "kid-b1"), true);
    expect(materializeClassSchedules(emptyClassId)).toHaveLength(0);
    expect(listChildQuizzes("kid-b1").pending.some((q) => q.title.includes("أسبوعي فاضي"))).toBe(false);
  });
});

describe("competitions", () => {
  it("running competition: auto-graded, full teacher leaderboard, student top3 + own rank", () => {
    const res = createCompetition({ id: "teacher-1" }, {
      title: "بطل الجمع",
      startsAt: new Date(Date.now() - 3600e3).toISOString(),
      endsAt: new Date(Date.now() + 2 * 3600e3).toISOString(),
      subjectId: "", unitIds: [], bankCount: 0, custom: CUSTOM,
    });
    if ("error" in res) throw new Error(res.error);
    solveByTitle("kid-a1", "بطل الجمع", 2);
    solveByTitle("kid-a2", "بطل الجمع", 1);

    const teacherView = listTeacherCompetitions("teacher-1").find((c) => c.id === res.id)!;
    expect(teacherView.status).toBe("running");
    expect(teacherView.leaderboard.map((e) => [e.rank, e.first_name, e.best_pct])).toEqual([
      [1, "حازم", 100],
      [2, "حذيفة", 50],
    ]);
    // Another teacher sees none of it.
    expect(listTeacherCompetitions("teacher-2").map((c) => c.id)).not.toContain(res.id);

    const studentView = getStudentClassState("kid-a2").memberships[0].competitions.find((c) => c.id === res.id)!;
    expect(studentView.status).toBe("running");
    expect(studentView.top.length).toBeLessThanOrEqual(3);
    expect(studentView.top[0].first_name).toBe("حازم");
    expect(studentView.my_rank).toBe(2);
    expect(studentView.my_best_pct).toBe(50);
  });

  it("upcoming competition quiz is hidden and cannot be started early", () => {
    const res = createCompetition({ id: "teacher-1" }, {
      title: "مسابقة بكرة",
      startsAt: new Date(Date.now() + 3600e3).toISOString(),
      endsAt: new Date(Date.now() + 3 * 3600e3).toISOString(),
      subjectId: "", unitIds: [], bankCount: 0, custom: CUSTOM,
    });
    if ("error" in res) throw new Error(res.error);
    expect(listChildQuizzes("kid-a1").pending.some((q) => q.title.includes("مسابقة بكرة"))).toBe(false);
    const assignment = getDb()
      .prepare("SELECT id FROM parent_quiz_assignments WHERE quiz_id = ? AND child_id = 'kid-a1'")
      .get(res.quiz_id) as { id: string };
    expect(startChildAssignment("kid-a1", assignment.id)).toHaveProperty("error");
    const view = getStudentClassState("kid-a1").memberships[0].competitions.find((c) => c.id === res.id)!;
    expect(view.status).toBe("upcoming");
  });

  it("ended competition: no late starts, no retakes, finished review stays", () => {
    const res = createCompetition({ id: "teacher-1" }, {
      title: "مسابقة سريعة",
      startsAt: new Date(Date.now() - 3600e3).toISOString(),
      endsAt: new Date(Date.now() + 3600e3).toISOString(),
      subjectId: "", unitIds: [], bankCount: 0, custom: CUSTOM,
    });
    if ("error" in res) throw new Error(res.error);
    const doneAssignment = solveByTitle("kid-a1", "مسابقة سريعة", 1);
    // Move the window into the past.
    getDb()
      .prepare("UPDATE class_competitions SET starts_at = ?, ends_at = ? WHERE id = ?")
      .run(new Date(Date.now() - 2 * 3600e3).toISOString(), new Date(Date.now() - 3600e3).toISOString(), res.id);
    expect(listTeacherCompetitions("teacher-1").find((c) => c.id === res.id)?.status).toBe("ended");
    // kid-a2 never solved: invisible + cannot start.
    expect(listChildQuizzes("kid-a2").pending.some((q) => q.title.includes("مسابقة سريعة"))).toBe(false);
    const lateAssignment = getDb()
      .prepare("SELECT id FROM parent_quiz_assignments WHERE quiz_id = ? AND child_id = 'kid-a2'")
      .get(res.quiz_id) as { id: string };
    expect(startChildAssignment("kid-a2", lateAssignment.id)).toHaveProperty("error");
    // kid-a1 finished: cannot retake to improve after the end.
    expect(retakeChildAssignment("kid-a1", doneAssignment)).toHaveProperty("error");
    expect(listChildQuizzes("kid-a1").done.some((q) => q.title.includes("مسابقة سريعة"))).toBe(true);
  });
});

describe("certificates", () => {
  it("issues to approved students only; other students/teachers/parents cannot see it", () => {
    const ok = issueCertificate("teacher-1", {
      memberId: memberIdOf(classId, "kid-a1"), title: "نجم الأسبوع", reason: "أعلى درجة في بطل الجمع",
    });
    expect(ok).not.toHaveProperty("error");
    // Pending member refused.
    expect(
      issueCertificate("teacher-1", { memberId: memberIdOf(classId, "kid-b1"), title: "شهادة", reason: "سبب" })
    ).toHaveProperty("error");
    // Another teacher cannot issue to this class's member.
    expect(
      issueCertificate("teacher-2", { memberId: memberIdOf(classId, "kid-a1"), title: "شهادة", reason: "سبب" })
    ).toHaveProperty("error");

    const mine = getStudentClassState("kid-a1").memberships[0].certificates;
    expect(mine.map((c) => c.title)).toEqual(["نجم الأسبوع"]);
    expect(getStudentClassState("kid-a2").memberships[0].certificates).toHaveLength(0);

    const parentA = getParentClassOverview("parent-a").memberships.find((m) => m.child_id === "kid-a1")!;
    expect(parentA.certificates.map((c) => c.title)).toEqual(["نجم الأسبوع"]);
    const parentB = getParentClassOverview("parent-b").memberships;
    expect(parentB.every((m) => m.certificates.length === 0)).toBe(true);

    const teacherList = listTeacherCertificates("teacher-1");
    expect(teacherList).toHaveLength(1);
    expect(teacherList[0].first_name).toBe("حازم");
    expect(listTeacherCertificates("teacher-2")).toHaveLength(0);
  });
});

describe("weekly report + CSV", () => {
  it("weekly summary counts class quizzes/submissions with a first-name top student", () => {
    solveByTitle("kid-a1", "اختبار أسبوعي", 2);
    const report = getTeacherWeeklyReport("teacher-1");
    expect(report.week_quizzes).toBeGreaterThanOrEqual(3);
    expect(report.submissions).toBeGreaterThanOrEqual(3);
    expect(report.average_pct).not.toBeNull();
    expect(["حازم", "حذيفة"]).toContain(report.most_active_first_name);
    expect(getTeacherWeeklyReport("teacher-2").most_active_first_name).toBeNull();
  });

  it("CSV has BOM, Arabic header, first names only, one row per approved student", () => {
    const csv = buildClassResultsCsv("teacher-1")!;
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toContain("الاسم الأول,الصف,كويزات منجزة,متوسط الدرجات %,نقاط الفصل,آخر نشاط في الفصل");
    expect(csv).toContain("حازم");
    expect(csv).toContain("حذيفة");
    for (const forbidden of ["محمد", "أحمد", "سارة", "@test.local", "kid-a1"]) {
      expect(csv).not.toContain(forbidden);
    }
    expect(csv.trim().split("\r\n")).toHaveLength(3); // header + 2 approved
    // Teacher with a class but no approved... teacher-2 has kid-b1 approved: own rows only.
    const csv2 = buildClassResultsCsv("teacher-2")!;
    expect(csv2).toContain("سارة");
    expect(csv2).not.toContain("حازم");
  });

  it("dashboard phase-2 payload keeps phase-1 privacy (first names, no home data)", () => {
    const dash = getTeacherDashboard("teacher-1");
    expect(dash.schedules.length).toBeGreaterThanOrEqual(2);
    expect(dash.competitions.length).toBeGreaterThanOrEqual(3);
    expect(dash.certificates).toHaveLength(1);
    const json = JSON.stringify(dash);
    for (const forbidden of ["محمد", "أحمد", "@test.local", "parent-a", "kid-a1", '"xp"', "total_stars", "mistake"]) {
      expect(json).not.toContain(forbidden);
    }
  });
});

describe("late-approved student joins a running competition", () => {
  it("gets the competition quiz lazily on opening «فصلي» and can solve it", () => {
    decideMember("teacher-1", memberIdOf(classId, "kid-b1"), true);
    expect(listChildQuizzes("kid-b1").pending.some((q) => q.title.includes("بطل الجمع"))).toBe(false);
    getStudentClassState("kid-b1");
    expect(listChildQuizzes("kid-b1").pending.some((q) => q.title.includes("بطل الجمع"))).toBe(true);
    solveByTitle("kid-b1", "بطل الجمع", 2);
    const board = listTeacherCompetitions("teacher-1").find((c) => c.title === "بطل الجمع")!.leaderboard;
    expect(board.find((e) => e.first_name === "سارة")?.best_pct).toBe(100);
  });
});
