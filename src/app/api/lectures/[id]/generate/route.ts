import { NextResponse } from "next/server";
import { addQuestions, addStudyCards, getChildOwnerParentId, getDb, getParentById } from "@/lib/db";
import { GeminiQuotaError } from "@/lib/gemini";
import { requireLectureAccess } from "@/lib/lecture-access";
import { generateLectureStudyMaterial, lectureFolderContext } from "@/lib/lecture-jobs";
import { getLectureSegments, transcriptToText } from "@/lib/lectures";
import { accessMayGenerateAi, generateThrottleError } from "@/lib/generate-access";
import { reserveAiCall } from "@/lib/quotas";
import { enqueueForVerification } from "@/lib/content-verify";

export const runtime = "nodejs";

/** Turn the lecture transcript into study cards + quiz questions on its folder. Parent always; student when can_generate_ai is on. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const r = await requireLectureAccess(id, request);
  if (r.error) return r.error;
  if (!accessMayGenerateAi(r.access)) {
    return NextResponse.json(
      { error: "مش مسموح ليك تعمل توليد بالذكاء الاصطناعي. اطلب من ولي الأمر يفتح لك الصلاحية." },
      { status: 403 }
    );
  }
  if (r.lecture.status !== "done") {
    return NextResponse.json({ error: "استنى لما التفريغ يخلص الأول" }, { status: 409 });
  }
  const parentId = r.access.isParent ? r.access.parentId : getChildOwnerParentId(r.access.childId!);
  const parent = parentId ? getParentById(parentId) : null;
  if (!parent) return NextResponse.json({ error: "غير مصرح" }, { status: 401 });
  const throttled = generateThrottleError(r.access);
  if (throttled) return throttled;
  const limitErr = reserveAiCall(parent);
  if (limitErr) return NextResponse.json({ error: limitErr }, { status: 429 });

  const transcript = transcriptToText(getLectureSegments(id)).slice(0, 150_000);
  if (!transcript.trim()) return NextResponse.json({ error: "التفريغ فاضي" }, { status: 400 });
  const folder = getDb().prepare("SELECT grade_level FROM folders WHERE id = ?").get(r.lecture.folder_id) as
    | { grade_level?: string }
    | undefined;
  try {
    const material = await generateLectureStudyMaterial({
      transcript,
      title: r.lecture.title,
      context: lectureFolderContext(r.lecture),
      gradeLevel: folder?.grade_level || "",
    });
    const cards = addStudyCards(r.lecture.folder_id, material.cards);
    const questions = addQuestions(r.lecture.folder_id, material.questions);
    enqueueForVerification("study_cards", cards.map((c) => c.id));
    enqueueForVerification("questions", questions.map((q) => q.id));
    return NextResponse.json({ cards: cards.length, questions: questions.length });
  } catch (err) {
    const status = err instanceof GeminiQuotaError ? 429 : 500;
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "تعذر التوليد من المحاضرة" },
      { status }
    );
  }
}
