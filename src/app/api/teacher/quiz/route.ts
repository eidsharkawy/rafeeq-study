import { NextResponse } from "next/server";
import { requireApprovedSchoolTeacherSession } from "@/lib/auth";
import { createClassQuiz, getTeacherQuizOptions } from "@/lib/teacher-classes";

export const dynamic = "force-dynamic";

/** Question-bank options for the class grade. */
export async function GET(request: Request) {
  const { teacher, error } = await requireApprovedSchoolTeacherSession();
  if (error || !teacher) return error!;
  const classId = new URL(request.url).searchParams.get("class_id");
  return NextResponse.json(getTeacherQuizOptions(teacher.id, classId));
}

/** Create a class quiz for approved students only. */
export async function POST(request: Request) {
  const { teacher, error } = await requireApprovedSchoolTeacherSession();
  if (error || !teacher) return error!;
  try {
    const b = (await request.json()) as Record<string, unknown>;
    const result = createClassQuiz(teacher, {
      classId: typeof b.class_id === "string" && b.class_id ? b.class_id : null,
      title: String(b.title || "").trim(),
      subjectId: String(b.subject_id || ""),
      unitIds: Array.isArray(b.unit_ids) ? b.unit_ids.map(String).slice(0, 80) : [],
      bankCount: Number(b.bank_count) || 0,
      custom: Array.isArray(b.custom)
        ? (b.custom as Array<Record<string, unknown>>).slice(0, 30).map((c) => ({
            prompt: String(c.prompt || ""),
            options: Array.isArray(c.options) ? c.options.map(String).slice(0, 8) : [],
            correct: Number(c.correct),
            explanation: typeof c.explanation === "string" ? c.explanation : "",
          }))
        : [],
      dueDate: typeof b.due_date === "string" && b.due_date ? b.due_date : null,
      timeLimitMin:
        b.time_limit_min === null || b.time_limit_min === undefined || b.time_limit_min === ""
          ? null
          : Number(b.time_limit_min),
      memberIds: Array.isArray(b.member_ids) ? b.member_ids.map(String).slice(0, 60) : [],
    });
    if ("error" in result) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json(result, { status: 201 });
  } catch {
    return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  }
}
