import { NextResponse } from "next/server";
import { requireTeacherSession } from "@/lib/auth";
import {
  createSchool,
  getSchoolOverview,
  joinSchool,
  linkClassToSchool,
  listTeacherSchools,
  updateSchoolCode,
} from "@/lib/teacher-classes";

export const dynamic = "force-dynamic";

/**
 * Schools (phase 3): GET ?school_id= -> overview for a member teacher
 * (honor board + aggregate comparisons; coordinator also teachers/classes
 * aggregates). Without school_id -> the teacher's schools.
 */
export async function GET(request: Request) {
  const { teacher, error } = await requireTeacherSession();
  if (error || !teacher) return error!;
  const schoolId = new URL(request.url).searchParams.get("school_id");
  if (!schoolId) return NextResponse.json({ schools: listTeacherSchools(teacher.id) });
  const overview = getSchoolOverview(teacher.id, schoolId);
  if (!overview) return NextResponse.json({ error: "المدرسة دي مش من مدارسك" }, { status: 404 });
  return NextResponse.json(overview);
}

/** action: "create" {name} (become coordinator) | "join" {code}. */
export async function POST(request: Request) {
  const { teacher, error } = await requireTeacherSession();
  if (error || !teacher) return error!;
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  if (body.action === "create") {
    const result = createSchool(teacher, { name: String(body.name || "") });
    if ("error" in result) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json(result, { status: 201 });
  }
  if (body.action === "join") {
    const result = joinSchool(teacher.id, body.code);
    if ("error" in result) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json(result);
  }
  return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
}

/**
 * action: "deactivate" | "activate" | "rotate" {school_id} — coordinator
 * controls the school code. action: "link_class" {class_id, school_id|null}
 * links one of the teacher's own classes to their school (or unlinks).
 */
export async function PATCH(request: Request) {
  const { teacher, error } = await requireTeacherSession();
  if (error || !teacher) return error!;
  const body = (await request.json().catch(() => ({}))) as {
    action?: string;
    school_id?: string | null;
    class_id?: string;
  };
  if (body.action === "link_class") {
    const result = linkClassToSchool(teacher.id, String(body.class_id || ""), body.school_id || null);
    if ("error" in result) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json(result);
  }
  if (body.action !== "deactivate" && body.action !== "activate" && body.action !== "rotate") {
    return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  }
  const result = updateSchoolCode(teacher.id, String(body.school_id || ""), body.action);
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json(result);
}
