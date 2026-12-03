import { NextResponse } from "next/server";
import { requireParentOwnsMedia } from "@/lib/auth";
import { deleteLessonMedia } from "@/lib/db";
import { deleteMediaFile } from "@/lib/media-storage";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const { error } = await requireParentOwnsMedia(id);
  if (error) return error;

  const result = deleteLessonMedia(id);
  if (!result.ok) {
    return NextResponse.json({ error: "ملف الشرح غير موجود" }, { status: 404 });
  }
  if (result.filePath) {
    deleteMediaFile(result.filePath);
  }

  return NextResponse.json({ ok: true });
}
