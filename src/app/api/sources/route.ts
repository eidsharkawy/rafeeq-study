import { NextResponse } from "next/server";
import { addLessonSource } from "@/lib/db";
import { ensureOtherSourcesUnit } from "@/lib/other-sources";
import { requireMayAddSources, toPublicSource } from "@/lib/source-access";
import type { SourceType } from "@/lib/types";
import { autoFixSourceOnSave } from "@/lib/content-verify";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      folder_id?: string;
      source_name?: string;
      source_type?: SourceType;
      summary_text?: string;
      /** Land in the standalone «المصادر الأخرى» unit of this folder's subject. */
      other_sources?: boolean;
    };

    if (!body.folder_id || !body.summary_text?.trim()) {
      return NextResponse.json({ error: "بيانات الملخص غير مكتملة" }, { status: 400 });
    }
    const { access, parent, error } = await requireMayAddSources(body.folder_id, request);
    if (error) return error;

    // Extra sources go to «المصادر الأخرى» as-is: no page-range trimming or
    // overflow splitting into the book's original units.
    const otherUnit = body.other_sources ? ensureOtherSourcesUnit(body.folder_id) : null;
    if (body.other_sources && !otherUnit) {
      return NextResponse.json(
        { error: "المصادر الأخرى بتتضاف داخل مادة، اختار مادة أو درس منها الأول." },
        { status: 400 }
      );
    }
    const targetFolderId = otherUnit ? otherUnit.id : body.folder_id;

    const uploadedBy = access.isParent ? "parent" : access.childId || "parent";
    // Validate "(ص a-b)" against the stored book plan; trim spill-over into other units or review pages.
    const fixed =
      parent && !otherUnit
        ? autoFixSourceOnSave(parent.id, targetFolderId, body.source_name || "محتوى مستورد", body.summary_text)
        : { name: body.source_name || "محتوى مستورد", summary: body.summary_text, issues: [] as string[] };
    const src = addLessonSource(
      targetFolderId,
      fixed.name,
      body.source_type || "text",
      fixed.summary,
      uploadedBy
    );
    if ("overflow" in fixed && fixed.overflow) {
      addLessonSource(fixed.overflow.folderId, fixed.overflow.name, body.source_type || "pdf", fixed.overflow.summary, uploadedBy);
    }
    return NextResponse.json(
      {
        source: toPublicSource(src, access),
        range_issues: fixed.issues,
        target_folder: otherUnit ? { id: otherUnit.id, name: otherUnit.name } : undefined,
      },
      { status: 201 }
    );
  } catch {
    return NextResponse.json({ error: "تعذر حفظ مصدر الدرس" }, { status: 400 });
  }
}
