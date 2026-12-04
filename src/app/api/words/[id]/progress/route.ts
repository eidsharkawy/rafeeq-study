import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { childMayAccessOwner, getWordOwnerChildId, parentMayAccessOwner, recordWordProgress } from "@/lib/db";
import { awardWordXp } from "@/lib/gamification";
import { allowRequest } from "@/lib/rate-limit";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;

  const { id } = await context.params;
  const ownerId = getWordOwnerChildId(id);
  if (!ownerId) {
    return NextResponse.json({ error: "الكلمة غير موجودة" }, { status: 404 });
  }
  if (access.isParent ? !parentMayAccessOwner(ownerId, access.parentId) : false) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  }
  if (!childMayAccessOwner(ownerId, access.childId)) {
    return NextResponse.json({ error: "لا يمكنك تعديل تقدم طالب آخر" }, { status: 403 });
  }

  // Progress always belongs to the child who practiced, never to the shared word.
  const wordChildId = access.childId!;
  if (!allowRequest(`progress:${wordChildId || access.childId}`, 180, 60_000)) {
    return NextResponse.json({ error: "إجابات كتير بسرعة، استنى شوية" }, { status: 429 });
  }

  try {
    const body = (await request.json()) as { correct?: boolean; mode?: string };
    const mode = typeof body.mode === "string" ? body.mode.replace(/[^a-z-]/g, "").slice(0, 30) : "";
    const updated = recordWordProgress(id, Boolean(body.correct), mode, wordChildId);
    if (!updated) {
      return NextResponse.json({ error: "الكلمة غير موجودة" }, { status: 404 });
    }
    if (wordChildId) awardWordXp(wordChildId, id, Boolean(body.correct), mode);
    return NextResponse.json({ word: updated });
  } catch {
    return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  }
}
