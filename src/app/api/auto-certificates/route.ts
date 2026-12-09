import { NextResponse } from "next/server";
import { requireChildAccess, resolveChildAccess } from "@/lib/auth";
import {
  getAutoCertificatesForChild,
  getAutoCertificatesForParent,
  markAutoCertificatesSeen,
} from "@/lib/auto-certificates";

export const dynamic = "force-dynamic";

/**
 * شهادات تلقائية: كل قراءة بتكتشف وتصدر شهادات الإنجاز/الأهداف الجديدة
 * من غير ما ولي الأمر يعمل حاجة يدويًا.
 * GET: ولي الأمر = أولاده بس (+الجديد عند كل طفل)، الطالب = شهاداته بس.
 * POST {action:"mark-seen"}: الطفل شاف الاحتفال بالشهادات الجديدة.
 */
export async function GET(request: Request) {
  const access = await resolveChildAccess(request);
  if (access.isParent && access.parentId) {
    return NextResponse.json(getAutoCertificatesForParent(access.parentId));
  }
  if (access.isStudent && access.childId) {
    return NextResponse.json(getAutoCertificatesForChild(access.childId));
  }
  return NextResponse.json({ error: "يجب تسجيل الدخول أولاً", loginRequired: true }, { status: 401 });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  if (String(body.action || "") !== "mark-seen") {
    return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  }
  const { access, error } = await requireChildAccess(request);
  if (error || !access.childId) return error!;
  const marked = markAutoCertificatesSeen(access.childId);
  return NextResponse.json({ ok: true, marked, ...getAutoCertificatesForChild(access.childId) });
}
