import { NextResponse } from "next/server";
import { requireTeacherSession } from "@/lib/auth";
import { createClass, getTeacherDashboard, updateJoinCode } from "@/lib/teacher-classes";

export const dynamic = "force-dynamic";

/** The teacher's class dashboard: class, join requests, students, honor, quizzes. */
export async function GET() {
  const { teacher, error } = await requireTeacherSession();
  if (error || !teacher) return error!;
  return NextResponse.json({
    teacher: { id: teacher.id, name: teacher.name },
    ...getTeacherDashboard(teacher.id),
  });
}

export async function POST(request: Request) {
  const { teacher, error } = await requireTeacherSession();
  if (error || !teacher) return error!;
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const result = createClass(teacher, {
    name: String(body.name || ""),
    subject: String(body.subject || ""),
    grade_level: String(body.grade_level || ""),
  });
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json(result, { status: 201 });
}

/** Join-code actions: deactivate (cancel), activate, rotate (new code). */
export async function PATCH(request: Request) {
  const { teacher, error } = await requireTeacherSession();
  if (error || !teacher) return error!;
  const body = (await request.json().catch(() => ({}))) as { action?: string };
  if (body.action !== "deactivate" && body.action !== "activate" && body.action !== "rotate") {
    return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  }
  const result = updateJoinCode(teacher.id, body.action);
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json(result);
}
