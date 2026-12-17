import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { getChildById } from "@/lib/db";
import { getGamificationSummary } from "@/lib/gamification";
import { listGoldenTrees, pickGoldenMission } from "@/lib/golden-slice";

export const dynamic = "force-dynamic";

/**
 * الشريحة الذهبية: student, planted trees, and the next mistake-notebook
 * mission. The mission question is public-only — never the correct answer.
 */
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
  return NextResponse.json({
    student: { name: child.name },
    xpTotal: summary.xpTotal,
    xpToday: summary.xpToday,
    trees: listGoldenTrees(access.childId),
    mission: pickGoldenMission(access.childId),
  });
}
