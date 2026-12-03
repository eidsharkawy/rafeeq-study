import { NextResponse } from "next/server";
import { requireLectureAccess } from "@/lib/lecture-access";
import { savePosition } from "@/lib/lectures";

export const runtime = "nodejs";

/** Save the listening position for the current viewer (student or parent). */
export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const r = await requireLectureAccess(id, request);
  if (r.error) return r.error;
  const body = (await request.json().catch(() => ({}))) as { position?: number };
  const pos = Number(body.position);
  if (!Number.isFinite(pos) || pos < 0 || pos > 24 * 3600) {
    return NextResponse.json({ error: "قيمة غير صالحة" }, { status: 400 });
  }
  savePosition(id, r.viewerId, Math.round(pos * 10) / 10);
  return NextResponse.json({ ok: true });
}
