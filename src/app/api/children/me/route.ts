import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { getChildById, updateChild } from "@/lib/db";
import { assertValidAppearanceIds, normalizeAppearance } from "@/lib/child-profile-core";

export const dynamic = "force-dynamic";

/**
 * Student's own profile fields (phase 1): gender, birth date, appearance.
 * The child is always taken from the session — a student can only edit
 * themselves; a parent previewing a child edits that selected child.
 * Setting/changing gender re-derives رفيق/رفيقة (manual change stays possible).
 */
export async function PATCH(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  try {
    const body = (await request.json().catch(() => ({}))) as {
      gender?: "boy" | "girl" | null;
      birth_date?: string | null;
      appearance?: Record<string, string>;
    };
    // Phase 3 editor saves (site + in-game) must use catalog ids only.
    if (body.appearance !== undefined) {
      assertValidAppearanceIds(normalizeAppearance(body.appearance));
    }
    const child = updateChild(access.childId!, {
      ...(body.gender !== undefined ? { gender: body.gender } : {}),
      ...(body.birth_date !== undefined ? { birth_date: body.birth_date } : {}),
      ...(body.appearance !== undefined ? { appearance: body.appearance } : {}),
    });
    if (!child) return NextResponse.json({ error: "ملف الطالب غير موجود" }, { status: 404 });
    return NextResponse.json({ child: getChildById(access.childId!) ?? child });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "تعذر حفظ بيانات الطالب" },
      { status: 400 }
    );
  }
}
