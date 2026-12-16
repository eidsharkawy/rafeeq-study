import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-teacher-phase3-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");
delete process.env.TEACHER_CLASSES;
delete process.env.PARENT_QUIZZES_ALL;

import { afterAll, describe, expect, it } from "vitest";
import { closeDb, getDb } from "../db";
import {
  _resetJoinAttemptsForTests,
  buildClassResultsCsv,
  createClass,
  createClassQuiz,
  createCompetition,
  createQuizSchedule,
  createSchool,
  decideMember,
  decideSchoolRequest,
  getSchoolOverview,
  getStudentClassState,
  getTeacherClassQuizDetail,
  getTeacherDashboard,
  getTeacherQuizOptions,
  getTeacherWeeklyReport,
  issueCertificate,
  linkClassToSchool,
  listQuizSchedules,
  listTeacherCertificates,
  listTeacherClasses,
  listTeacherClassQuizzes,
  listTeacherCompetitions,
  listTeacherSchools,
  MAX_CLASSES_PER_TEACHER,
  parentWithdraw,
  requestJoin,
  requestJoinSchool,
  setTeacherClassesEnabled,
  teacherClassesEnabled,
  updateJoinCode,
  updateQuizSchedule,
  updateSchoolCode,
} from "../teacher-classes";
import { listChildQuizzes, startChildAssignment, submitChildAssignment } from "../parent-quizzes";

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
  insParent.run("teacher-3", "t3@test.local", "أستاذ خارجي", "teacher", NOW, NOW);
  insParent.run("teacher-4", "t4@test.local", "أستاذة كثيرة", "teacher", NOW, NOW);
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
}

let classA = ""; // teacher-1, math
let classACode = "";
let classB = ""; // teacher-1, science (second class)
let classBCode = "";
let classC = ""; // teacher-2
let classCCode = "";
let schoolId = "";
let schoolCode = "";
let outsiderSchoolId = "";

describe("phase 3 flag stays off by default", () => {
  it("blocks multi-class and school creation/joining while off", () => {
    expect(teacherClassesEnabled()).toBe(false);
    expect(createSchool({ id: "parent-owner" }, { name: "مدرسة النور", coordinatorId: "teacher-1" })).toHaveProperty("error");
    expect(requestJoinSchool("teacher-2", "ABC234")).toHaveProperty("error");
    expect(linkClassToSchool("teacher-1", "cls-x", null)).toHaveProperty("error");
    setTeacherClassesEnabled(true);
    expect(teacherClassesEnabled()).toBe(true);
  });
});

