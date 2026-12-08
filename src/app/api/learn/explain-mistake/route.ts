import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { explainMistake, type ExplainInput, type ExplainKind } from "@/lib/explain-mistake";
import { allowRequest } from "@/lib/rate-limit";

const KINDS: ExplainKind[] = ["question", "word", "times", "parent_quiz_question"];

/**
 * شرح الغلطة: one Arabic sentence after a wrong answer. Authenticated child
 * only, rate-limited, and the server verifies the chosen answer is actually
 * wrong before serving anything — no correct answer leaks pre-submission,
 * and questions inside an unsubmitted exam/quiz/challenge are refused.
 */
export async function POST(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  const childId = access.childId!;

  if (!allowRequest(`explain-mistake:${childId}`, 40, 10 * 60 * 1000)) {
    return NextResponse.json({ error: "طلبات كثيرة، استنى شوية" }, { status: 429 });
  }

  try {
    const body = (await request.json()) as Partial<ExplainInput>;
    const kind = body.kind as ExplainKind;
    if (!KINDS.includes(kind) || typeof body.chosen !== "string") {
      return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
    }
    const result = await explainMistake(childId, {
      kind,
      id: typeof body.id === "string" ? body.id : undefined,
      chosen: body.chosen.slice(0, 500),
      direction: body.direction === "ar_to_en" ? "ar_to_en" : "en_to_ar",
      a: typeof body.a === "number" ? body.a : undefined,
      b: typeof body.b === "number" ? body.b : undefined,
    });
    if (!result.ok) {
      const status =
        result.code === "forbidden"
          ? 403
          : result.code === "not_found"
            ? 404
            : result.code === "active_assessment"
              ? 409
              : 400;
      return NextResponse.json({ error: "مش متاح دلوقتي", code: result.code }, { status });
    }
    return NextResponse.json({ explanation: result.explanation, source: result.source });
  } catch {
    return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  }
}
