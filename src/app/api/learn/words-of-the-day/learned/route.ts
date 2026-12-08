import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { markWordOfDayLearned } from "@/lib/words-of-the-day";

export const dynamic = "force-dynamic";

/** Mark one of the signed-in child's words of today as learned. */
export async function POST(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  let wordId = "";
  try {
    const body = (await request.json()) as { wordId?: unknown };
    wordId = String(body.wordId || "");
  } catch {
    wordId = "";
  }
  if (!wordId) {
    return NextResponse.json({ error: "الكلمة مش محددة" }, { status: 400 });
  }
  const result = markWordOfDayLearned(access.childId!, wordId);
  if (!result.ok) {
    if (result.error === "friday") {
      return NextResponse.json(
        { error: "النهارده الجمعة إجازة، مفيش كلمات جديدة" },
        { status: 409 }
      );
    }
    return NextResponse.json(
      { error: "الكلمة دي مش من كلمات النهارده" },
      { status: 404 }
    );
  }
  return NextResponse.json(result.payload);
}
