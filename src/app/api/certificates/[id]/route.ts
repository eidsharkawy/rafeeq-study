import { NextResponse } from "next/server";
import { resolveChildAccess } from "@/lib/auth";
import { canAccessCertificate, getIssuedCertificate } from "@/lib/certificates";

export const dynamic = "force-dynamic";

/**
 * شهادة واحدة للطباعة. لازم تسجيل دخول: ولي الأمر يشوف شهادات أولاده بس،
 * والطالب يشوف شهاداته هو بس. أي شهادة مش بتاعتك بترد 404 زي اللي مش
 * موجودة بالظبط، عشان مفيش تسريب لوجود شهادات عيلة تانية.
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
  const certificate = getIssuedCertificate(id);
  const allowed =
    certificate &&
    canAccessCertificate(certificate, {
      parentId: access.isParent ? access.parentId : null,
      studentChildId: access.isStudent ? access.childId : null,
    });
  if (!certificate || !allowed) {
    return NextResponse.json({ error: "الشهادة غير موجودة" }, { status: 404 });
  }
  return NextResponse.json({ certificate });
}
