import { NextResponse } from "next/server";
import { requireParentOwnsFolder } from "@/lib/auth";
import { addLessonSource } from "@/lib/db";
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
    const { error } = await requireParentOwnsFolder(body.folder_id);
    if (error) return error;

    const src = addLessonSource(
      body.folder_id,
      body.source_name || "محتوى مستورد",
      body.source_type || "text",
      body.summary_text
    );
    return NextResponse.json({ source: src }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "تعذر حفظ مصدر الدرس" }, { status: 400 });
  }
}
