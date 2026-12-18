import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { checkMockExamAnswer, getMockExam, saveMockExamAnswers, submitMockExam } from "@/lib/learning";
import { getDb } from "@/lib/db";
import { normalizeSubmissionKey, previousSubmissionResult, storeSubmissionResult } from "@/lib/submission-keys";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  const { id } = await context.params;
  const exam = getMockExam(access.childId!, id);
  if (!exam) return NextResponse.json({ error: "الامتحان مش موجود" }, { status: 404 });
  return NextResponse.json({ exam });
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  const { id } = await context.params;
  try {
    const body = (await request.json()) as { action?: string; questionId?: string; answer?: string; answers?: unknown; submission_key?: unknown };
    if (body.action === "save") {
      const r = saveMockExamAnswers(access.childId!, id, body.answers);
      if ("error" in r) return NextResponse.json({ error: r.error }, { status: 404 });
      return NextResponse.json(r);
    }
    if (body.action === "check") {
      const r = checkMockExamAnswer(access.childId!, id, String(body.questionId || ""), String(body.answer || ""));
      return NextResponse.json(r, { status: r.ok ? 200 : 400 });
    }
    // Idempotent submit (B6): the client sends one submission_key (UUID)
    // per attempt; a replay — lost response, page reopened, offline outbox —
    // returns the first stored result and never awards XP twice. The key
    // defaults to the exam id itself, which is single-submit by design.
    const key = normalizeSubmissionKey(body.submission_key) || `exam:${id}`;
    const prev = previousSubmissionResult(access.childId!, "mock-exam", key);
    if (prev) return NextResponse.json(prev);
    const result = submitMockExam(access.childId!, id, body.answers);
    if ("error" in result) return NextResponse.json({ error: result.error }, { status: 404 });
    storeSubmissionResult(access.childId!, "mock-exam", key, result);
    const providedKey = normalizeSubmissionKey(body.submission_key);
    if (providedKey) {
      try {
        getDb().prepare("UPDATE mock_exams SET submission_key = ? WHERE id = ? AND submission_key = ''").run(providedKey, id);
      } catch {
        // traceability only — never fail a submit over it
      }
    }
    return NextResponse.json(result);
  } catch {
    return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  }
}
