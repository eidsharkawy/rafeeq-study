import { NextResponse } from "next/server";
import { requireParentOwnsChild } from "@/lib/auth";
import { getChildById } from "@/lib/db";
import { getWeeklyReport } from "@/lib/reports";

/** Parent-only weekly report for one of the parent's own children. */
export async function GET(request: Request) {
  const childId = new URL(request.url).searchParams.get("childId") || "";
  if (!childId) {
    return NextResponse.json({ error: "اختر الطفل أولاً" }, { status: 400 });
  }
  const { error } = await requireParentOwnsChild(childId);
  if (error) return error;

  const child = getChildById(childId);
  return NextResponse.json({
    child: child ? { id: child.id, name: child.name, avatar: child.avatar, grade_level: child.grade_level } : null,
    report: getWeeklyReport(childId),
  });
}
