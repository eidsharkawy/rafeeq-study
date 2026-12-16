import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-school-membership-test-"));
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

import { closeDb, getDb } from "../db";
import { createSessionToken } from "../auth";
import { formatArabicDate } from "../dates";
import {
  _resetJoinAttemptsForTests,
  createSchool,
  decideMember,
  getSchoolOverview,
  getTeacherDashboard,
  getTeacherSchoolState,
  listSchoolMembers,
  listSchoolPendingRequests,
  listTeacherClasses,
  requestJoin,
  setTeacherClassesEnabled,
  teacherClassesEnabled,
} from "../teacher-classes";
import * as adminSchoolsRoute from "@/app/api/admin/schools/route";
import * as schoolRoute from "@/app/api/teacher/school/route";
import * as classRoute from "@/app/api/teacher/class/route";
import * as memberRoute from "@/app/api/teacher/members/[id]/route";
import * as quizRoute from "@/app/api/teacher/quiz/route";
import * as quizDetailRoute from "@/app/api/teacher/quiz/[id]/route";
import * as schedulesRoute from "@/app/api/teacher/schedules/route";
import * as competitionsRoute from "@/app/api/teacher/competitions/route";
import * as certificatesRoute from "@/app/api/teacher/certificates/route";
import * as reportRoute from "@/app/api/teacher/report/route";
import * as csvRoute from "@/app/api/teacher/report/csv/route";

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
const CUSTOM = [{ prompt: "٢+٣؟", options: ["٤", "٥"], correct: 1 }];

function seed() {
  const db = getDb();
  db.prepare("UPDATE parents SET google_sub = 'sub-owner' WHERE id = 'parent-owner'").run();
  const insParent = db.prepare(
    "INSERT INTO parents (id, email, name, role, status, created_at, last_login_at) VALUES (?, ?, ?, ?, 'active', ?, ?)"
  );
  insParent.run("mgr-a", "mgra@test.local", "مدير مدرسة النور", "teacher", NOW, NOW);
  insParent.run("mgr-b", "mgrb@test.local", "مدير مدرسة الأمل", "teacher", NOW, NOW);
  insParent.run("t-new", "tnew@test.local", "أستاذ كريم", "teacher", NOW, NOW);
  insParent.run("t-rej", "trej@test.local", "أستاذة سلمى", "teacher", NOW, NOW);
  insParent.run("t-b", "tb@test.local", "أستاذ طارق", "teacher", NOW, NOW);
  insParent.run("parent-home", "home@test.local", "ولي أمر البيت", "parent", NOW, NOW);

  db.prepare(
    "INSERT INTO children (id, parent_id, name, grade_level, avatar, created_at) VALUES ('kid-home', 'parent-home', 'يوسف العائلة', ?, '🦁', ?)"
  ).run(GRADE4, NOW);
  // Seed home study data that must NEVER be deleted or leaked.
  db.prepare(
    "INSERT INTO folders (id, parent_id, child_id, name, kind, subject_type, grade_level, created_at) VALUES ('home-folder', NULL, 'kid-home', 'مجلد البيت', 'subject', 'arabic', ?, ?)"
  ).run(GRADE4, NOW);
  db.prepare(
    "INSERT INTO vocab_words (id, folder_id, word, meaning_ar, created_at) VALUES ('home-word-1', 'home-folder', 'كلمة سرية', 'معنى منزلي', ?)"
  ).run(NOW);
}
seed();

