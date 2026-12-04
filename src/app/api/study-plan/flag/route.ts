import { NextResponse } from "next/server";
import { requireOwnerSession } from "@/lib/auth";
import { setStudyPlanForEveryone, studyPlanFlagSource } from "@/lib/study-plan";

export const dynamic = "force-dynamic";

export async function GET() {
  const { error } = await requireOwnerSession();
  if (error) return error;
  return NextResponse.json({ flag: studyPlanFlagSource() });
}

/** Owner only: switch the study plan on (or back off) for every parent. If the env var STUDY_PLAN_ALL is set it stays on. */
export async function POST(request: Request) {
  const { error } = await requireOwnerSession();
  if (error) return error;
  const body = (await request.json().catch(() => ({}))) as { everyone?: boolean };
  if (typeof body.everyone !== "boolean") return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  setStudyPlanForEveryone(body.everyone);
  return NextResponse.json({ flag: studyPlanFlagSource() });
}
