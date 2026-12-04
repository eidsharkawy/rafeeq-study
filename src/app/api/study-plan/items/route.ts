import { NextResponse } from "next/server";
import { dayKey } from "@/lib/dates";
import { applyItemAction, type PlanItemAction } from "@/lib/study-plan";
import { requirePlanParentOfChild } from "@/lib/study-plan-access";

export const dynamic = "force-dynamic";

/** Parent edits: skip / restore / up / down / move (to another study day) / swap (for another lesson) / add. */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const childId = String(body.childId || "");
  const { parent, error } = await requirePlanParentOfChild(childId);
  if (error || !parent) return error!;
  const action = String(body.action || "");
  let act: PlanItemAction;
  switch (action) {
    case "skip":
    case "restore":
    case "up":
    case "down":
      act = { action, itemId: String(body.itemId || "") };
      break;
    case "move":
      act = { action, itemId: String(body.itemId || ""), day: String(body.day || "") };
      break;
    case "swap":
      act = { action, itemId: String(body.itemId || ""), folderId: String(body.folderId || "") };
      break;
    case "add":
      act = { action, day: String(body.day || ""), folderId: String(body.folderId || "") };
      break;
    default:
      return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  }
  const result = applyItemAction(childId, act, dayKey());
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json({ ok: true });
}
