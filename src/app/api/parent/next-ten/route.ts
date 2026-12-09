import { NextResponse } from "next/server";
import { requireParentSession } from "@/lib/auth";
import { getDb } from "@/lib/db";
import {
  addScheduleBlock, assistantParentView, deleteScheduleBlock, honorBoard, updateScheduleBlock,
  listSchedule, parentOwnsChild, pushDeviceCount, setAssistantEnabled,
} from "@/lib/next-ten";
import { getDisplayPrefs, setDisplayPrefs } from "@/lib/eight-ideas";
export const dynamic = "force-dynamic";
export async function GET() {
  const { parent, error } = await requireParentSession();
  if (error || !parent) return error!;
  const kids = getDb().prepare(
    "SELECT id, name, avatar, grade_level FROM children WHERE parent_id = ? ORDER BY sort_order, created_at"
  ).all(parent.id) as Array<{ id: string; name: string; avatar: string; grade_level: string }>;
  return NextResponse.json({
    assistant: assistantParentView(parent.id),
    honor: honorBoard(parent.id),
    pushDevices: pushDeviceCount(parent.id, ""),
    children: kids.map((k) => ({ ...k, schedule: listSchedule(k.id), character: getDisplayPrefs(k.id).character })),
  });
}
export async function POST(request: Request) {
  const { parent, error } = await requireParentSession();
  if (error || !parent) return error!;
  const body = (await request.json().catch(() => ({}))) as {
    action?: string; childId?: string; enabled?: boolean; id?: string;
    weekday?: number; title?: string; kind?: "school" | "tutor" | "other"; start?: string; end?: string;
    character?: string;
  };
  const childId = String(body.childId || "");
  if (!parentOwnsChild(parent.id, childId)) return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  if (body.action === "character-set") {
    if (body.character !== "boy" && body.character !== "girl")
      return NextResponse.json({ error: "شخصية غير معروفة" }, { status: 400 });
    const prefs = setDisplayPrefs(childId, { character: body.character });
    return NextResponse.json({ ok: true, character: prefs.character });
  }
  if (body.action === "assistant-toggle") {
    setAssistantEnabled(childId, !!body.enabled);
    return NextResponse.json({ ok: true, enabled: !!body.enabled });
  }
  if (body.action === "schedule-add") {
    const r = addScheduleBlock(childId, body);
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
    return NextResponse.json({ ok: true, schedule: listSchedule(childId) });
  }
  if (body.action === "schedule-update") {
    const r = updateScheduleBlock(childId, String(body.id || ""), body);
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
    return NextResponse.json({ ok: true, schedule: listSchedule(childId) });
  }
  if (body.action === "schedule-delete") {
    deleteScheduleBlock(childId, String(body.id || ""));
    return NextResponse.json({ ok: true, schedule: listSchedule(childId) });
  }
  return NextResponse.json({ error: "إجراء غير معروف" }, { status: 400 });
}
