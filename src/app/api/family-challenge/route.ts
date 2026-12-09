import { NextResponse } from "next/server";
import { requireChildAccess, requireParentSession, resolveChildAccess } from "@/lib/auth";
import {
  chooseFamilyPrize,
  getFamilyChallengeForChild,
  getFamilyChallengeForParent,
  markFamilyPrizeDelivered,
  setFamilyPrizeOptions,
} from "@/lib/family-challenge";

export const dynamic = "force-dynamic";

/**
 * تحدي العيلة الأسبوعي: ترتيب كل أولاد ولي الأمر بنقاط عادلة حسب الصف.
 * GET: ولي الأمر يشوف أولاده + اقتراحات مكافآته، والطالب يشوف عيلته بس.
 * POST {action:"set-options", weekKey, options} — ولي الأمر بس.
 * POST {action:"choose", weekKey, option} — الطفل البطل بس (جلسته/الطفل المحدد).
 * POST {action:"delivered", weekKey, childId} — ولي الأمر بس.
 */
export async function GET(request: Request) {
  const access = await resolveChildAccess(request);
  if (access.isParent && access.parentId) {
    const data = getFamilyChallengeForParent(access.parentId);
    if (!data) return NextResponse.json({ error: "مفيش أولاد لسه" }, { status: 404 });
    return NextResponse.json(data);
  }
  if (access.isStudent && access.childId) {
    const data = getFamilyChallengeForChild(access.childId);
    if (!data) return NextResponse.json({ error: "التحدي مش متاح" }, { status: 404 });
    return NextResponse.json(data);
  }
  return NextResponse.json({ error: "يجب تسجيل الدخول أولاً", loginRequired: true }, { status: 401 });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const action = String(body.action || "");
  const weekKey = String(body.weekKey || "");

  if (action === "choose") {
    const { access, error } = await requireChildAccess(request);
    if (error || !access.childId) return error!;
    const result = chooseFamilyPrize(access.childId, weekKey, String(body.option || ""));
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json({ ...result, challenge: getFamilyChallengeForChild(access.childId) });
  }

  if (action === "set-options" || action === "delivered") {
    const { parent, error } = await requireParentSession();
    if (error || !parent) return error!;
    const result =
      action === "set-options"
        ? setFamilyPrizeOptions(parent.id, weekKey, body.options)
        : markFamilyPrizeDelivered(parent.id, weekKey, String(body.childId || ""));
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json({ ok: true, challenge: getFamilyChallengeForParent(parent.id) });
  }

  return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
}