const asUser = (id: string) => {
  cookieJar.token = createSessionToken(id);
};
const jsonReq = (url: string, method: string, body?: unknown) =>
  new Request(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

async function assertAllTeacherWorkRoutesDenied(teacherId: string, opts?: { classId?: string; memberId?: string; quizId?: string }) {
  asUser(teacherId);
  const qClass = opts?.classId ? `?class_id=${opts.classId}` : "";
  expect((await classRoute.GET(new Request(`http://x/api/teacher/class${qClass}`))).status).toBe(403);
  expect(
    (
      await classRoute.POST(
        jsonReq("http://x/api/teacher/class", "POST", {
          name: "فصل ممنوع",
          subject: "رياضيات",
          grade_level: GRADE4,
        })
      )
    ).status
  ).toBe(403);
  expect(
    (
      await classRoute.PATCH(
        jsonReq("http://x/api/teacher/class", "PATCH", { action: "rotate", class_id: opts?.classId })
      )
    ).status
  ).toBe(403);
  expect(
    (
      await memberRoute.POST(
        jsonReq("http://x/api/teacher/members/cm-x", "POST", { action: "approve", class_id: opts?.classId }),
        { params: Promise.resolve({ id: opts?.memberId || "cm-x" }) }
      )
    ).status
  ).toBe(403);
  expect((await quizRoute.GET(new Request(`http://x/api/teacher/quiz${qClass}`))).status).toBe(403);
  expect(
    (
      await quizRoute.POST(
        jsonReq("http://x/api/teacher/quiz", "POST", {
          class_id: opts?.classId,
          title: "كويز ممنوع",
          custom: CUSTOM,
        })
      )
    ).status
  ).toBe(403);
  expect(
    (
      await quizDetailRoute.GET(new Request(`http://x/api/teacher/quiz/q1${qClass}`), {
        params: Promise.resolve({ id: opts?.quizId || "q1" }),
      })
    ).status
  ).toBe(403);
  expect((await schedulesRoute.GET(new Request(`http://x/api/teacher/schedules${qClass}`))).status).toBe(403);
  expect(
    (
      await schedulesRoute.POST(
        jsonReq("http://x/api/teacher/schedules", "POST", {
          class_id: opts?.classId,
          title: "جدول ممنوع",
          cadence: "weekly",
          weekday: 6,
          custom: CUSTOM,
        })
      )
    ).status
  ).toBe(403);
  expect(
    (
      await schedulesRoute.PATCH(
        jsonReq("http://x/api/teacher/schedules", "PATCH", { id: "sch-x", action: "pause" })
      )
    ).status
  ).toBe(403);
  expect((await competitionsRoute.GET(new Request(`http://x/api/teacher/competitions${qClass}`))).status).toBe(403);
  expect(
    (
      await competitionsRoute.POST(
        jsonReq("http://x/api/teacher/competitions", "POST", {
          class_id: opts?.classId,
          title: "مسابقة ممنوعة",
          starts_at: new Date(Date.now() - 1000).toISOString(),
          ends_at: new Date(Date.now() + 3600e3).toISOString(),
          custom: CUSTOM,
        })
      )
    ).status
  ).toBe(403);
  expect((await certificatesRoute.GET(new Request(`http://x/api/teacher/certificates${qClass}`))).status).toBe(403);
  expect(
    (
      await certificatesRoute.POST(
        jsonReq("http://x/api/teacher/certificates", "POST", {
          class_id: opts?.classId,
          member_id: opts?.memberId || "cm-x",
          title: "شهادة",
          reason: "سبب",
        })
      )
    ).status
  ).toBe(403);
  expect((await reportRoute.GET(new Request(`http://x/api/teacher/report${qClass}`))).status).toBe(403);
  expect((await csvRoute.GET(new Request(`http://x/api/teacher/report/csv${qClass}`))).status).toBe(403);
}

let schoolAId = "";
let schoolACode = "";
let schoolBId = "";
let schoolBCode = "";

describe("feature flag OFF blocks all teacher & school routes", () => {
  it("stays off by default and denies school & work routes with 403", async () => {
    expect(teacherClassesEnabled()).toBe(false);
    asUser("mgr-a");
    const r1 = await schoolRoute.GET(new Request("http://x/api/teacher/school"));
    expect(r1.status).toBe(403);
    expect((await r1.json()).code).toBe("flag_off");
    const r2 = await schoolRoute.POST(jsonReq("http://x/api/teacher/school", "POST", { action: "create", name: "مدرسة" }));
    expect(r2.status).toBe(403);
    const r3 = await classRoute.GET(new Request("http://x/api/teacher/class"));
    expect(r3.status).toBe(403);
    // Owner cannot create a school while feature flag is OFF either.
    asUser("parent-owner");
    const r4 = await adminSchoolsRoute.POST(
      jsonReq("http://x/api/admin/schools", "POST", { name: "مدرسة مقفولة", coordinator_id: "mgr-a" })
    );
    expect(r4.status).toBe(403);

    setTeacherClassesEnabled(true);
    expect(teacherClassesEnabled()).toBe(true);
  });
});

describe("owner-only school creation & coordinator appointment (closes self-approval bypass)", () => {
  it("plain teacher cannot create a school via API (403) or library (forbidden), and zero rows are created", async () => {
    asUser("t-new");
    const res = await schoolRoute.POST(
      jsonReq("http://x/api/teacher/school", "POST", { action: "create", name: "مدرسة وهمية" })
    );
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("forbidden");

    // Library-level guard also rejects non-owner actors.
    const libRes = createSchool({ id: "t-new" }, { name: "مدرسة مباشرة", coordinatorId: "t-new" });
    expect(libRes).toMatchObject({ code: "forbidden" });

    expect((getDb().prepare("SELECT COUNT(*) AS n FROM schools").get() as { n: number }).n).toBe(0);
    expect((getDb().prepare("SELECT COUNT(*) AS n FROM school_teachers").get() as { n: number }).n).toBe(0);
  });

  it("non-owners (unauthenticated, plain parent, approved teacher) cannot access admin school endpoints", async () => {
    // Unauthenticated -> 401
    cookieJar.token = "";
    expect((await adminSchoolsRoute.GET()).status).toBe(401);
    expect(
      (
        await adminSchoolsRoute.POST(
          jsonReq("http://x/api/admin/schools", "POST", { name: "مدرسة", coordinator_id: "mgr-a" })
        )
      ).status
    ).toBe(401);

    // Plain parent -> 403
    asUser("parent-home");
    expect((await adminSchoolsRoute.GET()).status).toBe(403);
    expect(
      (
        await adminSchoolsRoute.POST(
          jsonReq("http://x/api/admin/schools", "POST", { name: "مدرسة", coordinator_id: "mgr-a" })
        )
      ).status
    ).toBe(403);

    // Approved teacher -> 403
    asUser("t-new");
    expect((await adminSchoolsRoute.GET()).status).toBe(403);
    expect(
      (
        await adminSchoolsRoute.POST(
          jsonReq("http://x/api/admin/schools", "POST", { name: "مدرسة", coordinator_id: "t-new" })
        )
      ).status
    ).toBe(403);
  });

  it("owner creates two schools (A and B) & appoints coordinators; appointing an already-approved teacher returns 409", async () => {
    asUser("parent-owner");
    const preList = await adminSchoolsRoute.GET();
    expect(preList.status).toBe(200);
    const preJson = await preList.json();
    expect(preJson.schools).toHaveLength(0);
    expect(preJson.eligible_coordinators.map((c: { id: string }) => c.id)).toContain("mgr-a");
    expect(preJson.eligible_coordinators.map((c: { id: string }) => c.id)).not.toContain("parent-home");

    const resA = await adminSchoolsRoute.POST(
      jsonReq("http://x/api/admin/schools", "POST", { name: "مدرسة النور", coordinator_id: "mgr-a" })
    );
    expect(resA.status).toBe(201);
    const jsonA = await resA.json();
    schoolAId = jsonA.school.id;
    schoolACode = jsonA.school.join_code;
    expect(jsonA.school).toMatchObject({
      name: "مدرسة النور",
      coordinator_id: "mgr-a",
      coordinator_name: "مدير مدرسة النور",
      members_count: 1,
      pending_requests_count: 0,
    });
    expect(getTeacherSchoolState("mgr-a")).toMatchObject({
      status: "approved",
      role: "coordinator",
      school_id: schoolAId,
    });

    // Appointing mgr-a (already approved in School A) to another school -> 409!
    const dupAppoint = await adminSchoolsRoute.POST(
      jsonReq("http://x/api/admin/schools", "POST", { name: "مدرسة ثانية", coordinator_id: "mgr-a" })
    );
    expect(dupAppoint.status).toBe(409);

    // Owner creates School B and appoints mgr-b.
    const resB = await adminSchoolsRoute.POST(
      jsonReq("http://x/api/admin/schools", "POST", { name: "مدرسة الأمل", coordinator_id: "mgr-b" })
    );
    expect(resB.status).toBe(201);
    const jsonB = await resB.json();
    schoolBId = jsonB.school.id;
    schoolBCode = jsonB.school.join_code;

    // Admin list shows both schools and no longer lists mgr-a/mgr-b as eligible.
    const postList = await (await adminSchoolsRoute.GET()).json();
    expect(postList.schools).toHaveLength(2);
    const eligibleIds = postList.eligible_coordinators.map((c: { id: string }) => c.id);
    expect(eligibleIds).not.toContain("mgr-a");
    expect(eligibleIds).not.toContain("mgr-b");
    expect(eligibleIds).toContain("t-new");

    // Manager A cannot request to join School B via route.
    asUser("mgr-a");
    const joinB = await schoolRoute.POST(
      jsonReq("http://x/api/teacher/school", "POST", { action: "request_join", code: schoolBCode })
    );
    expect(joinB.status).toBe(409);

    // DB-level constraint: raw INSERT of a second active/pending membership for mgr-a fails!
    expect(() =>
      getDb()
        .prepare(
          "INSERT INTO school_teachers (id, school_id, teacher_id, role, status, joined_at, requested_at) VALUES ('sm-raw-1', ?, 'mgr-a', 'teacher', 'approved', ?, ?)"
        )
        .run(schoolBId, NOW, NOW)
    ).toThrow(/UNIQUE/i);
    expect(() =>
      getDb()
        .prepare(
          "INSERT INTO school_teachers (id, school_id, teacher_id, role, status, joined_at, requested_at) VALUES ('sm-raw-2', ?, 'mgr-a', 'teacher', 'pending', ?, ?)"
        )
        .run(schoolBId, NOW, NOW)
    ).toThrow(/UNIQUE/i);
  });
});

describe("manager-approved joining, one-school-per-teacher, and no work before approval", () => {
  it("code lookup creates NO membership; code entry creates pending request only; pending teacher denied all work routes & cannot be appointed coordinator (409)", async () => {
    _resetJoinAttemptsForTests();
    // Teacher with NO school is denied every work route.
    await assertAllTeacherWorkRoutesDenied("t-new");

    // Lookup by code finds school name, creates NO membership and NO pending request.
    asUser("t-new");
    const lookup = await schoolRoute.POST(jsonReq("http://x/api/teacher/school", "POST", { action: "lookup", code: schoolACode }));
    expect(lookup.status).toBe(200);
    expect((await lookup.json()).school).toEqual({ id: schoolAId, name: "مدرسة النور" });
    expect(getTeacherSchoolState("t-new").status).toBe("none");

    // Submitting join via legacy "join" action ALSO only creates a PENDING request (never instant membership).
    const reqRes = await schoolRoute.POST(jsonReq("http://x/api/teacher/school", "POST", { action: "join", code: schoolACode }));
    expect(reqRes.status).toBe(201);
    const reqJson = await reqRes.json();
    expect(reqJson.status).toBe("pending");
    expect(reqJson.school_id).toBe(schoolAId);
    expect(getTeacherSchoolState("t-new").status).toBe("pending");

    // Pending teacher still cannot view school overview or use ANY work route.
    expect((await schoolRoute.GET(new Request(`http://x/api/teacher/school?school_id=${schoolAId}`))).status).toBe(403);
    await assertAllTeacherWorkRoutesDenied("t-new");

    // Pending request to School A blocks requesting School B (route + DB constraint)
    // AND blocks owner from appointing t-new as coordinator of another school (409).
    asUser("t-new");
    const blockedB = await schoolRoute.POST(jsonReq("http://x/api/teacher/school", "POST", { action: "request_join", code: schoolBCode }));
    expect(blockedB.status).toBe(409);
    asUser("parent-owner");
    const pendingAppoint = await adminSchoolsRoute.POST(
      jsonReq("http://x/api/admin/schools", "POST", { name: "مدرسة ممنوعة", coordinator_id: "t-new" })
    );
    expect(pendingAppoint.status).toBe(409);
    const adminList = await (await adminSchoolsRoute.GET()).json();
    expect(adminList.eligible_coordinators.map((c: { id: string }) => c.id)).not.toContain("t-new");
    expect(adminList.schools.find((s: { id: string }) => s.id === schoolAId).pending_requests_count).toBe(1);
    expect(() =>
      getDb()
        .prepare(
          "INSERT INTO school_teachers (id, school_id, teacher_id, role, status, joined_at, requested_at) VALUES ('sm-raw-3', ?, 't-new', 'teacher', 'pending', ?, ?)"
        )
        .run(schoolBId, NOW, NOW)
    ).toThrow(/UNIQUE/i);
  });

  it("withdrawing pending request to A allows requesting B; after approval teacher works in B", async () => {
    asUser("t-new");
    const wd = await schoolRoute.POST(jsonReq("http://x/api/teacher/school", "POST", { action: "withdraw" }));
    expect(wd.status).toBe(200);
    expect((await wd.json()).status).toBe("withdrawn");
    expect(getTeacherSchoolState("t-new").status).toBe("withdrawn");

    // Now request School B succeeds!
    const reqB = await schoolRoute.POST(jsonReq("http://x/api/teacher/school", "POST", { action: "request_join", code: schoolBCode }));
    expect(reqB.status).toBe(201);
    const reqBId = (await reqB.json()).request_id as string;

    // Manager A cannot see or decide School B's request!
    asUser("mgr-a");
    expect((await schoolRoute.GET(new Request(`http://x/api/teacher/school?school_id=${schoolBId}`))).status).toBe(403);
    expect(listSchoolPendingRequests("mgr-a", schoolBId)).toBeNull();
    expect(listSchoolMembers("mgr-a", schoolBId)).toBeNull();
    const crossDecide = await schoolRoute.POST(
      jsonReq("http://x/api/teacher/school", "POST", {
        action: "decide_request",
        request_id: reqBId,
        decision: "approve",
      })
    );
    expect(crossDecide.status).toBe(403);

    // Manager B approves t-new in School B.
    asUser("mgr-b");
    const approveRes = await schoolRoute.POST(
      jsonReq("http://x/api/teacher/school", "POST", {
        action: "decide_request",
        request_id: reqBId,
        decision: "approve",
      })
    );
    expect(approveRes.status).toBe(200);
    expect(getTeacherSchoolState("t-new")).toMatchObject({ status: "approved", school_id: schoolBId });

    // Approved t-new cannot request School A.
    asUser("t-new");
    const blockedA = await schoolRoute.POST(jsonReq("http://x/api/teacher/school", "POST", { action: "request_join", code: schoolACode }));
    expect(blockedA.status).toBe(409);

    // Approved t-new can now use ALL teacher work routes!
    const createCls = await classRoute.POST(
      jsonReq("http://x/api/teacher/class", "POST", {
        name: "فصل كريم في الأمل",
        subject: "رياضيات",
        grade_level: GRADE4,
      })
    );
    expect(createCls.status).toBe(201);
    const cls = (await createCls.json()).class as { id: string; join_code: string; school_id: string };
    expect(cls.school_id).toBe(schoolBId);

    // Student joins class and teacher approves, creates quiz, schedule, competition, certificate, report, CSV.
    expect(requestJoin("kid-home", cls.join_code)).toMatchObject({ ok: true, status: "pending" });
    const memberRow = getDb()
      .prepare("SELECT id FROM class_members WHERE class_id = ? AND child_id = 'kid-home'")
      .get(cls.id) as { id: string };
    expect(
      (
        await memberRoute.POST(
          jsonReq(`http://x/api/teacher/members/${memberRow.id}`, "POST", { action: "approve", class_id: cls.id }),
          { params: Promise.resolve({ id: memberRow.id }) }
        )
      ).status
    ).toBe(200);
    const quizRes = await quizRoute.POST(
      jsonReq("http://x/api/teacher/quiz", "POST", { class_id: cls.id, title: "كويز الأمل", custom: CUSTOM })
    );
    expect(quizRes.status).toBe(201);
    const quizId = (await quizRes.json()).id as string;
    expect(
      (await quizDetailRoute.GET(new Request(`http://x/api/teacher/quiz/${quizId}?class_id=${cls.id}`), { params: Promise.resolve({ id: quizId }) })).status
    ).toBe(200);
    expect(
      (
        await schedulesRoute.POST(
          jsonReq("http://x/api/teacher/schedules", "POST", {
            class_id: cls.id,
            title: "جدول الأمل",
            cadence: "weekly",
            weekday: 6,
            custom: CUSTOM,
          })
        )
      ).status
    ).toBe(201);
    expect(
      (
        await competitionsRoute.POST(
          jsonReq("http://x/api/teacher/competitions", "POST", {
            class_id: cls.id,
            title: "مسابقة الأمل",
            starts_at: new Date(Date.now() - 3600e3).toISOString(),
            ends_at: new Date(Date.now() + 3600e3).toISOString(),
            custom: CUSTOM,
          })
        )
      ).status
    ).toBe(201);
    expect(
      (
        await certificatesRoute.POST(
          jsonReq("http://x/api/teacher/certificates", "POST", {
            class_id: cls.id,
            member_id: memberRow.id,
            title: "شهادة تفوق",
            reason: "إجادة ممتازة",
          })
        )
      ).status
    ).toBe(201);
    expect((await reportRoute.GET(new Request(`http://x/api/teacher/report?class_id=${cls.id}`))).status).toBe(200);
    expect((await csvRoute.GET(new Request(`http://x/api/teacher/report/csv?class_id=${cls.id}`))).status).toBe(200);
  });
});

describe("rejection, removal, and leaving immediately cut access while preserving data", () => {
  it("rejection blocks work, keeps account active, and allows requesting again", async () => {
    asUser("t-rej");
    const reqRes = await schoolRoute.POST(jsonReq("http://x/api/teacher/school", "POST", { action: "request_join", code: schoolACode }));
    const reqId = (await reqRes.json()).request_id as string;

    asUser("mgr-a");
    const rejRes = await schoolRoute.POST(
      jsonReq("http://x/api/teacher/school", "POST", {
        action: "decide_request",
        request_id: reqId,
        decision: "reject",
      })
    );
    expect(rejRes.status).toBe(200);

    // Rejected teacher cannot use work routes, CANNOT bypass by creating a fake school (403),
    // still reads own status, and can request again!
    await assertAllTeacherWorkRoutesDenied("t-rej");
    asUser("t-rej");
    const schoolsCountBefore = (getDb().prepare("SELECT COUNT(*) AS n FROM schools").get() as { n: number }).n;
    const bypassCreate = await schoolRoute.POST(
      jsonReq("http://x/api/teacher/school", "POST", { action: "create", name: "مدرسة تحايل" })
    );
    expect(bypassCreate.status).toBe(403);
    expect((getDb().prepare("SELECT COUNT(*) AS n FROM schools").get() as { n: number }).n).toBe(schoolsCountBefore);
    const statusRes = await schoolRoute.GET(new Request("http://x/api/teacher/school"));
    expect(statusRes.status).toBe(200);
    const statusJson = await statusRes.json();
    expect(statusJson.membership).toMatchObject({ status: "rejected", school_name: "مدرسة النور", can_request: true });

    // Can re-request School B (or A again).
    const retry = await schoolRoute.POST(jsonReq("http://x/api/teacher/school", "POST", { action: "request_join", code: schoolBCode }));
    expect(retry.status).toBe(201);
  });

  it("manager removal immediately cuts class/school access, archives classes, preserves account & home data, and blocks cross-school access even after re-joining another school", async () => {
    // Get t-new's class, member, quiz from School B before removal.
    const oldClass = listTeacherClasses("t-new")[0];
    expect(oldClass).toBeTruthy();
    const memberRow = getDb()
      .prepare("SELECT id FROM class_members WHERE class_id = ? AND child_id = 'kid-home'")
      .get(oldClass.id) as { id: string };
    const quizRow = getDb()
      .prepare("SELECT quiz_id FROM class_quizzes WHERE class_id = ? LIMIT 1")
      .get(oldClass.id) as { quiz_id: string };
    const tNewSchoolMember = listSchoolMembers("mgr-b", schoolBId)!.find((m) => m.name === "أستاذ كريم")!;

    // Manager A CANNOT remove School B's member!
    asUser("mgr-a");
    const crossRemove = await schoolRoute.POST(
      jsonReq("http://x/api/teacher/school", "POST", {
        action: "remove_member",
        member_id: tNewSchoolMember.id,
      })
    );
    expect(crossRemove.status).toBe(403);

    // Manager B removes t-new from School B.
    asUser("mgr-b");
    const removeRes = await schoolRoute.POST(
      jsonReq("http://x/api/teacher/school", "POST", {
        action: "remove_member",
        member_id: tNewSchoolMember.id,
      })
    );
    expect(removeRes.status).toBe(200);

    // Immediately on the VERY NEXT request (same session token — zero cached rights), t-new is denied everything!
    await assertAllTeacherWorkRoutesDenied("t-new", {
      classId: oldClass.id,
      memberId: memberRow.id,
      quizId: quizRow.quiz_id,
    });
    expect((await schoolRoute.GET(new Request(`http://x/api/teacher/school?school_id=${schoolBId}`))).status).toBe(403);
    expect(getTeacherDashboard("t-new").class).toBeNull();
    expect(getTeacherDashboard("t-new", oldClass.id).class).toBeNull();

    // Class row preserved & archived (not deleted), code deactivated, schedules paused.
    const archivedCls = getDb().prepare("SELECT archived_at, code_active FROM classes WHERE id = ?").get(oldClass.id) as {
      archived_at: string | null;
      code_active: number;
    };
    expect(archivedCls.archived_at).toBeTruthy();
    expect(archivedCls.code_active).toBe(0);
    const activeSchedules = getDb()
      .prepare("SELECT COUNT(*) AS n FROM class_quiz_schedules WHERE class_id = ? AND active = 1")
      .get(oldClass.id) as { n: number };
    expect(activeSchedules.n).toBe(0);

    // Student home data & teacher account completely untouched!
    expect(getDb().prepare("SELECT status FROM parents WHERE id = 't-new'").get()).toEqual({ status: "active" });
    expect(getDb().prepare("SELECT word FROM vocab_words WHERE id = 'home-word-1'").get()).toEqual({ word: "كلمة سرية" });
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM class_certificates WHERE class_id = ?").get(oldClass.id)).toEqual({ n: 1 });

    // Removed teacher can still log in, see status, and request School A!
    asUser("t-new");
    const statusRes = await schoolRoute.GET(new Request("http://x/api/teacher/school"));
    expect(statusRes.status).toBe(200);
    expect((await statusRes.json()).membership).toMatchObject({ status: "removed", school_name: "مدرسة الأمل", can_request: true });

    const reqA = await schoolRoute.POST(jsonReq("http://x/api/teacher/school", "POST", { action: "request_join", code: schoolACode }));
    expect(reqA.status).toBe(201);
    const reqAId = (await reqA.json()).request_id as string;

    // Manager A approves t-new in School A.
    asUser("mgr-a");
    expect(
      (
        await schoolRoute.POST(
          jsonReq("http://x/api/teacher/school", "POST", {
            action: "decide_request",
            request_id: reqAId,
            decision: "approve",
          })
        )
      ).status
    ).toBe(200);

    // Even AFTER approval in School A, t-new STILL cannot access their archived School B class!
    asUser("t-new");
    expect((await classRoute.GET(new Request(`http://x/api/teacher/class?class_id=${oldClass.id}`))).status).toBe(404);
    expect(decideMember("t-new", memberRow.id, true, oldClass.id)).toHaveProperty("error");
    expect(listTeacherClasses("t-new")).toHaveLength(0);
  });

  it("teacher leaving school immediately cuts access, archives classes, and allows requesting again", async () => {
    asUser("t-new");
    const createCls = await classRoute.POST(
      jsonReq("http://x/api/teacher/class", "POST", {
        name: "فصل كريم في النور",
        subject: "علوم",
        grade_level: GRADE4,
      })
    );
    expect(createCls.status).toBe(201);
    const clsA = (await createCls.json()).class as { id: string };

    // Coordinator A cannot leave while t-new is still an approved member; error tells them to contact platform admin.
    asUser("mgr-a");
    const coordLeaveBlocked = await schoolRoute.POST(jsonReq("http://x/api/teacher/school", "POST", { action: "leave" }));
    expect(coordLeaveBlocked.status).toBe(409);
    expect((await coordLeaveBlocked.json()).error).toContain("إدارة المنصة");

    // t-new leaves School A.
    asUser("t-new");
    const leaveRes = await schoolRoute.POST(jsonReq("http://x/api/teacher/school", "POST", { action: "leave" }));
    expect(leaveRes.status).toBe(200);
    expect((await leaveRes.json()).status).toBe("left");

    // Immediately denied every work route!
    await assertAllTeacherWorkRoutesDenied("t-new", { classId: clsA.id });
    expect((await schoolRoute.GET(new Request(`http://x/api/teacher/school?school_id=${schoolAId}`))).status).toBe(403);

    // Class preserved & archived; student home data untouched; account can request again.
    const row = getDb().prepare("SELECT archived_at FROM classes WHERE id = ?").get(clsA.id) as { archived_at: string | null };
    expect(row.archived_at).toBeTruthy();
    expect(getTeacherSchoolState("t-new")).toMatchObject({ status: "left", can_request: true });
    expect(getDb().prepare("SELECT word FROM vocab_words WHERE id = 'home-word-1'").get()).toEqual({ word: "كلمة سرية" });
  });
});

describe("manager view response shape & privacy assertions", () => {
  it("manager overview exposes only aggregate data + teacher request metadata (no student home/family data or emails)", async () => {
    // t-b submits a pending request to School A so pending_requests is populated.
    asUser("t-b");
    expect(
      (await schoolRoute.POST(jsonReq("http://x/api/teacher/school", "POST", { action: "request_join", code: schoolACode }))).status
    ).toBe(201);

    asUser("mgr-a");
    const overviewRes = await schoolRoute.GET(new Request(`http://x/api/teacher/school?school_id=${schoolAId}`));
    expect(overviewRes.status).toBe(200);
    const overview = await overviewRes.json();

    expect(Array.isArray(overview.pending_requests)).toBe(true);
    expect(overview.pending_requests).toHaveLength(1);
    expect(Object.keys(overview.pending_requests[0]).sort()).toEqual(["id", "requested_at", "status", "teacher_name"]);
    expect(overview.pending_requests[0]).toMatchObject({ teacher_name: "أستاذ طارق", status: "pending" });

    expect(Array.isArray(overview.teachers)).toBe(true);
    expect(Object.keys(overview.teachers[0]).sort()).toEqual(["classes_count", "id", "joined_at", "name", "role", "students_count"]);
    expect(overview.archived_classes_count).toBe(1); // t-new's archived class from when they left

    // Zero student home/family fields or emails leak anywhere in the response.
    const serialized = JSON.stringify(overview);
    for (const forbidden of ["@test.local", "العائلة", "kid-home", "parent-home", "كلمة سرية", "home-folder", "مجلد البيت", '"xp"']) {
      expect(serialized).not.toContain(forbidden);
    }

    // Regular member of School B (approve t-rej in B) sees NO manager lists or join_code.
    asUser("mgr-b");
    const pendingB = listSchoolPendingRequests("mgr-b", schoolBId)!;
    expect(pendingB).toHaveLength(1);
    await schoolRoute.POST(
      jsonReq("http://x/api/teacher/school", "POST", {
        action: "decide_request",
        request_id: pendingB[0].id,
        decision: "approve",
      })
    );
    asUser("t-rej");
    const regOverview = getSchoolOverview("t-rej", schoolBId)!;
    expect(regOverview.teachers).toBeNull();
    expect(regOverview.pending_requests).toBeNull();
    expect(regOverview.classes).toBeNull();
    expect(regOverview.school.join_code).toBeNull();
    // Regular teacher cannot approve/reject or remove members.
    expect(
      (
        await schoolRoute.POST(
          jsonReq("http://x/api/teacher/school", "POST", {
            action: "decide_request",
            request_id: overview.pending_requests[0].id,
            decision: "approve",
          })
        )
      ).status
    ).toBe(403);
  });

  it("formatArabicDate renders Western digits in Arabic date strings (no Eastern Arabic glyph/bidi garbling)", () => {
    const formatted = formatArabicDate("2026-12-16T06:30:00.000Z");
    expect(formatted).toBe("16 ديسمبر 2026");
    expect(formatted).not.toMatch(/[٠-٩]/);
  });
});
