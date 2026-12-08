import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { childCanSeeItem } from "@/lib/learning";
import { buildFocusPlan, finishFocusReview, recordFocusAnswer } from "@/lib/parent-smart-dashboard";

export const runtime = "nodejs";

/** Focused review generated from the child's weak points (words, missed questions, times facts). */
export async function GET(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  const plan = buildFocusPlan(access.childId!);
  return NextResponse.json({ items: plan.items, counts: plan.counts });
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
      a?: number;
      b?: number;
      given?: number | null;
      score?: number;
      total?: number;
      duration_sec?: number;
    };
    if (body.action === "finish") {
      const total = Math.max(0, Math.min(50, Math.round(Number(body.total) || 0)));
      const score = Math.max(0, Math.min(total, Math.round(Number(body.score) || 0)));
      const duration = Math.max(0, Math.min(7200, Math.round(Number(body.duration_sec) || 0)));
      return NextResponse.json(finishFocusReview(childId, score, total, duration));
    }
    const kind = body.kind === "word" || body.kind === "question" || body.kind === "times" ? body.kind : null;
    if (!kind) return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
    if ((kind === "word" || kind === "question") && !childCanSeeItem(childId, kind, String(body.id || ""))) {
      return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
    }
    const result = recordFocusAnswer(childId, {
      kind,
      id: String(body.id || ""),
      correct: Boolean(body.correct),
      a: Number(body.a),
      b: Number(body.b),
      given: body.given === null || body.given === undefined ? null : Number(body.given),
    });
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  }
}
