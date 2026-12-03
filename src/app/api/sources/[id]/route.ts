import { NextResponse } from "next/server";
import { deleteLessonSource, updateLessonSource } from "@/lib/db";
import { canManageSource, requireSourceAccess, toPublicSource } from "@/lib/source-access";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const { access, source, error } = await requireSourceAccess(id, request);
  if (error) return error;
  if (!source) return NextResponse.json({ error: "المصدر غير موجود" }, { status: 404 });
  if (!canManageSource(source, access)) {
    return NextResponse.json({ error: "تقدر تعدل المصادر اللي رفعتها بنفسك فقط" }, { status: 403 });
  }

  try {
    const body = (await request.json()) as { source_name?: string; summary_text?: string };
    const updated = updateLessonSource(id, body);
    if (!updated) return NextResponse.json({ error: "المصدر غير موجود" }, { status: 404 });
    return NextResponse.json({ source: toPublicSource(updated, access) });
  } catch {
    return NextResponse.json({ error: "تعذر تعديل المصدر" }, { status: 400 });
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const { access, source, error } = await requireSourceAccess(id, request);
  if (error) return error;
  if (!source) return NextResponse.json({ error: "المصدر غير موجود" }, { status: 404 });
  if (!canManageSource(source, access)) {
    return NextResponse.json({ error: "تقدر تمسح المصادر اللي رفعتها بنفسك فقط" }, { status: 403 });
  }
  if (!deleteLessonSource(id)) {
    return NextResponse.json({ error: "المصدر غير موجود" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
