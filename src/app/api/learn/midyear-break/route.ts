import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import {
  completeMidyearDay,
  getMidyearForChild,
  type MidyearAnswer,
} from "@/lib/midyear-break";

export const dynamic = "force-dynamic";

/**
 * خطة إجازة نصف السنة للطفل المسجل.
 * GET: حالة النهارده (قادمة/راحة/جمعة/مجموعة قصيرة) — المجموعة بتتخصص أول مرة يشوفها في يوم مجدول.
 * POST { answers: [{kind, id, chosen}] }: تسجيل مجموعة النهارده مرة واحدة بس.
 */
export async function GET(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  return NextResponse.json(getMidyearForChild(access.childId!));
}

export async function POST(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  const body = (await request.json().catch(() => ({}))) as { answers?: unknown };
  const answers = (Array.isArray(body.answers) ? body.answers : []) as MidyearAnswer[];
  const result = completeMidyearDay(access.childId!, answers);
  if (!result.ok) {
    const message =
      result.error === "incomplete"
        ? "لسه فيه أسئلة ما اتجاوبتش"
        : "مفيش مجموعة إجازة النهارده";
    return NextResponse.json({ error: message, code: result.error }, { status: 400 });
  }
  return NextResponse.json({ ...result, plan: getMidyearForChild(access.childId!) });
}
