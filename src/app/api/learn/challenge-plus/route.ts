import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { answerChallenge, challengeSet, checkChallengePlusAnswer } from "@/lib/perf-ideas";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  return NextResponse.json(challengeSet(access.childId!));
}

export async function POST(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  const body = (await request.json().catch(() => ({}))) as {
    action?: string;
    id?: string;
    answer?: string;
    answers?: Array<{ id: string; answer: string }>;
  };
  if (body.action === "check") {
    const r = checkChallengePlusAnswer(access.childId!, String(body.id || ""), String(body.answer || ""));
    return NextResponse.json(r, { status: r.ok ? 200 : 404 });
  }
  return NextResponse.json(answerChallenge(access.childId!, body.answers || []));
}
