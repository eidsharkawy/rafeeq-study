import { NextResponse } from "next/server";
import { requireTeacherSession } from "@/lib/auth";
import { getTeacherWeeklyReport } from "@/lib/teacher-classes";

export const dynamic = "force-dynamic";

/** Weekly class summary (class data only). */
export async function GET() {
  const { teacher, error } = await requireTeacherSession();
  if (error || !teacher) return error!;
  return NextResponse.json({ weekly_report: getTeacherWeeklyReport(teacher.id) });
}
