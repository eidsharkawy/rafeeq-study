import { NextResponse } from "next/server";
import { deleteMediaFiles } from "@/lib/media-storage";
import { requireFolderAccess, requireParentOwnsFolder } from "@/lib/auth";
import { accessMayGenerateAi } from "@/lib/generate-access";
import { accessMayAddSources, toPublicSource } from "@/lib/source-access";
import { gradeLibraryId, isFoundationLibraryId, isLibraryOwnerId } from "@/lib/grades";
import {
  getAllChildren,
  getCardsByFolder,
  getDb,
  getFolderOwnerChildId,
  getFolderBreadcrumbs,
  getFolderPageBreakdown,
  getFoldersWithStats,
  getMediaByFolder,
  getMediaFilesForFolderTree,
  getQuestionsByFolder,
  getSourcesByFolder,
  getWordsByFolder,
  invalidateFoldersCache,
} from "@/lib/db";
import type { FolderKind, SubjectType } from "@/lib/types";
import { ensureFolderCoverBackfill } from "@/lib/book-covers";
import { toPublicLearnQuestion } from "@/lib/server-grading";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const { access, error } = await requireFolderAccess(id, request);
  if (error) return error;

  const viewerChildId = access.childId || "";
  ensureFolderCoverBackfill();
  const scopedFolders = getFoldersWithStats(viewerChildId || undefined);
  const folder = scopedFolders.find((f) => f.id === id);

  if (!folder) {
    return NextResponse.json({ error: "المجلد غير موجود" }, { status: 404 });
  }
  // Term-archived content is hidden from the student even by direct link;
  // the parent still opens it (classification / revision). Nothing deleted.
  if (folder.archived && !access.isParent) {
    return NextResponse.json(
      { error: "المادة دي من الترم الأول واتأرشفت بعد بدء الترم الثاني", archived: true },
      { status: 404 }
    );
  }

  const { searchParams } = new URL(request.url);
  const rawPages = (searchParams.get("pages") || "").trim();
  const pagesFilter = rawPages
    ? rawPages
        .split(",")
        .map((s) => s.trim())
        .filter((s) => s.length > 0)
        .map((s) => Number(s))
        .filter((n) => Number.isInteger(n) && n >= 0 && n <= 5000)
    : [];
  const activeFilter = pagesFilter.length > 0 ? Array.from(new Set(pagesFilter)) : undefined;

  const children = scopedFolders.filter((f) => f.parent_id === id);
  const breadcrumbs = getFolderBreadcrumbs(id);
  const availablePages = getFolderPageBreakdown(id, true, viewerChildId);
  const words = getWordsByFolder(id, true, activeFilter, viewerChildId);
  const cards = getCardsByFolder(id, true, activeFilter, viewerChildId);
  const rawQuestions = getQuestionsByFolder(id, true, activeFilter);
  // Students never receive correct answers before answering (audit A3);
  // parents keep the full rows for their management tools.
  const questions = access.isParent
    ? rawQuestions
    : rawQuestions.map(toPublicLearnQuestion);
  const sources = getSourcesByFolder(id);
  const media = getMediaByFolder(id, true, activeFilter);
  const folderNames: Record<string, string> = {};
  for (const f of scopedFolders) {
    folderNames[f.id] = f.name;
  }

  return NextResponse.json({
    folder,
    breadcrumbs,
    children,
    words,
    cards,
    questions,
    sources: sources.map((s) => toPublicSource(s, access)),
    canAddSources: accessMayAddSources(access),
    canGenerateAi: accessMayGenerateAi(access),
    media,
    availablePages,
    folderNames,
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const { parent, error } = await requireParentOwnsFolder(id);
  if (error || !parent) return error!;

  // Foundation subjects are shared by every child: only the owner may edit them.
  if (isFoundationLibraryId(getFolderOwnerChildId(id)) && parent.role !== "owner") {
    return NextResponse.json(
      { error: "مواد التأسيس مشتركة لكل الأطفال، وتعديلها لصاحب التطبيق بس." },
      { status: 403 }
    );
  }

  const db = getDb();
  const existing = db.prepare("SELECT * FROM folders WHERE id = ?").get(id);
  if (!existing) {
    return NextResponse.json({ error: "المجلد غير موجود" }, { status: 404 });
  }

  try {
    const body = (await request.json()) as {
      name?: string;
      kind?: FolderKind;
      subject_type?: SubjectType;
      grade_level?: string;
      color?: string;
      icon?: string;
      description?: string;
    };

    const fields: string[] = [];
    const values: Array<string | number> = [];

    if (typeof body.name === "string" && body.name.trim()) {
      fields.push("name = ?");
      values.push(body.name.trim());
    }
    if (body.kind && ["grade", "subject", "unit"].includes(body.kind)) {
      fields.push("kind = ?");
      values.push(body.kind);
    }
    if (
      body.subject_type &&
      ["english", "arabic", "science", "social", "math", "other"].includes(body.subject_type)
    ) {
      fields.push("subject_type = ?");
      values.push(body.subject_type);
    }
    if (typeof body.grade_level === "string") {
      fields.push("grade_level = ?");
      values.push(body.grade_level.trim());
    }
    if (typeof body.color === "string" && body.color.trim()) {
      fields.push("color = ?");
      values.push(body.color.trim());
    }
    if (typeof body.icon === "string" && body.icon.trim()) {
      fields.push("icon = ?");
      values.push(body.icon.trim());
    }
    if (typeof body.description === "string") {
      fields.push("description = ?");
      values.push(body.description.trim());
    }

    if (fields.length > 0) {
      values.push(id);
      db.prepare(`UPDATE folders SET ${fields.join(", ")} WHERE id = ?`).run(...values);
      invalidateFoldersCache();
    }

    const updated = db.prepare("SELECT * FROM folders WHERE id = ?").get(id);
    return NextResponse.json({ folder: updated });
  } catch {
    return NextResponse.json({ error: "تعذر تحديث المجلد" }, { status: 400 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const { parent, error } = await requireParentOwnsFolder(id);
  if (error || !parent) return error!;

  const db = getDb();
  // A shared grade book used by another family's student can only be hidden, not deleted (owner admin excepted).
  const owner = getFolderOwnerChildId(id);
  if (isFoundationLibraryId(owner) && parent.role !== "owner") {
    return NextResponse.json(
      { error: "مواد التأسيس مشتركة لكل الأطفال، وحذفها لصاحب التطبيق بس. تقدر تخفيها من عند الطالب." },
      { status: 403 }
    );
  }
  if (owner && isLibraryOwnerId(owner) && parent.role !== "owner") {
    const others = getAllChildren().filter(
      (c) => (c.parent_id || "parent-owner") !== parent.id && gradeLibraryId(c.grade_level) === owner
    );
    if (others.length > 0) {
      return NextResponse.json(
        { error: "ده كتاب مشترك بيستخدمه طلاب تانيين في نفس الصف. تقدر تخفيه من عند الطالب بدل ما تمسحه." },
        { status: 403 }
      );
    }
  }
  // Collect media files of this folder and all sub-folders before the cascade removes their rows
  const mediaFiles = getMediaFilesForFolderTree(id);
  const result = db.prepare("DELETE FROM folders WHERE id = ?").run(id);
  if (result.changes === 0) {
    return NextResponse.json({ error: "المجلد غير موجود" }, { status: 404 });
  }
  deleteMediaFiles(mediaFiles);
  invalidateFoldersCache();
  return NextResponse.json({ ok: true });
}
