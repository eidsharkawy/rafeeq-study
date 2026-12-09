import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { answerStoryQuestion, peekWordStory, startWordStory } from "@/lib/word-stories";

export const dynamic = "force-dynamic";

/** قصص الكلمات الصعبة: GET peek للكارت (من غير توليد)، POST start/answer. */
export async function GET(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  return NextResponse.json(peekWordStory(access.childId!));
}

export async function POST(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  const childId = access.childId!;
  const body = (await request.json().catch(() => ({}))) as {
    action?: string;
    questionId?: string;
    answer?: string;
  };
  if (body.action === "start") {
    return NextResponse.json(await startWordStory(childId));
  }
  if (body.action === "answer") {
    const result = answerStoryQuestion(childId, String(body.questionId || ""), String(body.answer || ""));
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json(result);
  }
  return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
}
