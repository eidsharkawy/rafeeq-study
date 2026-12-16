import { NextResponse } from "next/server";
import { requireApprovedSchoolTeacherSession } from "@/lib/auth";
import {
  createQuizSchedule,
  listQuizSchedules,
  updateQuizSchedule,
} from "@/lib/teacher-classes";
import { quizTemplateFromBody } from "../template";

export const dynamic = "force-dynamic";

/** The teacher's recurring quiz schedules (due ones materialize lazily). */
export async function GET(request: Request) {
  const { teacher, error } = await requireApprovedSchoolTeacherSession();
  if (error || !teacher) return error!;
  const classId = new URL(request.url).searchParams.get("class_id");
  return NextResponse.json({ schedules: listQuizSchedules(teacher.id, new Date(), classId) });
}

export async function POST(request: Request) {
  const { teacher, error } = await requireApprovedSchoolTeacherSession();
  if (error || !teacher) return error!;
  try {
    const b = (await request.json()) as Record<string, unknown>;
    const result = createQuizSchedule(teacher.id, {
      ...quizTemplateFromBody(b),
      classId: typeof b.class_id === "string" && b.class_id ? b.class_id : null,
      title: String(b.title || ""),
      cadence: b.cadence === "monthly" ? "monthly" : "weekly",
      weekday: b.weekday === null || b.weekday === undefined ? null : Number(b.weekday),
      monthDay: b.month_day === null || b.month_day === undefined ? null : Number(b.month_day),
      dueDays: b.due_days === null || b.due_days === undefined ? 3 : Number(b.due_days),
    });
    if ("error" in result) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json(result, { status: 201 });
  } catch {
    return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  }
}

/** action: "pause" | "resume" | "delete" {id} — own class only. */
export async function PATCH(request: Request) {
  const { teacher, error } = await requireApprovedSchoolTeacherSession();
  if (error || !teacher) return error!;
  const body = (await request.json().catch(() => ({}))) as { id?: string; action?: string };
  if (body.action !== "pause" && body.action !== "resume" && body.action !== "delete") {
    return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  }
  const result = updateQuizSchedule(teacher.id, String(body.id || ""), body.action);
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json(result);
}
