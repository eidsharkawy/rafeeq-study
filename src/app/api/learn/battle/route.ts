import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { getSetting } from "@/lib/db";
import { awardBattleXp } from "@/lib/gamification";
import { battleRewardXp } from "@/lib/battle-core";

export const dynamic = "force-dynamic";

/**
 * مكافأة هزيمة الشرير: XP إضافية مرة واحدة لكل مجموعة أسئلة في اليوم.
 * setKey ثابت لنفس المجموعة (مسار الصفحة + بصمة الأسئلة)، فإعادة
 * التحميل لا تكرر المكافأة.
 */
export async function POST(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  if (getSetting("battle_enabled") === "0") {
    return NextResponse.json({ xp: 0, already: true, disabled: true });
  }
  const body = (await request.json().catch(() => ({}))) as { setKey?: string; tier?: number };
  const setKey = String(body.setKey || "").replace(/[^a-zA-Z0-9:_/-]/g, "").slice(0, 80);
  if (!setKey) return NextResponse.json({ error: "مجموعة غير معروفة" }, { status: 400 });
  const tier = Math.min(4, Math.max(1, Math.round(Number(body.tier) || 1)));
  const result = awardBattleXp(access.childId!, setKey, battleRewardXp(tier));
  return NextResponse.json(result);
}
