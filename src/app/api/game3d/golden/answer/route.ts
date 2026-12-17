import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { submitGoldenAnswer } from "@/lib/golden-slice";

export const dynamic = "force-dynamic";

/** Server grading for the golden slice: points, XP and the planted tree. */
export async function POST(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error || !access.childId) {
    return (
      error ??
      NextResponse.json(
        { error: "يجب تسجيل دخول الطالب أولاً", loginRequired: true },
        { status: 401 }
      )
    );
  }
  let body: { questionId?: unknown; choice?: unknown };
  try {
    body = (await request.json()) as { questionId?: unknown; choice?: unknown };
  } catch {
    return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  }
  const result = submitGoldenAnswer(
    access.childId,
    typeof body.questionId === "string" ? body.questionId : "",
    typeof body.choice === "string" ? body.choice : ""
  );
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  const payload: Record<string, unknown> = { ...result };
  delete payload.ok;
  return NextResponse.json(payload);
}
