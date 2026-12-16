import { NextResponse } from "next/server";
import { requireApprovedSchoolTeacherSession, requireTeacherSession } from "@/lib/auth";
import {
  createSchool,
  decideSchoolRequest,
  getSchoolOverview,
  getTeacherSchoolState,
  leaveSchool,
  linkClassToSchool,
  listTeacherSchools,
  lookupSchoolByCode,
  removeSchoolMember,
  requestJoinSchool,
  updateSchoolCode,
  withdrawSchoolRequest,
} from "@/lib/teacher-classes";

export const dynamic = "force-dynamic";

function errorStatus(code?: string): number {
  if (code === "forbidden" || code === "flag_off" || code === "no_school") return 403;
  if (code === "not_found") return 404;
  if (code === "conflict") return 409;
  if (code === "locked") return 429;
  return 400;
}

/**
 * Schools & membership:
 * - GET (no params) -> teacher identity + current school membership state + approved schools list (0 or 1).
 * - GET ?code= -> read-only lookup of a school by join code (NEVER creates membership).
 * - GET ?school_id= -> overview for an APPROVED member of that school only (403 otherwise).
 */
export async function GET(request: Request) {
  const { teacher, error } = await requireTeacherSession();
  if (error || !teacher) return error!;
  const params = new URL(request.url).searchParams;
  const schoolId = params.get("school_id");
  const code = params.get("code");
  if (code) {
    const result = lookupSchoolByCode(teacher.id, code);
    if ("error" in result) {
      return NextResponse.json({ error: result.error, code: result.code }, { status: errorStatus(result.code) });
    }
    return NextResponse.json(result);
  }
  if (!schoolId) {
    return NextResponse.json({
      teacher: { id: teacher.id, name: teacher.name },
      membership: getTeacherSchoolState(teacher.id),
      schools: listTeacherSchools(teacher.id),
    });
  }
  const overview = getSchoolOverview(teacher.id, schoolId);
  if (!overview) {
    return NextResponse.json(
      { error: "المدرسة دي مش من مدارسك أو عضويتك مش معتمدة", code: "forbidden" },
      { status: 403 }
    );
  }
  return NextResponse.json(overview);
}

/**
 * POST actions:
 * - "lookup" {code}: find school name by join code (no membership created)
 * - "request_join" (or legacy "join") {code}: submit a pending join request (NO instant membership)
 * - "withdraw": withdraw own pending join request
 * - "leave": leave own approved school (immediately cuts access & archives own school classes)
 * - "create" {name}: create a school (only when teacher has no approved/pending school)
 * - "decide_request" {request_id, decision: "approve"|"reject"}: coordinator of that school only
 * - "remove_member" {member_id}: coordinator of that school only
 */
export async function POST(request: Request) {
  const { teacher, error } = await requireTeacherSession();
  if (error || !teacher) return error!;
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const action = String(body.action || "");

  if (action === "lookup") {
    const result = lookupSchoolByCode(teacher.id, body.code);
    if ("error" in result) {
      return NextResponse.json({ error: result.error, code: result.code }, { status: errorStatus(result.code) });
    }
    return NextResponse.json(result);
  }
  if (action === "request_join" || action === "join") {
    const result = requestJoinSchool(teacher.id, body.code);
    if ("error" in result) {
      return NextResponse.json({ error: result.error, code: result.code }, { status: errorStatus(result.code) });
    }
    return NextResponse.json(result, { status: 201 });
  }
  if (action === "withdraw") {
    const result = withdrawSchoolRequest(teacher.id);
    if ("error" in result) {
      return NextResponse.json({ error: result.error, code: result.code }, { status: errorStatus(result.code) });
    }
    return NextResponse.json(result);
  }
  if (action === "leave") {
    const result = leaveSchool(teacher.id);
    if ("error" in result) {
      return NextResponse.json({ error: result.error, code: result.code }, { status: errorStatus(result.code) });
    }
    return NextResponse.json(result);
  }
  if (action === "create") {
    const result = createSchool(teacher, { name: String(body.name || "") });
    if ("error" in result) {
      return NextResponse.json({ error: result.error, code: result.code }, { status: errorStatus(result.code) });
    }
    return NextResponse.json(result, { status: 201 });
  }
  if (action === "decide_request") {
    const decision = String(body.decision || "");
    if (decision !== "approve" && decision !== "reject") {
      return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
    }
    const result = decideSchoolRequest(teacher.id, String(body.request_id || ""), decision === "approve");
    if ("error" in result) {
      return NextResponse.json({ error: result.error, code: result.code }, { status: errorStatus(result.code) });
    }
    return NextResponse.json(result);
  }
  if (action === "remove_member") {
    const result = removeSchoolMember(teacher.id, String(body.member_id || ""));
    if ("error" in result) {
      return NextResponse.json({ error: result.error, code: result.code }, { status: errorStatus(result.code) });
    }
    return NextResponse.json(result);
  }
  return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
}

/**
 * Approved school members only:
 * - action: "deactivate" | "activate" | "rotate" {school_id} — coordinator controls the school code.
 * - action: "link_class" {class_id, school_id} — links own class to own approved school.
 */
export async function PATCH(request: Request) {
  const { teacher, error } = await requireApprovedSchoolTeacherSession();
  if (error || !teacher) return error!;
  const body = (await request.json().catch(() => ({}))) as {
    action?: string;
    school_id?: string | null;
    class_id?: string;
  };
  if (body.action === "link_class") {
    const result = linkClassToSchool(teacher.id, String(body.class_id || ""), body.school_id || null);
    if ("error" in result) {
      return NextResponse.json({ error: result.error, code: result.code }, { status: errorStatus(result.code) });
    }
    return NextResponse.json(result);
  }
  if (body.action !== "deactivate" && body.action !== "activate" && body.action !== "rotate") {
    return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  }
  const result = updateSchoolCode(teacher.id, String(body.school_id || ""), body.action);
  if ("error" in result) {
    return NextResponse.json({ error: result.error, code: result.code }, { status: errorStatus(result.code) });
  }
  return NextResponse.json(result);
}
