import { NextResponse } from "next/server";
import { requireParentOwnsChild, requireParentSession } from "@/lib/auth";
import {
  createParentReward,
  getParentInsights,
  getParentReward,
  updateParentReward,
} from "@/lib/eight-ideas";
import { validateRewardInput } from "@/lib/eight-ideas-core";
import { getChildById } from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * لوحة ولي الأمر: خريطة الضعف + تنبيه الغياب + مكافآت الهدايا لكل طفل.
 * POST {action:create, childId, title, kind, target}
 * POST {action:delivered|cancelled, rewardId}
 */
export async function GET() {
  const { parent, error } = await requireParentSession();
  if (error || !parent) return error!;
  return NextResponse.json(getParentInsights(parent.id));
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const action = String(body.action || "");
  if (action === "create") {
    const childId = String(body.childId || "");
    const { parent, error } = await requireParentOwnsChild(childId);
    if (error || !parent) return error!;
    const valid = validateRewardInput(body);
    if (!valid.ok) return NextResponse.json({ error: valid.error }, { status: 400 });
    const reward = createParentReward(parent.id, childId, valid);
    return NextResponse.json({ ok: true, reward, ...getParentInsights(parent.id) });
  }
  if (action === "delivered" || action === "cancelled") {
    const reward = getParentReward(String(body.rewardId || ""));
    if (!reward) return NextResponse.json({ error: "المكافأة مش موجودة" }, { status: 404 });
    const { parent, error } = await requireParentOwnsChild(reward.child_id);
    if (error || !parent) return error!;
    if (!getChildById(reward.child_id)) return NextResponse.json({ error: "الطفل مش موجود" }, { status: 404 });
    const updated = updateParentReward(reward.id, action);
    return NextResponse.json({ ok: true, reward: updated, ...getParentInsights(parent.id) });
  }
  return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
}
