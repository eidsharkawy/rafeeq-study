import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { answerChallenge, challengeSet } from "@/lib/perf-ideas";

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
    answers?: Array<{ id: string; answer: string }>;
  };
  return NextResponse.json(answerChallenge(access.childId!, body.answers || []));
}
