import { NextResponse } from "next/server";
import { requireLectureAccess } from "@/lib/lecture-access";
import { addBookmark, deleteBookmark, listBookmarks } from "@/lib/lectures";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: Ctx) {
  const { id } = await context.params;
  const r = await requireLectureAccess(id, request);
  if (r.error) return r.error;
  return NextResponse.json({ bookmarks: listBookmarks(id, r.viewerId) });
}

export async function POST(request: Request, context: Ctx) {
  const { id } = await context.params;
  const r = await requireLectureAccess(id, request);
  if (r.error) return r.error;
  const body = (await request.json().catch(() => ({}))) as { position?: number; note?: string };
  const pos = Number(body.position);
  if (!Number.isFinite(pos) || pos < 0 || pos > 24 * 3600) {
    return NextResponse.json({ error: "قيمة غير صالحة" }, { status: 400 });
  }
  if (listBookmarks(id, r.viewerId).length >= 300) {
    return NextResponse.json({ error: "وصلت للحد الأقصى من العلامات لهذه المحاضرة" }, { status: 400 });
  }
  const bm = addBookmark(id, r.viewerId, Math.round(pos * 10) / 10, String(body.note || "").trim().slice(0, 500));
  return NextResponse.json({ bookmark: bm }, { status: 201 });
}

export async function DELETE(request: Request, context: Ctx) {
  const { id } = await context.params;
  const r = await requireLectureAccess(id, request);
  if (r.error) return r.error;
  const bookmarkId = new URL(request.url).searchParams.get("bookmarkId") || "";
  if (!deleteBookmark(id, r.viewerId, bookmarkId)) {
    return NextResponse.json({ error: "العلامة غير موجودة" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
