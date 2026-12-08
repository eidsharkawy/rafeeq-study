import { NextResponse } from "next/server";
import { requireParentOwnsChild, requireParentSession } from "@/lib/auth";
import {
  getMidyearForParent,
  updateMidyearSettings,
  type MidyearSettingsPatch,
} from "@/lib/midyear-break";

export const dynamic = "force-dynamic";

/**
 * خطة إجازة نصف السنة عند ولي الأمر.
 * GET: إعدادات وحالة كل طفل (الإعدادات الافتراضية بتتكتب هنا أول مرة).
 * POST { childId, enabled?, days?, endDate? }: تشغيل/إيقاف، اختيار ٣ أيام (الجمعة مرفوضة)، تاريخ نهاية اختياري.
 */
export async function GET() {
  const { parent, error } = await requireParentSession();
  if (error || !parent) return error!;
  return NextResponse.json(getMidyearForParent(parent.id));
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const childId = String(body.childId || "");
  const { parent, error } = await requireParentOwnsChild(childId);
  if (error || !parent) return error!;

  const patch: MidyearSettingsPatch = {};
  if (body.enabled !== undefined) patch.enabled = Boolean(body.enabled);
  if (body.days !== undefined) patch.days = body.days;
  if (body.endDate !== undefined) {
    patch.endDate = body.endDate === null ? null : String(body.endDate);
  }
  const result = updateMidyearSettings(childId, patch);
  if (!result.ok) {
    const message =
      result.error === "friday"
        ? "الجمعة إجازة دايمًا ومش من أيام الخطة"
        : result.error === "count"
          ? "اختار ٣ أيام بالظبط"
          : result.error === "invalid-end-date"
            ? "تاريخ النهاية لازم يكون بعد بداية الخطة (٨ يناير ٢٠٢٧)"
            : "أيام غير صالحة";
    return NextResponse.json({ error: message, code: result.error }, { status: 400 });
  }
  return NextResponse.json({ ok: true, settings: result.settings, ...getMidyearForParent(parent.id) });
}
