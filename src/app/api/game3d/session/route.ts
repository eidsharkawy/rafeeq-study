import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { getChildById } from "@/lib/db";
import { gameSubjectsForChild } from "@/lib/game3d";
import { getGamificationSummary } from "@/lib/gamification";

export async function GET(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error || !access.childId) {
    return (
      error ??
      NextResponse.json(
        { error: "يجب تسجيل دخول الطالب أولاً", loginRequired: true },
        { status: 401 }
      )
    );
  }

  const child = getChildById(access.childId);
  if (!child) {
    return NextResponse.json({ error: "ملف الطالب غير موجود" }, { status: 404 });
  }

  const summary = getGamificationSummary(access.childId);
  const subjects = gameSubjectsForChild(access.childId);

  return NextResponse.json({
    student: { name: child.name },
    xpTotal: summary.xpTotal,
    xpToday: summary.xpToday,
    subjects,
  });
}
