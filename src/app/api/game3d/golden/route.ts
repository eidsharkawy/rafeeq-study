import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { getChildById } from "@/lib/db";
import { goldenSubjectsForChild } from "@/lib/game3d";
import { getGamificationSummary } from "@/lib/gamification";
import { listGoldenTrees, pickGoldenMission } from "@/lib/golden-slice";
import { gameFamilyForChild } from "@/lib/game-students";
import { firstNameOf } from "@/lib/child-profile-core";

export const dynamic = "force-dynamic";

/**
 * الشريحة الذهبية: student, subjects (all visible, no cap), planted trees, and
 * the next mistake-notebook mission. Public-only — never includes correct answers.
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
  // Phase 2: first name only + family (gender/age band/appearance/level).
  // No birth date or username ever reaches the game.
  return NextResponse.json({
    student: { name: firstNameOf(child.name) },
    family: gameFamilyForChild(access.childId),
    xpTotal: summary.xpTotal,
    xpToday: summary.xpToday,
    subjects: goldenSubjectsForChild(access.childId),
    trees: listGoldenTrees(access.childId),
    mission: pickGoldenMission(access.childId),
  });
}
