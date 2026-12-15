import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { checkChallengeAnswer, saveChallengeAnswers, startChallenge, submitChallenge } from "@/lib/learning";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  const { id } = await context.params;
  try {
    const body = (await request.json()) as { action?: string; questionId?: string; answer?: string; answers?: unknown };
    const result =
      body.action === "submit"
        ? submitChallenge(access.childId!, id, body)
        : body.action === "save"
          ? saveChallengeAnswers(access.childId!, id, body.answers)
          : body.action === "check"
            ? checkChallengeAnswer(access.childId!, id, String(body.questionId || ""), String(body.answer || ""))
            : startChallenge(access.childId!, id);
    if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json(result);
  } catch {
    return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  }
}
