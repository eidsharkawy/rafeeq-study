import { NextResponse } from "next/server";
import { requireApprovedSchoolTeacherSession } from "@/lib/auth";
import { createCompetition, listTeacherCompetitions } from "@/lib/teacher-classes";
import { quizTemplateFromBody } from "../template";

export const dynamic = "force-dynamic";

/** The teacher's class competitions with full leaderboards (first names). */
export async function GET(request: Request) {
  const { teacher, error } = await requireApprovedSchoolTeacherSession();
  if (error || !teacher) return error!;
  const classId = new URL(request.url).searchParams.get("class_id");
  return NextResponse.json({ competitions: listTeacherCompetitions(teacher.id, new Date(), classId) });
}

export async function POST(request: Request) {
  const { teacher, error } = await requireApprovedSchoolTeacherSession();
  if (error || !teacher) return error!;
  try {
    const b = (await request.json()) as Record<string, unknown>;
    const result = createCompetition(teacher, {
      ...quizTemplateFromBody(b),
      classId: typeof b.class_id === "string" && b.class_id ? b.class_id : null,
      title: String(b.title || ""),
      startsAt: String(b.starts_at || ""),
      endsAt: String(b.ends_at || ""),
    });
    if ("error" in result) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json(result, { status: 201 });
  } catch {
    return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  }
}
