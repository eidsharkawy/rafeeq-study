import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { addScheduleBlock, deleteScheduleBlock, todaySchedule, updateScheduleBlock } from "@/lib/next-ten";
export const dynamic = "force-dynamic";

/**
 * The student's own school/tutor schedule. The child id ALWAYS comes
 * from the session (student = themselves; parent = their selected
 * child) — any childId in the body is ignored, so a student can only
 * ever edit their own schedule. Same table the parent dashboard uses,
 * so edits from either side show up for the other.
 */
export async function GET(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  return NextResponse.json(todaySchedule(access.childId!));
}

export async function POST(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  const childId = access.childId!;
  const body = (await request.json().catch(() => ({}))) as {
    action?: string; id?: string; weekday?: number; title?: string;
    kind?: "school" | "tutor" | "other"; start?: string; end?: string;
  };
  if (body.action === "add") {
    const r = addScheduleBlock(childId, body);
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
  } else if (body.action === "update") {
    const r = updateScheduleBlock(childId, String(body.id || ""), body);
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
  } else if (body.action === "delete") {
    deleteScheduleBlock(childId, String(body.id || ""));
  } else {
    return NextResponse.json({ error: "إجراء غير معروف" }, { status: 400 });
  }
  return NextResponse.json({ ok: true, ...todaySchedule(childId) });
}