describe("school entity and manager-approved joining", () => {
  it("owner creates a school and appoints coordinator; code can be cancelled, rotated; joining requires manager approval", () => {
    _resetJoinAttemptsForTests();
    const res = createSchool({ id: "parent-owner" }, { name: "مدرسة النور", coordinatorId: "teacher-1" });
    if ("error" in res) throw new Error(res.error);
    schoolId = res.school.id;
    schoolCode = res.school.join_code!;
    expect(res.school.coordinator_id).toBe("teacher-1");
    expect(listTeacherSchools("teacher-1")[0].role).toBe("coordinator");
    expect(schoolCode).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/);

    // Cancelled code does not work, with the generic message.
    expect(updateSchoolCode("teacher-1", schoolId, "deactivate")).not.toHaveProperty("error");
    const cancelled = requestJoinSchool("teacher-2", schoolCode);
    expect(cancelled).toHaveProperty("error");
    const wrong = requestJoinSchool("teacher-2", "ZZZZZZ");
    if ("error" in cancelled && "error" in wrong) expect(cancelled.error).toBe(wrong.error);

    // Rotate: old code dead, new code creates a PENDING request (no instant membership).
    const rotated = updateSchoolCode("teacher-1", schoolId, "rotate");
    if ("error" in rotated) throw new Error(rotated.error);
    const newCode = rotated.school.join_code!;
    expect(newCode).not.toBe(schoolCode);
    expect(requestJoinSchool("teacher-2", schoolCode)).toHaveProperty("error");
    const req = requestJoinSchool("teacher-2", newCode);
    if ("error" in req) throw new Error(req.error);
    expect(req.status).toBe("pending");
    // Pending teacher is not yet an approved member.
    expect(listTeacherSchools("teacher-2")).toHaveLength(0);
    expect(getSchoolOverview("teacher-2", schoolId)).toBeNull();
    // Manager approves the join request.
    const approved = decideSchoolRequest("teacher-1", req.request_id, true);
    expect(approved).toMatchObject({ ok: true, status: "approved" });
    expect(listTeacherSchools("teacher-2")[0].role).toBe("teacher");
    expect(listTeacherSchools("teacher-2")[0].join_code).toBeNull(); // only the coordinator sees the code
    expect(requestJoinSchool("teacher-2", newCode)).toHaveProperty("error"); // already a member
    expect(updateSchoolCode("teacher-2", schoolId, "deactivate")).toHaveProperty("error");
    expect(updateSchoolCode("teacher-3", schoolId, "rotate")).toHaveProperty("error");
    schoolCode = newCode;
    expect(listTeacherSchools("teacher-1")[0].teachers_count).toBe(2);
    expect(listTeacherSchools("teacher-3")).toHaveLength(0);

    // Set up separate schools for teacher-3 (outsider) and teacher-4 (cap test) via owner.
    const s3 = createSchool({ id: "parent-owner" }, { name: "مدرسة خارجية", coordinatorId: "teacher-3" });
    if ("error" in s3) throw new Error(s3.error);
    outsiderSchoolId = s3.school.id;
    const s4 = createSchool({ id: "parent-owner" }, { name: "مدرسة كثيرة", coordinatorId: "teacher-4" });
    if ("error" in s4) throw new Error(s4.error);
  });
});

describe("multiple classes per teacher", () => {
  it("teacher creates several classes, each with its own code; cap is enforced", () => {
    const a = createClass({ id: "teacher-1" }, { name: "رابعة أول رياضيات", subject: "رياضيات", grade_level: GRADE4 });
    if ("error" in a) throw new Error(a.error);
    classA = a.class.id;
    classACode = a.class.join_code;
    expect(a.class.school_id).toBe(schoolId);
    expect(a.class.school_name).toBe("مدرسة النور");
    const b = createClass({ id: "teacher-1" }, { name: "رابعة تاني علوم", subject: "علوم", grade_level: GRADE4 });
    if ("error" in b) throw new Error(b.error);
    classB = b.class.id;
    classBCode = b.class.join_code;
    expect(classBCode).not.toBe(classACode);
    expect(listTeacherClasses("teacher-1").map((c) => c.id)).toEqual([classA, classB]);

    for (let i = 0; i < MAX_CLASSES_PER_TEACHER; i++) {
      const res = createClass({ id: "teacher-4" }, { name: `فصل ${i + 1}`, subject: "رياضيات", grade_level: GRADE4 });
      if ("error" in res) throw new Error(res.error);
    }
    expect(
      createClass({ id: "teacher-4" }, { name: "فصل زيادة", subject: "رياضيات", grade_level: GRADE4 })
    ).toHaveProperty("error");
  });

  it("every operation targets the selected class only", () => {
    // kid-a1 joins both of teacher-1's classes; kid-b1 joins class A only.
    expect(requestJoin("kid-a1", classACode)).toMatchObject({ ok: true });
    expect(requestJoin("kid-a1", classBCode)).toMatchObject({ ok: true });
    expect(requestJoin("kid-b1", classACode)).toMatchObject({ ok: true });
    decideMember("teacher-1", memberIdOf(classA, "kid-a1"), true, classA);
    decideMember("teacher-1", memberIdOf(classB, "kid-a1"), true, classB);
    decideMember("teacher-1", memberIdOf(classA, "kid-b1"), true, classA);

    const dashA = getTeacherDashboard("teacher-1", classA);
    expect(dashA.students.map((s) => s.first_name).sort()).toEqual(["حازم", "سارة"]);
    const dashB = getTeacherDashboard("teacher-1", classB);
    expect(dashB.students.map((s) => s.first_name)).toEqual(["حازم"]);
    expect(dashB.classes).toHaveLength(2);
    // Default = oldest class (phase 1/2 behaviour).
    expect(getTeacherDashboard("teacher-1").class?.id).toBe(classA);

    // Student page shows all their classes.
    const state = getStudentClassState("kid-a1");
    expect(state.memberships.map((m) => m.class_id).sort()).toEqual([classA, classB].sort());

    // Quiz in class B reaches only class B members.
    const quiz = createClassQuiz(
      { id: "teacher-1" },
      { classId: classB, title: "كويز علوم", subjectId: "", unitIds: [], bankCount: 0, custom: CUSTOM }
    );
    if ("error" in quiz) throw new Error(quiz.error);
    expect(quiz.assigned).toBe(1);
    expect(listTeacherClassQuizzes("teacher-1", classA)).toHaveLength(0);
    expect(listTeacherClassQuizzes("teacher-1", classB)).toHaveLength(1);
    solveByTitle("kid-a1", "كويز علوم", 2);
    expect(getTeacherDashboard("teacher-1", classB).students[0].class_points).toBe(2);
    expect(getTeacherDashboard("teacher-1", classA).students.find((s) => s.first_name === "حازم")?.class_points).toBe(0);
  });
});

