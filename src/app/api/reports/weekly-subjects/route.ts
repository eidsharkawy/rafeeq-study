import { NextResponse } from "next/server";
import { requireParentOwnsChild } from "@/lib/auth";
import { getChildWeeklyReport, resolveWeek } from "@/lib/weekly-parent-report";

export const runtime = "nodejs";

/** Parent-only weekly report (Saturday to Friday) per subject for one of the parent's own children. */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const childId = params.get("childId") || "";
  if (!childId) return NextResponse.json({ error: "اختر الطفل أولاً" }, { status: 400 });
  const { error } = await requireParentOwnsChild(childId);
  if (error) return error;
  const report = getChildWeeklyReport(childId, resolveWeek(params.get("week")));
  if (!report) return NextResponse.json({ error: "ملف الطفل غير موجود" }, { status: 404 });
  return NextResponse.json({ report });
}
