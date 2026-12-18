import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { finishDailyReview } from "@/lib/learning";
import { gradeReviewAnswer } from "@/lib/server-grading";
import { normalizeSubmissionKey, previousSubmissionResult, storeSubmissionResult } from "@/lib/submission-keys";

/**
 * Finish the daily review. Server grading (A3 phase 3ب): when the client
 * sends its answers, score/total are recomputed here and any client-sent
 * score is ignored. Idempotency (B6): a submission_key replays return the
 * first stored result instead of awarding session XP twice.
 */
export async function POST(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  const childId = access.childId!;
  try {
    const body = (await request.json()) as {
      score?: number;
      total?: number;
      duration_sec?: number;
      submission_key?: unknown;
      answers?: Array<{ type?: string; id?: string; answer?: unknown; correct?: unknown }>;
    };
    const key = normalizeSubmissionKey(body.submission_key);
    const prev = previousSubmissionResult<{ xp: number }>(childId, "daily-finish", key);
    if (prev) return NextResponse.json(prev);

    const duration = Math.min(3600, Math.max(0, Math.round(Number(body.duration_sec) || 0)));
    let score: number;
    let total: number;
    if (Array.isArray(body.answers)) {
      score = 0;
      total = 0;
      const seen = new Set<string>();
      for (const entry of body.answers.slice(0, 60)) {
        const type = entry?.type;
        const id = String(entry?.id || "");
        if (!id || (type !== "word" && type !== "card" && type !== "question" && type !== "times")) continue;
        const dedupe = `${type}:${id}`;
        if (seen.has(dedupe)) continue;
        seen.add(dedupe);
        if (type === "card") {
          // Self-rated flashcard recall — no answer text to grade.
          total += 1;
          if (entry.correct) score += 1;
          continue;
        }
        if (typeof entry.answer !== "string") continue;
        const graded = gradeReviewAnswer(childId, type, id, entry.answer);
        if (!graded) continue;
        total += 1;
        if (graded.correct) score += 1;
      }
    } else {
      total = Math.min(60, Math.max(0, Math.round(Number(body.total) || 0)));
      score = Math.min(total, Math.max(0, Math.round(Number(body.score) || 0)));
    }
    const result = finishDailyReview(childId, score, total, duration);
    storeSubmissionResult(childId, "daily-finish", key, result);
    return NextResponse.json(result);
  } catch {
    return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  }
}