describe("cross-teacher isolation with explicit class ids", () => {
  it("another teacher cannot read or act on teacher-1's classes by any operation", () => {
    const c = createClass({ id: "teacher-2" }, { name: "فصل منى", subject: "لغة عربية", grade_level: GRADE4 });
    if ("error" in c) throw new Error(c.error);
    classC = c.class.id;
    classCCode = c.class.join_code;
    expect(requestJoin("kid-a2", classCCode)).toMatchObject({ ok: true });
    decideMember("teacher-2", memberIdOf(classC, "kid-a2"), true, classC);

    // Schedule + competition + certificate in class A to probe with.
    const sch = createQuizSchedule("teacher-1", {
      classId: classA, title: "أسبوعي أ", cadence: "weekly", weekday: 6,
      subjectId: "", unitIds: [], bankCount: 0, custom: CUSTOM,
    });
    if ("error" in sch) throw new Error(sch.error);
    const comp = createCompetition({ id: "teacher-1" }, {
      classId: classA, title: "مسابقة أ",
      startsAt: new Date(Date.now() - 3600e3).toISOString(),
      endsAt: new Date(Date.now() + 3600e3).toISOString(),
      subjectId: "", unitIds: [], bankCount: 0, custom: CUSTOM,
    });
    if ("error" in comp) throw new Error(comp.error);
    const cert = issueCertificate("teacher-1", {
      classId: classA, memberId: memberIdOf(classA, "kid-a1"), title: "نجم", reason: "تفوق",
    });
    if ("error" in cert) throw new Error(cert.error);
    const quizA = listTeacherClassQuizzes("teacher-1", classA)[0];

    // teacher-2 (same school) and outsider teacher-3 (other school) probing class A:
    for (const intruder of ["teacher-2", "teacher-3"]) {
      expect(getTeacherDashboard(intruder, classA).class).toBeNull();
      expect(getTeacherDashboard(intruder, classA).students).toHaveLength(0);
      expect(updateJoinCode(intruder, "rotate", classA)).toHaveProperty("error");
      expect(decideMember(intruder, memberIdOf(classA, "kid-a1"), false, classA)).toHaveProperty("error");
      expect(
        createClassQuiz({ id: intruder }, { classId: classA, title: "خبيث", subjectId: "", unitIds: [], bankCount: 0, custom: CUSTOM })
      ).toHaveProperty("error");
      expect(
        createQuizSchedule(intruder, { classId: classA, title: "خبيث", cadence: "weekly", weekday: 6, subjectId: "", unitIds: [], bankCount: 0, custom: CUSTOM })
      ).toHaveProperty("error");
      expect(
        createCompetition({ id: intruder }, {
          classId: classA, title: "خبيث",
          startsAt: new Date(Date.now() - 3600e3).toISOString(),
          endsAt: new Date(Date.now() + 3600e3).toISOString(),
          subjectId: "", unitIds: [], bankCount: 0, custom: CUSTOM,
        })
      ).toHaveProperty("error");
      expect(
        issueCertificate(intruder, { classId: classA, memberId: memberIdOf(classA, "kid-a1"), title: "خبيث", reason: "خبيث" })
      ).toHaveProperty("error");
      expect(listTeacherClassQuizzes(intruder, classA)).toHaveLength(0);
      expect(getTeacherClassQuizDetail(intruder, quizA.id, classA)).toBeNull();
      expect(getTeacherClassQuizDetail(intruder, quizA.id)).toBeNull();
      expect(getTeacherQuizOptions(intruder, classA).approved_count).toBe(0);
      expect(listQuizSchedules(intruder, new Date(), classA)).toHaveLength(0);
      expect(updateQuizSchedule(intruder, sch.id, "delete")).toHaveProperty("error");
      expect(listTeacherCompetitions(intruder, new Date(), classA)).toHaveLength(0);
      expect(listTeacherCertificates(intruder, classA)).toHaveLength(0);
      expect(getTeacherWeeklyReport(intruder, new Date(), classA).submissions).toBe(0);
      expect(buildClassResultsCsv(intruder, classA)).toBeNull();
      expect(linkClassToSchool(intruder, classA, schoolId)).toHaveProperty("error");
    }
    // Class A code was not rotated by the intruders.
    expect(listTeacherClasses("teacher-1").find((x) => x.id === classA)?.join_code).toBe(classACode);
    // CSV for the selected class contains only that class's students.
    const csvB = buildClassResultsCsv("teacher-1", classB)!;
    expect(csvB).toContain("حازم");
    expect(csvB).not.toContain("سارة");
  });
});

