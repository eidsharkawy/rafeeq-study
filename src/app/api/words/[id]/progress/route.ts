import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { getWordOwnerChildId, getWordOwnerParentId, recordWordProgress } from "@/lib/db";
import { awardWordXp } from "@/lib/gamification";
import { allowRequest } from "@/lib/rate-limit";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;

  const { id } = await context.params;
  if (access.isParent) {
    const ownerParentId = getWordOwnerParentId(id);
    if (!ownerParentId) {
      return NextResponse.json({ error: "الكلمة غير موجودة" }, { status: 404 });
    }
    if (ownerParentId !== access.parentId) {
      return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
    }
  } else {
    const ownerId = getWordOwnerChildId(id);
    if (!ownerId) {
      return NextResponse.json({ error: "الكلمة غير موجودة" }, { status: 404 });
    }
    if (ownerId !== access.childId) {
      return NextResponse.json({ error: "لا يمكنك تعديل تقدم طالب آخر" }, { status: 403 });
    }
  }

  const wordChildId = getWordOwnerChildId(id);
  if (!allowRequest(`progress:${wordChildId || access.childId}`, 180, 60_000)) {
    return NextResponse.json({ error: "إجابات كتير بسرعة، استنى شوية" }, { status: 429 });
  }

  try {
    const body = (await request.json()) as { correct?: boolean; mode?: string };
    const mode = typeof body.mode === "string" ? body.mode.replace(/[^a-z-]/g, "").slice(0, 30) : "";
    const updated = recordWordProgress(id, Boolean(body.correct), mode);
    if (!updated) {
      return NextResponse.json({ error: "الكلمة غير موجودة" }, { status: 404 });
    }
    if (wordChildId) awardWordXp(wordChildId, id, Boolean(body.correct), mode);
    return NextResponse.json({ word: updated });
  } catch {
    return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  }
}
