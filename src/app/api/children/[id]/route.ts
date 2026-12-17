import { NextResponse } from "next/server";
import { requireParentOwnsChild } from "@/lib/auth";
import { deleteChild, updateChild } from "@/lib/db";
import { deleteMediaFiles } from "@/lib/media-storage";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const { error } = await requireParentOwnsChild(id);
  if (error) return error;

  try {
    const body = (await request.json()) as {
      name?: string;
      grade_level?: string;
      avatar?: string;
      color?: string;
      username?: string;
      password?: string;
      clearCredentials?: boolean;
      can_upload_lectures?: boolean;
      can_add_sources?: boolean;
      can_generate_ai?: boolean;
      gender?: "boy" | "girl" | null;
      birth_date?: string | null;
      appearance?: Record<string, string>;
    };
    const child = updateChild(id, body);
    if (!child) {
      return NextResponse.json({ error: "ملف الطفل غير موجود" }, { status: 404 });
    }
    return NextResponse.json({ child });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "تعذر تعديل ملف الطفل" },
      { status: 400 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const { parent, error } = await requireParentOwnsChild(id);
  if (error || !parent) return error!;

  const result = deleteChild(id, parent.id);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }
  deleteMediaFiles(result.mediaFiles);
  return NextResponse.json({ ok: true });
}
