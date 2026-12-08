import { NextResponse } from "next/server";
import { requireParentOwnsChild } from "@/lib/auth";
import { getChildById } from "@/lib/db";
import { isTimesTablesGrade } from "@/lib/grades";
import { getTimesReport, resetTimesProgress, setTimesFocus } from "@/lib/times-tables";

export const runtime = "nodejs";

/** Parent view: which tables a child mastered and which facts they miss most. */
export async function GET(request: Request) {
  const childId = new URL(request.url).searchParams.get("childId") || "";
  const { error } = await requireParentOwnsChild(childId);
  if (error) return error;
  const child = getChildById(childId);
  if (!child || !isTimesTablesGrade(child.grade_level)) {
    return NextResponse.json({ eligible: false });
  }
  return NextResponse.json({ eligible: true, report: getTimesReport(childId) });
}

/**
 * Parent actions for one child. Both are parent-only (the child API cannot
 * reset progress or pick the focus).
 * - { action: "focus", table: 0 } → practice all tables; { table: 2..12 } → one table.
 * - { action: "reset", scope: 0 | 2..12, confirm: true } → wipe that scope's
 *   progress. The server refuses a reset without confirm: true, so a stray
 *   click can never erase progress.
 */
export async function POST(request: Request) {
  let body: { childId?: unknown; action?: unknown; scope?: unknown; table?: unknown; confirm?: unknown } = {};
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  }
  const childId = String(body.childId || "");
  const { parent, error } = await requireParentOwnsChild(childId);
  if (error) return error;
  void parent;
  const child = getChildById(childId);
  if (!child || !isTimesTablesGrade(child.grade_level)) {
    return NextResponse.json({ error: "جدول الضرب متاح لطلاب الابتدائي والإعدادي بس" }, { status: 403 });
  }
  const action = String(body.action || "");
  if (action === "focus") {
    const r = setTimesFocus(childId, Number(body.table));
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
    return NextResponse.json({ ok: true, focus: r.focus, report: getTimesReport(childId) });
  }
  if (action === "reset") {
    if (body.confirm !== true) {
      return NextResponse.json({ error: "أكّد إعادة الضبط الأول" }, { status: 400 });
    }
    const r = resetTimesProgress(childId, Number(body.scope));
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
    return NextResponse.json({ ok: true, summary: r.summary, report: getTimesReport(childId) });
  }
  return NextResponse.json({ error: "إجراء غير معروف" }, { status: 400 });
}
