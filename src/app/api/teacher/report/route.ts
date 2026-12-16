import { NextResponse } from "next/server";
import { requireApprovedSchoolTeacherSession } from "@/lib/auth";
import { getTeacherWeeklyReport } from "@/lib/teacher-classes";

export const dynamic = "force-dynamic";

/** Weekly class summary (class data only). */
export async function GET(request: Request) {
  const { teacher, error } = await requireApprovedSchoolTeacherSession();
  if (error || !teacher) return error!;
  const classId = new URL(request.url).searchParams.get("class_id");
  return NextResponse.json({ weekly_report: getTeacherWeeklyReport(teacher.id, new Date(), classId) });
}
