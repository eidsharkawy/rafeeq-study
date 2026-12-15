import { NextResponse } from "next/server";
import { requireTeacherSession } from "@/lib/auth";
import { getTeacherClassQuizDetail } from "@/lib/teacher-classes";

export const dynamic = "force-dynamic";

/** Results of one of the teacher's own class quizzes (first names only). */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { teacher, error } = await requireTeacherSession();
  if (error || !teacher) return error!;
  const { id } = await context.params;
  const classId = new URL(request.url).searchParams.get("class_id");
  const quiz = getTeacherClassQuizDetail(teacher.id, id, classId);
  if (!quiz) return NextResponse.json({ error: "الكويز مش موجود" }, { status: 404 });
  return NextResponse.json({ quiz });
}
