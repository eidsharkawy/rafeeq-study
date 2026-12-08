import { NextResponse } from "next/server";
import { requireParentSession } from "@/lib/auth";
import { getCertificatesForParent } from "@/lib/certificates";

export const dynamic = "force-dynamic";

/**
 * شهادات الإنجاز عند ولي الأمر: شهادات كل طفل من أولاده بس، محسوبة من
 * تقدمه الحقيقي (وحدة مكتملة / جدول ضرب متقن / شهادة شاملة / شارة مكتسبة)
 * وبتتصدر مرة واحدة وبتفضل ثابتة لإعادة الطباعة.
 */
export async function GET() {
  const { parent, error } = await requireParentSession();
  if (error || !parent) return error!;
  return NextResponse.json(getCertificatesForParent(parent.id));
}
