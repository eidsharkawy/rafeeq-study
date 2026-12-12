import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { checkDuelAnswer, createDuel, duelState, duelSubjects, joinDuel, submitDuel } from "@/lib/next-ten";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  const code = new URL(request.url).searchParams.get("code");
  if (code) {
    const room = duelState(access.childId!, code);
    if (!room) return NextResponse.json({ error: "الكود مش صحيح" }, { status: 404 });
    return NextResponse.json({ room });
  }
  return NextResponse.json({ subjects: duelSubjects(access.childId!) });
}
export async function POST(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  const body = (await request.json().catch(() => ({}))) as {
    action?: string; subjectId?: string; code?: string; answers?: string[]; seconds?: number; index?: number; answer?: string;
  };
  const result = body.action === "create" ? createDuel(access.childId!, String(body.subjectId || ""))
    : body.action === "join" ? joinDuel(access.childId!, String(body.code || ""))
    : body.action === "check" ? checkDuelAnswer(access.childId!, String(body.code || ""), Number(body.index ?? -1), String(body.answer || ""))
    : submitDuel(access.childId!, String(body.code || ""), Array.isArray(body.answers) ? body.answers.map(String) : [], Number(body.seconds || 0));
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json(result);
}
