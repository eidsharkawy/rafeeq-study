import { NextResponse } from "next/server";
import { requireParentSession } from "@/lib/auth";
import { getDb, parentMayAccessOwner } from "@/lib/db";
import { ensureVerifySchema, restoreQuarantined } from "@/lib/content-verify";

export const runtime = "nodejs";

/** Parent puts a hidden (quarantined) item back for the student. */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { id?: string };
  const id = String(body.id || "");
  ensureVerifySchema();
  const row = getDb().prepare("SELECT child_id FROM content_quarantine WHERE id = ?").get(id) as
    | { child_id: string }
    | undefined;
  if (!row) return NextResponse.json({ error: "العنصر مش موجود" }, { status: 404 });
  const { parent, error } = await requireParentSession();
  if (error || !parent) return error!;
  if (!parentMayAccessOwner(row.child_id, parent.id)) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  }
  const r = restoreQuarantined(id);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
  return NextResponse.json({ ok: true });
}
