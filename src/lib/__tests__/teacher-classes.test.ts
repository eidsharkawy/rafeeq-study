import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Fresh throwaway database for this file (lazy getDb, set path first).
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-teacher-classes-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");
delete process.env.TEACHER_CLASSES;
delete process.env.PARENT_QUIZZES_ALL;

import { afterAll, describe, expect, it, vi } from "vitest";

const cookieJar = vi.hoisted(() => ({ token: "" }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "rafeeq_parent_session" && cookieJar.token ? { value: cookieJar.token } : undefined,
  }),
}));

import { closeDb, getDb, setSetting, updateParentRoleStatus, upsertGoogleParent } from "../db";
import {
  createSessionToken,
  requireParentSession,
  requireTeacherSession,
  resolveChildAccess,
} from "../auth";
import {
  _resetJoinAttemptsForTests,
  createClass,
  createClassQuiz,
  createSchool,
  decideMember,
  getParentClassOverview,
  getStudentClassState,
  getTeacherClassQuizDetail,
  getTeacherDashboard,
  listTeacherClassQuizzes,
  parentUnblock,
  parentWithdraw,
  requestJoin,
  setTeacherClassesEnabled,
  studentWithdraw,
  teacherClassesEnabled,
  updateJoinCode,
} from "../teacher-classes";
import {
  getChildAssignment,
  listChildQuizzes,
  listParentQuizzes,
  startChildAssignment,
  submitChildAssignment,
} from "../parent-quizzes";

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

function seed() {
  const db = getDb();
  // Claim the owner slot so a brand-new Google account is pending, not owner.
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
  insChild.run("kid-mixed", "parent-b", "عمر خالد", "الصف الثاني الإعدادي", "🐺", NOW);
  // Grade-4 shared library with a math subject + bank questions.
  db.prepare(
    "INSERT INTO folders (id, parent_id, child_id, name, kind, subject_type, grade_level, created_at) VALUES ('subj-math-p4', NULL, 'lib:p4', 'الرياضيات', 'subject', 'math', ?, ?)"
  ).run(GRADE4, NOW);
  db.prepare(
    "INSERT INTO folders (id, parent_id, child_id, name, kind, subject_type, grade_level, created_at) VALUES ('unit-math-1', 'subj-math-p4', 'lib:p4', 'الكسور', 'unit', 'math', ?, ?)"
  ).run(GRADE4, NOW);
  const insQ = db.prepare(
    "INSERT INTO questions (id, folder_id, question_type, prompt, options_json, correct_answer, created_at) VALUES (?, 'unit-math-1', 'mcq', ?, ?, ?, ?)"
  );
  insQ.run("bank-q1", "١+١؟", JSON.stringify(["١", "٢", "٣"]), "٢", NOW);
  insQ.run("bank-q2", "٢+٢؟", JSON.stringify(["٣", "٤", "٥"]), "٤", NOW);
  insQ.run("bank-q3", "٣+٣؟", JSON.stringify(["٥", "٦", "٧"]), "٦", NOW);
}
seed();

const memberIdOf = (classId: string, childId: string) =>
  (getDb().prepare("SELECT id FROM class_members WHERE class_id = ? AND child_id = ?").get(classId, childId) as { id: string }).id;

describe("feature flag off by default", () => {
  it("blocks class creation, joining, and teacher session", async () => {
    expect(teacherClassesEnabled()).toBe(false);
    expect(createClass({ id: "teacher-1" }, { name: "فصل", subject: "رياضيات", grade_level: GRADE4 })).toHaveProperty("error");
    expect(requestJoin("kid-a1", "ABC234")).toMatchObject({ code: "flag_off" });
    cookieJar.token = createSessionToken("teacher-1");
    const gate = await requireTeacherSession();
    expect(gate.teacher).toBeNull();
    expect(gate.error?.status).toBe(403);
    setTeacherClassesEnabled(true);
    expect(teacherClassesEnabled()).toBe(true);
    // Rule 3: teachers need an approved school membership before creating classes (owner creates school & appoints coordinator).
    const sc = createSchool({ id: "parent-owner" }, { name: "مدرسة الاختبار", coordinatorId: "teacher-1" });
    if ("error" in sc) throw new Error(sc.error);
  });
});