describe("school honor board, comparisons, and scoping", () => {
  it("outsider cannot link or create classes inside another school", () => {
    const outsiderClass = createClass({ id: "teacher-3" }, { name: "فصل خارجي", subject: "علوم", grade_level: GRADE4 });
    if ("error" in outsiderClass) throw new Error(outsiderClass.error);
    expect(outsiderClass.class.school_id).toBe(outsiderSchoolId);
    expect(linkClassToSchool("teacher-3", outsiderClass.class.id, schoolId)).toHaveProperty("error");
    expect(
      createClass({ id: "teacher-3" }, { name: "متسلل", subject: "علوم", grade_level: GRADE4, school_id: schoolId })
    ).toHaveProperty("error");
    const inside = createClass(
      { id: "teacher-2" },
      { name: "خامسة أول عربي", subject: "لغة عربية", grade_level: GRADE4, school_id: schoolId }
    );
    if ("error" in inside) throw new Error(inside.error);
    expect(inside.class.school_id).toBe(schoolId);
    expect(inside.class.school_name).toBe("مدرسة النور");
  });

  it("school honor board + comparisons; coordinator aggregates only; outsider sees nothing", () => {
    const quizA2 = createClassQuiz(
      { id: "teacher-1" },
      { classId: classA, title: "كويز رياضيات أ", subjectId: "", unitIds: [], bankCount: 0, custom: CUSTOM }
    );
    if ("error" in quizA2) throw new Error(quizA2.error);
    solveByTitle("kid-a1", "كويز رياضيات أ", 2); // حازم: 2 points in A
    solveByTitle("kid-b1", "كويز رياضيات أ", 1); // سارة: 1 point in A
    const quizC = createClassQuiz(
      { id: "teacher-2" },
      { classId: classC, title: "كويز عربي ج", subjectId: "", unitIds: [], bankCount: 0, custom: CUSTOM }
    );
    if ("error" in quizC) throw new Error(quizC.error);
    solveByTitle("kid-a2", "كويز عربي ج", 2); // حذيفة: 2 points in C

    const coord = getSchoolOverview("teacher-1", schoolId)!;
    // Class B (حازم, 2 pts), Class A (حازم 2, سارة 1), Class C (حذيفة 2) are all in مدرسة النور.
    expect(coord.honor).toContainEqual(expect.objectContaining({ first_name: "حازم", class_name: "رابعة أول رياضيات", class_points: 2 }));
    expect(coord.honor).toContainEqual(expect.objectContaining({ first_name: "حذيفة", class_name: "فصل منى", class_points: 2 }));
    expect(coord.honor).toContainEqual(expect.objectContaining({ first_name: "سارة", class_name: "رابعة أول رياضيات", class_points: 1 }));
    // Comparisons: aggregates only, no student first names.
    const compJson = JSON.stringify(coord.comparisons);
    for (const name of ["حازم", "حذيفة", "سارة", "محمد", "أحمد"]) expect(compJson).not.toContain(name);
    const compA = coord.comparisons.find((c) => c.class_id === classA)!;
    expect(compA).toMatchObject({ students_count: 2, average_pct: 75, average_points: 1.5, is_mine: true });
    const compC = coord.comparisons.find((c) => c.class_id === classC)!;
    expect(compC).toMatchObject({ students_count: 1, average_pct: 100, average_points: 2, teacher_name: "أستاذة منى" });

    // Coordinator: teachers + classes aggregates, no individual students of others.
    expect(coord.teachers?.map((t) => t.name).sort()).toEqual(["أستاذ سامي", "أستاذة منى"]);
    expect(coord.classes?.length).toBe(coord.comparisons.length);
    const coordJson = JSON.stringify({
      teachers: coord.teachers,
      classes: coord.classes,
      pending_requests: coord.pending_requests,
    });
    for (const forbidden of ["حازم", "حذيفة", "سارة", "kid-", "@test.local"]) {
      expect(coordJson).not.toContain(forbidden);
    }

    // Regular teacher: full honor + comparisons, but no teachers/classes/pending_requests lists.
    const regular = getSchoolOverview("teacher-2", schoolId)!;
    expect(regular.honor.length).toBeGreaterThanOrEqual(3);
    expect(regular.comparisons.length).toBeGreaterThan(0);
    expect(regular.teachers).toBeNull();
    expect(regular.pending_requests).toBeNull();
    expect(regular.classes).toBeNull();
    expect(regular.school.join_code).toBeNull();

    // Outsider teacher: no overview for schoolId.
    expect(getSchoolOverview("teacher-3", schoolId)).toBeNull();
    expect(getTeacherDashboard("teacher-1", classA).school_overview?.school.id).toBe(schoolId);
  });

  it("student sees school top 3 + own rank on «فصلي»; parent withdrawal still works", () => {
    const state = getStudentClassState("kid-b1");
    const membership = state.memberships.find((m) => m.class_id === classA)!;
    expect(membership.school_name).toBe("مدرسة النور");
    expect(membership.school_honor?.top.length).toBeLessThanOrEqual(3);
    expect(membership.school_honor?.my_points).toBe(1);

    // Parent withdraw + block still applies per class (phase 1 safety exit).
    expect(parentWithdraw("parent-b", classA, "kid-b1")).toMatchObject({ ok: true });
    expect(requestJoin("kid-b1", classACode)).toMatchObject({ code: "blocked" });
    expect(getSchoolOverview("teacher-1", schoolId)?.honor.map((h) => h.first_name)).not.toContain("سارة");
  });
});
