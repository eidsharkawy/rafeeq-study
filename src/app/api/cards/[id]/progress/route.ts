import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { getCardOwnerChildId, getCardOwnerParentId, getDb } from "@/lib/db";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;

  const { id } = await context.params;
  if (access.isParent) {
    const ownerParentId = getCardOwnerParentId(id);
    if (!ownerParentId) {
      return NextResponse.json({ error: "البطاقة غير موجودة" }, { status: 404 });
    }
    if (ownerParentId !== access.parentId) {
      return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
    }
  } else {
    const ownerId = getCardOwnerChildId(id);
    if (!ownerId) {
      return NextResponse.json({ error: "البطاقة غير موجودة" }, { status: 404 });
    }
    if (ownerId !== access.childId) {
      return NextResponse.json({ error: "لا يمكنك تعديل تقدم طالب آخر" }, { status: 403 });
    }
  }

  try {
    const body = (await request.json()) as { known?: boolean };
    const db = getDb();
    const row = db
      .prepare("SELECT mastery_level FROM study_cards WHERE id = ?")
      .get(id) as { mastery_level: number } | undefined;
    if (!row) {
      return NextResponse.json({ error: "البطاقة غير موجودة" }, { status: 404 });
    }
    const nextLevel = body.known
      ? Math.min(5, Number(row.mastery_level) + 1)
      : Math.max(0, Number(row.mastery_level) - 1);
    db.prepare("UPDATE study_cards SET mastery_level = ? WHERE id = ?").run(nextLevel, id);
    const card = db.prepare("SELECT * FROM study_cards WHERE id = ?").get(id);
    return NextResponse.json({ card });
  } catch {
    return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  }
}