describe("teacher role permissions", () => {
  it("requireParentSession rejects a teacher with 403", async () => {
    cookieJar.token = createSessionToken("teacher-1");
    const { parent, error } = await requireParentSession();
    expect(parent).toBeNull();
    expect(error?.status).toBe(403);
  });

  it("resolveChildAccess gives a teacher no child, even with a leftover starter child", async () => {
    getDb()
      .prepare("INSERT INTO children (id, parent_id, name, grade_level, created_at) VALUES ('kid-leftover', 'teacher-1', 'طالب سامي', ?, ?)")
      .run(GRADE4, NOW);
    cookieJar.token = createSessionToken("teacher-1");
    const access = await resolveChildAccess(new Request("http://x/api/children?childId=kid-a1"));
    expect(access.childId).toBeNull();
    expect(access.isParent).toBe(false);
    expect(access.isTeacher).toBe(true);
    expect(access.parentId).toBeNull();
  });

  it("requireTeacherSession accepts an active teacher and rejects a parent", async () => {
    cookieJar.token = createSessionToken("teacher-1");
    expect((await requireTeacherSession()).teacher?.id).toBe("teacher-1");
    cookieJar.token = createSessionToken("parent-a");
    const gate = await requireTeacherSession();
    expect(gate.teacher).toBeNull();
    expect(gate.error?.status).toBe(403);
    cookieJar.token = "";
  });

  it("upsertGoogleParent never demotes a teacher and a new pending account gets no child", () => {
    const db = getDb();
    db.prepare("UPDATE parents SET google_sub = 'sub-t1' WHERE id = 'teacher-1'").run();
    const again = upsertGoogleParent({
      googleSub: "sub-t1",
      email: "t1@test.local",
      name: "أستاذ سامي",
      avatarUrl: "",
    });
    expect(again.ok && again.parent.role).toBe("teacher");

    const fresh = upsertGoogleParent({
      googleSub: "sub-new",
      email: "new@test.local",
      name: "مدرس جديد",
      avatarUrl: "",
    });
    expect(fresh.ok && fresh.parent.status).toBe("pending");
    if (!fresh.ok) throw new Error("unreachable");
    const kids = db.prepare("SELECT COUNT(*) AS n FROM children WHERE parent_id = ?").get(fresh.parent.id) as { n: number };
    expect(kids.n).toBe(0);
    // Approved as teacher: still no child. Approved as parent: starter child.
    const asTeacher = updateParentRoleStatus(fresh.parent.id, { role: "teacher", status: "active" });
    expect(asTeacher.parent?.role).toBe("teacher");
    expect(
      (db.prepare("SELECT COUNT(*) AS n FROM children WHERE parent_id = ?").get(fresh.parent.id) as { n: number }).n
    ).toBe(0);
    const asParent = updateParentRoleStatus(fresh.parent.id, { role: "parent", status: "active" });
    expect(asParent.parent?.role).toBe("parent");
    expect(
      (db.prepare("SELECT COUNT(*) AS n FROM children WHERE parent_id = ?").get(fresh.parent.id) as { n: number }).n
    ).toBe(1);
  });
});

