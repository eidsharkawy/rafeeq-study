import { NextResponse } from "next/server";
import { requireParentSession, resolveChildAccess } from "@/lib/auth";
import {
  createFolder,
  getChildOwnerParentId,
  getFolderOwnerChildId,
  getFoldersWithStats,
  libraryIdForChild,
  parentMayAccessOwner,
  resolveChildId,
} from "@/lib/db";
import type { FolderKind, SubjectType } from "@/lib/types";
import { ensureFolderCoverBackfill } from "@/lib/book-covers";
import { duplicateSubjectBookNames } from "@/lib/book-selection";
import { normalizeTerm } from "@/lib/term-core";

export async function GET(request: Request) {
  const access = await resolveChildAccess(request);
  if (!access.isParent && !access.childId) {
    return NextResponse.json(
      { error: "يجب تسجيل دخول الطالب أولاً", loginRequired: true },
      { status: 401 }
    );
  }
  if (!access.childId) {
    return NextResponse.json({ folders: [], childId: null });
  }

  const childId = access.childId;
  ensureFolderCoverBackfill();
  const folders = getFoldersWithStats(childId);
  return NextResponse.json({ folders, childId });
}

export async function POST(request: Request) {
  const { parent, error } = await requireParentSession();
  if (error || !parent) return error!;

  try {
    const body = (await request.json()) as {
      parent_id?: string | null;
      child_id?: string;
      name?: string;
      kind?: FolderKind;
      subject_type?: SubjectType;
      grade_level?: string;
      color?: string;
      icon?: string;
      description?: string;
      term?: string;
    };

    if (!body.name?.trim()) {
      return NextResponse.json({ error: "اسم المجلد مطلوب" }, { status: 400 });
    }

    if (body.parent_id) {
      if (!parentMayAccessOwner(getFolderOwnerChildId(body.parent_id), parent.id)) {
        return NextResponse.json({ error: "غير مصرح بالكتابة في مجلد حساب آخر" }, { status: 403 });
      }
    }

    const access = await resolveChildAccess(request);
    const targetChildId = body.child_id?.trim() || access.childId || resolveChildId(null, parent.id);
    if (!targetChildId || getChildOwnerParentId(targetChildId) !== parent.id) {
      return NextResponse.json({ error: "ملف الطفل غير موجود أو لا يتبع حسابك" }, { status: 403 });
    }

    const kind: FolderKind =
      body.kind && ["grade", "subject", "unit"].includes(body.kind) ? body.kind : "unit";
    const subjectType: SubjectType =
      body.subject_type &&
      ["english", "arabic", "science", "social", "math", "other"].includes(body.subject_type)
        ? body.subject_type
        : "english";

    // A second book for the same subject must be its own book with a
    // distinct name («العلوم — الأضواء»), never a same-named twin that
    // students cannot tell apart in «اختيار كتبي». Nothing is merged.
    if (kind === "subject") {
      const ownerId =
        (body.parent_id ? getFolderOwnerChildId(body.parent_id) : null) ||
        libraryIdForChild(targetChildId) ||
        targetChildId;
      const dupes = duplicateSubjectBookNames({
        parentId: body.parent_id || null,
        ownerId,
        name: body.name,
      });
      if (dupes.length > 0) {
        return NextResponse.json(
          {
            error: `فيه كتاب موجود بنفس الاسم «${dupes[0]}». الكتاب الجديد هيتحفظ لوحده، بس اديله اسم مميز زي «${body.name.trim()} — اسم السلسلة» عشان الطالب يميزه في اختيار كتبي.`,
            duplicateBookName: dupes[0],
          },
          { status: 409 }
        );
      }
    }

    const folder = createFolder({
      parent_id: body.parent_id || null,
      child_id: targetChildId,
      name: body.name,
      kind,
      subject_type: subjectType,
      grade_level: body.grade_level || "",
      color: body.color || "#2457A7",
      icon: body.icon || "book",
      description: body.description || "",
      term: normalizeTerm(body.term),
    });

    return NextResponse.json({ folder }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "تعذر إنشاء المجلد" },
      { status: 400 }
    );
  }
}
