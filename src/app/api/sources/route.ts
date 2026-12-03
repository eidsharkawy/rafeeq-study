import { NextResponse } from "next/server";
import { addLessonSource } from "@/lib/db";
import { requireMayAddSources, toPublicSource } from "@/lib/source-access";
import type { SourceType } from "@/lib/types";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      folder_id?: string;
      source_name?: string;
      source_type?: SourceType;
      summary_text?: string;
    };

    if (!body.folder_id || !body.summary_text?.trim()) {
      return NextResponse.json({ error: "بيانات الملخص غير مكتملة" }, { status: 400 });
    }
    const { access, error } = await requireMayAddSources(body.folder_id, request);
    if (error) return error;

    const uploadedBy = access.isParent ? "parent" : access.childId || "parent";
    const src = addLessonSource(
      body.folder_id,
      body.source_name || "محتوى مستورد",
      body.source_type || "text",
      body.summary_text,
      uploadedBy
    );
    return NextResponse.json({ source: toPublicSource(src, access) }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "تعذر حفظ مصدر الدرس" }, { status: 400 });
  }
}
