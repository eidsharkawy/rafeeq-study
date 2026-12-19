import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { submitWorldAnswer } from "@/lib/game-worlds";

export const dynamic = "force-dynamic";

/** Server grading for one science-lab station answer: stars, XP, progress. */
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
  let body: { stationId?: unknown; questionId?: unknown; choice?: unknown };
  try {
    body = (await request.json()) as {
      stationId?: unknown;
      questionId?: unknown;
      choice?: unknown;
    };
  } catch {
    return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  }
  const result = submitWorldAnswer(
    access.childId,
    typeof body.stationId === "string" ? body.stationId : "",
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
