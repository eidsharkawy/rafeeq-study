import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import {
  cardsWithProgressSql,
  childMayAccessOwner,
  getCardMastery,
  getCardOwnerChildId,
  getDb,
  parentMayAccessOwner,
  setCardMastery,
} from "@/lib/db";
import { recordItemReview } from "@/lib/learning";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;

  const { id } = await context.params;
  const ownerId = getCardOwnerChildId(id);
  if (!ownerId) {
    return NextResponse.json({ error: "البطاقة غير موجودة" }, { status: 404 });
  }
  if (access.isParent && !parentMayAccessOwner(ownerId, access.parentId)) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  }
  if (!childMayAccessOwner(ownerId, access.childId)) {
    return NextResponse.json({ error: "لا يمكنك تعديل تقدم طالب آخر" }, { status: 403 });
  }
  const childId = access.childId!;

  try {
    const body = (await request.json()) as { known?: boolean };
    const db = getDb();
    const current = getCardMastery(childId, id);
    const nextLevel = body.known ? Math.min(5, current + 1) : Math.max(0, current - 1);
    setCardMastery(childId, id, nextLevel);
    recordItemReview(childId, "card", id, Boolean(body.known), "cards");
    const card = db.prepare(`SELECT * FROM ${cardsWithProgressSql()} WHERE id = ?`).get(childId, id);
    return NextResponse.json({ card });
  } catch {
    return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  }
}
