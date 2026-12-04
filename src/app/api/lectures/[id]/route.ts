import { NextResponse } from "next/server";
import { accessMayGenerateAi } from "@/lib/generate-access";
import { canDeleteLecture, requireLectureAccess, toPublicLecture } from "@/lib/lecture-access";
import { cancelLecture } from "@/lib/lecture-jobs";
import {
  deleteLecture,
  getLecture,
  getLectureSegments,
  getPosition,
  listBookmarks,
  updateLecture,
} from "@/lib/lectures";
import { deleteMediaFile } from "@/lib/media-storage";
import { getDb } from "@/lib/db";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: Ctx) {
  const { id } = await context.params;
  const r = await requireLectureAccess(id, request);
  if (r.error) return r.error;
  const folder = getDb()
    .prepare("SELECT f.name AS name, pf.name AS parent_name FROM folders f LEFT JOIN folders pf ON f.parent_id = pf.id WHERE f.id = ?")
    .get(r.lecture.folder_id) as { name: string; parent_name: string | null } | undefined;
  const { searchParams } = new URL(request.url);
  const light = searchParams.get("light") === "1";
  const extras = { position_sec: getPosition(id, r.viewerId), can_delete: canDeleteLecture(r.lecture, r.access) };
  return NextResponse.json({
    lecture: toPublicLecture(
      { ...r.lecture, folder_name: folder?.name, parent_folder_name: folder?.parent_name ?? null },
      extras
    ),
    segments: light ? undefined : getLectureSegments(id),
    bookmarks: light ? undefined : listBookmarks(id, r.viewerId),
    canManage: r.access.isParent,
    canGenerate: accessMayGenerateAi(r.access),
    canDelete: extras.can_delete,
  });
}

export async function PATCH(request: Request, context: Ctx) {
  const { id } = await context.params;
  const r = await requireLectureAccess(id, request);
  if (r.error) return r.error;
  const body = (await request.json().catch(() => ({}))) as { favorite?: boolean; title?: string };
  if (typeof body.favorite === "boolean") updateLecture(id, { favorite: body.favorite ? 1 : 0 });
  if (typeof body.title === "string" && body.title.trim()) {
    if (!r.access.isParent) return NextResponse.json({ error: "تغيير الاسم لولي الأمر فقط" }, { status: 403 });
    const t = body.title.trim().slice(0, 200);
    updateLecture(id, { title: t });
    getDb().prepare("UPDATE lesson_media SET title = ? WHERE id = ?").run(t, r.lecture.media_id);
  }
  return NextResponse.json({ lecture: toPublicLecture(getLecture(id)!) });
}

export async function DELETE(request: Request, context: Ctx) {
  const { id } = await context.params;
  const r = await requireLectureAccess(id, request);
  if (r.error) return r.error;
  if (!canDeleteLecture(r.lecture, r.access)) {
    return NextResponse.json(
      { error: "تقدر تحذف المحاضرات اللي رفعتها أنت بس. حذف باقي المحاضرات لولي الأمر." },
      { status: 403 }
    );
  }
  cancelLecture(id);
  for (const f of deleteLecture(id)) deleteMediaFile(f);
  return NextResponse.json({ ok: true });
}