describe("full flow: class -> join -> approve -> quiz -> points/honor -> parent withdraw", () => {
  let classId = "";
  let joinCode = "";

  it("creates a class with a clear 6-char code (phase 3: more classes allowed)", () => {
    const res = createClass({ id: "teacher-1" }, { name: "فصل الرياضيات", subject: "رياضيات", grade_level: GRADE4 });
    if ("error" in res) throw new Error(res.error);
    classId = res.class.id;
    joinCode = res.class.join_code;
    expect(joinCode).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/);
    const second = createClass({ id: "teacher-1" }, { name: "فصل تاني", subject: "علوم", grade_level: GRADE4 });
    if ("error" in second) throw new Error(second.error);
    expect(second.class.id).not.toBe(classId);
    // Default dashboard still targets the oldest class.
    expect(getTeacherDashboard("teacher-1").class?.id).toBe(classId);
    expect(getTeacherDashboard("teacher-1", second.class.id).class?.id).toBe(second.class.id);
    expect(getTeacherDashboard("teacher-1").classes).toHaveLength(2);
  });

  it("wrong and cancelled codes get one generic message; wrong tries are throttled", () => {
    _resetJoinAttemptsForTests();
    const wrong = requestJoin("kid-b1", "ZZZZZZ");
    expect(wrong).toMatchObject({ code: "invalid" });
    updateJoinCode("teacher-1", "deactivate");
    const cancelled = requestJoin("kid-b1", joinCode);
    expect(cancelled).toMatchObject({ code: "invalid" });
    if ("error" in wrong && "error" in cancelled) expect(cancelled.error).toBe(wrong.error);
    updateJoinCode("teacher-1", "activate");
    // Throttle: 5 wrong tries lock joining.
    _resetJoinAttemptsForTests();
    for (let i = 0; i < 5; i++) requestJoin("kid-b1", "ZZZZZZ");
    expect(requestJoin("kid-b1", joinCode)).toMatchObject({ code: "locked" });
    _resetJoinAttemptsForTests();
  });

  it("join requests are pending, not duplicated, and only the own teacher decides", () => {
    expect(requestJoin("kid-a1", joinCode.toLowerCase())).toMatchObject({ ok: true, status: "pending" });
    expect(requestJoin("kid-a1", joinCode)).toMatchObject({ code: "duplicate" });
    expect(requestJoin("kid-a2", joinCode)).toMatchObject({ ok: true });
    expect(requestJoin("kid-b1", joinCode)).toMatchObject({ ok: true });

    // Another teacher cannot see or decide this class's requests.
    expect(getTeacherDashboard("teacher-2").class).toBeNull();
    expect(decideMember("teacher-2", memberIdOf(classId, "kid-a1"), true)).toHaveProperty("error");

    expect(decideMember("teacher-1", memberIdOf(classId, "kid-a1"), true)).toMatchObject({ ok: true, status: "approved" });
    expect(decideMember("teacher-1", memberIdOf(classId, "kid-a2"), true)).toMatchObject({ ok: true });
    expect(decideMember("teacher-1", memberIdOf(classId, "kid-b1"), false)).toMatchObject({ ok: true, status: "rejected" });
    // Rejected student may ask again.
    expect(requestJoin("kid-b1", joinCode)).toMatchObject({ ok: true, status: "pending" });
    expect(decideMember("teacher-1", memberIdOf(classId, "kid-b1"), true)).toMatchObject({ ok: true });
  });

  it("parent sees the new-join alert for their own children only", () => {
    const overviewA = getParentClassOverview("parent-a");
    expect(overviewA.memberships).toHaveLength(2);
    expect(overviewA.memberships.every((m) => m.is_new_alert)).toBe(true);
    expect(overviewA.memberships[0].teacher_name).toBe("أستاذ سامي");
    const overviewB = getParentClassOverview("parent-b");
    expect(overviewB.memberships.map((m) => m.child_id)).toEqual(["kid-b1"]);
  });

  it("teacher dashboard shows class-only data, first names, no home fields", () => {
    const dash = getTeacherDashboard("teacher-1");
    expect(dash.students.map((s) => s.first_name).sort()).toEqual(["حازم", "حذيفة", "سارة"]);
    const json = JSON.stringify(dash);
    for (const forbidden of ["محمد", "أحمد", "@test.local", "parent-a", "kid-a1", "xp", "total_stars", "mistake"]) {
      expect(json).not.toContain(forbidden);
    }
    expect(Object.keys(dash.students[0]).sort()).toEqual(
      ["avatar", "class_average_pct", "class_points", "class_quizzes_done", "first_name", "grade_level", "last_class_activity_at", "member_id"].sort()
    );
  });

  it("class quiz from the bank: approved students only, solved and graded, points + honor", () => {
    // Pending/rejected/outside students cannot be assigned.
    expect(requestJoin("kid-mixed", joinCode)).toMatchObject({ ok: true }); // pending
    const bad = createClassQuiz(
      { id: "teacher-1" },
      {
        title: "كويز",
        subjectId: "subj-math-p4",
        unitIds: [],
        bankCount: 2,
        custom: [],
        memberIds: [memberIdOf(classId, "kid-mixed")],
      }
    );
    expect(bad).toHaveProperty("error");
    decideMember("teacher-1", memberIdOf(classId, "kid-mixed"), false);

    const res = createClassQuiz(
      { id: "teacher-1" },
      { title: "كويز الكسور", subjectId: "subj-math-p4", unitIds: ["unit-math-1"], bankCount: 3, custom: [] }
    );
    if ("error" in res) throw new Error(res.error);
    expect(res.assigned).toBe(3);

    // Student sees it in /quizzes list even though parent-quizzes flag is off.
    setSetting("parent_quizzes_all", "0");
    const mine = listChildQuizzes("kid-a1");
    expect(mine.pending).toHaveLength(1);
    const aid = mine.pending[0].assignment_id;
    const started = startChildAssignment("kid-a1", aid);
    if (!("assignment" in started) || !started.assignment) throw new Error("start failed");
    const questions = (started.assignment as { questions: Array<{ id: string; prompt: string }> }).questions;
    const answers: Record<string, string> = {};
    for (const q of questions) answers[q.id] = q.prompt.includes("١+١") ? "٢" : q.prompt.includes("٢+٢") ? "٤" : "٥";
    const submitted = submitChildAssignment("kid-a1", aid, answers);
    if (!("assignment" in submitted) || !submitted.assignment) throw new Error("submit failed");
    expect((submitted.assignment as { score: number }).score).toBe(2);

    const dash = getTeacherDashboard("teacher-1");
    const hazem = dash.students.find((s) => s.first_name === "حازم")!;
    expect(hazem.class_quizzes_done).toBe(1);
    expect(hazem.class_points).toBe(2);
    expect(hazem.class_average_pct).toBe(67);
    expect(hazem.last_class_activity_at).toBeTruthy();
    expect(dash.honor[0]).toMatchObject({ rank: 1, first_name: "حازم", class_points: 2 });

    const state = getStudentClassState("kid-a1");
    expect(state.memberships[0].honor?.my_rank).toBe(1);
    expect(state.memberships[0].honor?.top.length).toBeLessThanOrEqual(3);

    // Teacher quiz list/detail: own class only, first names, no child ids.
    expect(listTeacherClassQuizzes("teacher-2")).toHaveLength(0);
    expect(getTeacherClassQuizDetail("teacher-2", res.id)).toBeNull();
    const detail = getTeacherClassQuizDetail("teacher-1", res.id)!;
    expect(JSON.stringify(detail)).not.toContain("kid-a1");
    expect(detail.children.map((c) => c.first_name)).toContain("حازم");
    // The parent's own quiz list does not include the teacher's quiz.
    expect(listParentQuizzes("parent-a").map((q) => q.id)).not.toContain(res.id);
  });

  it("mixed grades: bank quiz refused with a clear message, hand-written works", () => {
    expect(requestJoin("kid-mixed", joinCode)).toMatchObject({ ok: true });
    decideMember("teacher-1", memberIdOf(classId, "kid-mixed"), true);
    const bank = createClassQuiz(
      { id: "teacher-1" },
      { title: "بنك", subjectId: "subj-math-p4", unitIds: [], bankCount: 2, custom: [] }
    );
    expect(bank).toHaveProperty("error");
    if ("error" in bank) expect(bank.error).toContain("صفوف مختلفة");
    const custom = createClassQuiz(
      { id: "teacher-1" },
      {
        title: "مكتوب",
        subjectId: "",
        unitIds: [],
        bankCount: 0,
        custom: [{ prompt: "٥+٥؟", options: ["٩", "١٠"], correct: 1 }],
      }
    );
    if ("error" in custom) throw new Error(custom.error);
    expect(custom.assigned).toBe(4);
  });

  it("parent withdraw blocks re-joining and solving; unblock lets the student ask again", () => {
    // Another parent cannot withdraw someone else's child.
    expect(parentWithdraw("parent-b", classId, "kid-a1")).toHaveProperty("error");

    expect(parentWithdraw("parent-a", classId, "kid-a1")).toMatchObject({ ok: true });
    expect(requestJoin("kid-a1", joinCode)).toMatchObject({ code: "blocked" });
    // Withdrawn student no longer sees/solves class quizzes.
    expect(listChildQuizzes("kid-a1").pending).toHaveLength(0);
    const assignment = getDb()
      .prepare(
        `SELECT a.id AS id FROM parent_quiz_assignments a JOIN class_quizzes cq ON cq.quiz_id = a.quiz_id
         WHERE a.child_id = 'kid-a1' AND a.status = 'pending' LIMIT 1`
      )
      .get() as { id: string };
    expect(getChildAssignment("kid-a1", assignment.id)).toBeNull();
    expect(startChildAssignment("kid-a1", assignment.id)).toHaveProperty("error");

    expect(parentUnblock("parent-a", classId, "kid-a1")).toMatchObject({ ok: true });
    expect(requestJoin("kid-a1", joinCode)).toMatchObject({ ok: true, status: "pending" });
    decideMember("teacher-1", memberIdOf(classId, "kid-a1"), true);
    expect(listChildQuizzes("kid-a1").pending.length).toBeGreaterThan(0);
  });

  it("student can withdraw themselves and ask again", () => {
    expect(studentWithdraw("kid-a2", classId)).toMatchObject({ ok: true });
    expect(getStudentClassState("kid-a2").memberships).toHaveLength(0);
    expect(requestJoin("kid-a2", joinCode)).toMatchObject({ ok: true, status: "pending" });
  });

  it("audit events are recorded", () => {
    const actions = (
      getDb().prepare("SELECT action FROM class_events WHERE class_id = ?").all(classId) as Array<{ action: string }>
    ).map((r) => r.action);
    for (const expected of [
      "class_created",
      "code_deactivated",
      "join_requested",
      "join_approved",
      "join_rejected",
      "class_quiz_created",
      "parent_withdrew",
      "parent_unblocked",
      "student_withdrew",
    ]) {
      expect(actions).toContain(expected);
    }
  });
});
