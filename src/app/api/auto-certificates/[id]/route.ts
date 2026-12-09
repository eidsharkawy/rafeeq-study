import { NextResponse } from "next/server";
import { resolveChildAccess } from "@/lib/auth";
import { canAccessAutoCertificate, getAutoCertificate } from "@/lib/auto-certificates";

export const dynamic = "force-dynamic";

/**
 * شهادة هدف واحدة للطباعة/المشاركة. ولي الأمر يشوف شهادات أولاده بس،
 * والطالب شهاداته هو بس؛ غير كده 404 زي اللي مش موجودة بالظبط.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const access = await resolveChildAccess(request);
  if (!access.isParent && !access.isStudent) {
    return NextResponse.json(
      { error: "يجب تسجيل الدخول أولاً", loginRequired: true },
      { status: 401 }
    );
  }
  const { id } = await params;
  const certificate = getAutoCertificate(id);
  const allowed =
    certificate &&
    canAccessAutoCertificate(certificate, {
      parentId: access.isParent ? access.parentId : null,
      studentChildId: access.isStudent ? access.childId : null,
    });
  if (!certificate || !allowed) {
    return NextResponse.json({ error: "الشهادة غير موجودة" }, { status: 404 });
  }
  return NextResponse.json({ certificate });
}
