import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { childCanSeeItem } from "@/lib/learning";
import { buildFocusPlan, finishFocusReview, recordFocusAnswer, type FocusItem } from "@/lib/parent-smart-dashboard";
import { gradeReviewAnswer } from "@/lib/server-grading";
import { normalizeSubmissionKey, previousSubmissionResult, storeSubmissionResult } from "@/lib/submission-keys";

export const runtime = "nodejs";

/**
 * Focused review generated from the child's weak points (words, missed
 * questions, times facts). Server grading (A3 phase 3ب): verdicts are
 * computed here from the submitted answer — word/question from the answer
 * text, times from the numeric `given` (recomputed against a×b). Question
 * items never carry correct_answer/explanation to the client.
 */
function stripItem(item: FocusItem): FocusItem {
  if (item.kind === "question") return { ...item, correct_answer: "", explanation_ar: "" };
  if (item.kind === "times") return { ...item, correct_answer: 0 };
  return item;
}

export async function GET(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  const plan = buildFocusPlan(access.childId!);
  return NextResponse.json({ items: plan.items.map(stripItem), counts: plan.counts });
}

export async function POST(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  const childId = access.childId!;
  try {
    const body = (await request.json()) as {
      action?: string;
      kind?: string;
      id?: string;
      correct?: boolean;
      answer?: unknown;
      a?: number;
      b?: number;
      given?: number | null;
      score?: number;
      total?: number;
      duration_sec?: number;
      submission_key?: unknown;
      answers?: Array<{ kind?: string; id?: string; answer?: unknown; given?: unknown }>;
    };
    if (body.action === "finish") {
      const key = normalizeSubmissionKey(body.submission_key);
      const prev = previousSubmissionResult<{ xp: number }>(childId, "focus-finish", key);
      if (prev) return NextResponse.json(prev);
      const duration = Math.max(0, Math.min(7200, Math.round(Number(body.duration_sec) || 0)));
      let score: number;
      let total: number;
      if (Array.isArray(body.answers)) {
        score = 0;
        total = 0;
        const seen = new Set<string>();
        for (const entry of body.answers.slice(0, 50)) {
          const kind = entry?.kind;
          const id = String(entry?.id || "");
          if (!id || (kind !== "word" && kind !== "question" && kind !== "times")) continue;
          const dedupe = `${kind}:${id}`;
          if (seen.has(dedupe)) continue;
          seen.add(dedupe);
          const answerText =
            kind === "times"
              ? String(entry.given ?? "")
              : typeof entry.answer === "string"
                ? entry.answer
                : null;
          if (answerText === null) continue;
          const graded = gradeReviewAnswer(childId, kind, id, answerText);
          if (!graded) continue;
          total += 1;
          if (graded.correct) score += 1;
        }
      } else {
        total = Math.max(0, Math.min(50, Math.round(Number(body.total) || 0)));
        score = Math.max(0, Math.min(total, Math.round(Number(body.score) || 0)));
      }
      const result = finishFocusReview(childId, score, total, duration);
      storeSubmissionResult(childId, "focus-finish", key, result);
      return NextResponse.json(result);
    }
    const kind = body.kind === "word" || body.kind === "question" || body.kind === "times" ? body.kind : null;
    if (!kind) return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
    if ((kind === "word" || kind === "question") && !childCanSeeItem(childId, kind, String(body.id || ""))) {
      return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
    }
    let correct: boolean;
    let correctAnswer = "";
    if (kind === "times") {
      // recordFocusAnswer re-grades times from `given` server-side already.
      const given = body.given === null || body.given === undefined ? null : Number(body.given);
      const a = Number(body.a);
      const b = Number(body.b);
      correct = given !== null && Number.isFinite(a) && Number.isFinite(b) && given === a * b;
      correctAnswer = Number.isFinite(a) && Number.isFinite(b) ? String(a * b) : "";
      const result = recordFocusAnswer(childId, { kind, id: String(body.id || ""), correct, a, b, given });
      if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
      return NextResponse.json({ ok: true, correct, correct_answer: correctAnswer });
    }
    if (typeof body.answer !== "string") {
      return NextResponse.json({ error: "لازم تبعت الإجابة نفسها، مش النتيجة" }, { status: 400 });
    }
    const graded = gradeReviewAnswer(childId, kind, String(body.id || ""), body.answer);
    if (!graded) return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
    correct = graded.correct;
    correctAnswer = graded.correctAnswer;
    const result = recordFocusAnswer(childId, {
      kind,
      id: String(body.id || ""),
      correct,
      a: Number(body.a),
      b: Number(body.b),
      given: null,
    });
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json({ ok: true, correct, correct_answer: correctAnswer, explanation_ar: graded.explanationAr });
  } catch {
    return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  }
}
