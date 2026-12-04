import { NextResponse } from "next/server";
import { requireOwnerSession } from "@/lib/auth";
import { parentQuizzesFlagSource, setParentQuizzesForEveryone } from "@/lib/parent-quizzes";

export const dynamic = "force-dynamic";

/** Owner only: is the feature on for every parent, and how. */
export async function GET() {
  const { error } = await requireOwnerSession();
  if (error) return error;
  return NextResponse.json({ flag: parentQuizzesFlagSource() });
}

/** Owner only: switch the feature on (or back off) for every parent. If the env var PARENT_QUIZZES_ALL is set it stays on. */
export async function POST(request: Request) {
  const { error } = await requireOwnerSession();
  if (error) return error;
  const body = (await request.json().catch(() => ({}))) as { everyone?: boolean };
  if (typeof body.everyone !== "boolean") return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  setParentQuizzesForEveryone(body.everyone);
  return NextResponse.json({ flag: parentQuizzesFlagSource() });
}
