import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { childMayAccessOwner, getDb, getWordOwnerChildId, parentMayAccessOwner, recordWordProgress } from "@/lib/db";
import { awardWordXp } from "@/lib/gamification";
import { allowRequest } from "@/lib/rate-limit";
import { gradeWordAnswer, SELF_REPORT_WORD_MODES } from "@/lib/server-grading";

/**
 * Word-game progress. Server grading (A3 phase 3ب): games submit the answer
 * they produced (`answer` text, or `answerId` for pick-by-id games) and the
 * verdict is recomputed here from the stored word — a bare `correct:true`
 * is rejected (400). The only exceptions are the self-report modes in
 * SELF_REPORT_WORD_MODES (flashcard self-rating, pronunciation speech
 * score): no server-recomputable answer exists for them.
 */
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
    const body = (await request.json()) as { correct?: boolean; mode?: string; answer?: unknown; answerId?: unknown };
    const mode = typeof body.mode === "string" ? body.mode.replace(/[^a-z-]/g, "").slice(0, 30) : "";
    let correct: boolean;
    if (SELF_REPORT_WORD_MODES.has(mode)) {
      correct = Boolean(body.correct);
    } else {
      const word = getDb()
        .prepare("SELECT id, word, meaning_ar FROM vocab_words WHERE id = ?")
        .get(id) as { id: string; word: string; meaning_ar: string } | undefined;
      if (!word) {
        return NextResponse.json({ error: "الكلمة غير موجودة" }, { status: 404 });
      }
      const graded = gradeWordAnswer(word, mode, body);
      if (graded === null) {
        return NextResponse.json({ error: "لازم تبعت الإجابة نفسها، مش النتيجة" }, { status: 400 });
      }
      correct = graded;
    }
    const updated = recordWordProgress(id, correct, mode, wordChildId);
    if (!updated) {
      return NextResponse.json({ error: "الكلمة غير موجودة" }, { status: 404 });
    }
    if (wordChildId) awardWordXp(wordChildId, id, correct, mode);
    return NextResponse.json({ word: updated, correct });
  } catch {
    return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  }
}
