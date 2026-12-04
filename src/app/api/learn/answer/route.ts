import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { childCanSeeItem, recordItemReview } from "@/lib/learning";

/** Quiz answers feed the spaced-repetition queue: a wrong answer shows up in "مراجعة اليوم". */
export async function POST(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  const childId = access.childId!;
  try {
    const body = (await request.json()) as { id?: string; correct?: boolean };
    const id = String(body.id || "");
    if (!id || !childCanSeeItem(childId, "question", id)) return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
    recordItemReview(childId, "question", id, Boolean(body.correct), "quiz");
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  }
}
