import { NextResponse } from "next/server";
import { requireApprovedSchoolTeacherSession } from "@/lib/auth";
import { createClass, getTeacherDashboard, updateJoinCode } from "@/lib/teacher-classes";

export const dynamic = "force-dynamic";

/** Dashboard for the selected class (?class_id=, own classes only; default oldest). */
export async function GET(request: Request) {
  const { teacher, error } = await requireApprovedSchoolTeacherSession();
  if (error || !teacher) return error!;
  const classId = new URL(request.url).searchParams.get("class_id");
  const dashboard = getTeacherDashboard(teacher.id, classId);
  if (classId && !dashboard.class) {
    return NextResponse.json({ error: "الفصل ده مش من فصولك" }, { status: 404 });
  }
  return NextResponse.json({
    teacher: { id: teacher.id, name: teacher.name },
    ...dashboard,
  });
}

export async function POST(request: Request) {
  const { teacher, error } = await requireApprovedSchoolTeacherSession();
  if (error || !teacher) return error!;
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const result = createClass(teacher, {
    name: String(body.name || ""),
    subject: String(body.subject || ""),
    grade_level: String(body.grade_level || ""),
    school_id: typeof body.school_id === "string" && body.school_id ? body.school_id : null,
  });
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json(result, { status: 201 });
}

/** Join-code actions: deactivate (cancel), activate, rotate (new code). */
export async function PATCH(request: Request) {
  const { teacher, error } = await requireApprovedSchoolTeacherSession();
  if (error || !teacher) return error!;
  const body = (await request.json().catch(() => ({}))) as { action?: string; class_id?: string };
  if (body.action !== "deactivate" && body.action !== "activate" && body.action !== "rotate") {
    return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  }
  const result = updateJoinCode(teacher.id, body.action, body.class_id || null);
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json(result);
}
