import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { getChildById } from "@/lib/db";
import { getScienceWorldState } from "@/lib/game-worlds";

export const dynamic = "force-dynamic";

/**
 * «مختبر حي» (science-lab): full world state — student, family, science
 * subjects, the 3 experiment stations with their bound public questions,
 * the mistake-cave mission, saved progress and tamed pets.
 * Public-only — never includes correct answers.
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
  return NextResponse.json(getScienceWorldState(access.childId));
}
