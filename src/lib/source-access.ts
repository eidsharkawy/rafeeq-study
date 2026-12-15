import { NextResponse } from "next/server";
import { requireFolderAccess, type ChildAccessContext } from "./auth";
import { getChildById, getChildOwnerParentId, getLessonSourceById, getParentById } from "./db";
import type { LessonSource, ParentAccount } from "./types";

/** Parent-granted per-child flag. On by default for every student. */
export function childMayAddSources(childId: string | null | undefined): boolean {
  if (!childId) return false;
  const child = getChildById(childId);
  if (!child) return false;
  return child.can_add_sources !== false;
}

export function accessMayAddSources(access: ChildAccessContext): boolean {
  if (access.isParent) return true;
  if (access.isStudent) return childMayAddSources(access.childId);
  return false;
}

/** Parent can manage any source; a student can edit or delete only ones they uploaded themselves. */
export function canManageSource(
  source: Pick<LessonSource, "uploaded_by">,
  access: ChildAccessContext
): boolean {
  if (access.isParent) return true;
  return Boolean(access.isStudent && access.childId && source.uploaded_by === access.childId);
}

export async function requireMayAddSources(
  folderId: string,
  request?: Request
): Promise<{
  access: ChildAccessContext;
  parent: ParentAccount | null;
  error: NextResponse | null;
}> {
  const { access, error } = await requireFolderAccess(folderId, request);
  if (error) return { access, parent: null, error };
  if (!accessMayAddSources(access)) {
    return {
      access,
      parent: null,
      error: NextResponse.json(
        { error: "مش مسموح ليك تضيف مصادر. اطلب من ولي الأمر يفتح لك الصلاحية." },
        { status: 403 }
      ),
    };
  }
  const parentId = access.isParent ? access.parentId : getChildOwnerParentId(access.childId!);
  const parent = parentId ? getParentById(parentId) : null;
  if (!parent) {
    return {
      access,
      parent: null,
      error: NextResponse.json({ error: "غير مصرح" }, { status: 401 }),
    };
  }
  return { access, parent, error: null };
}

export async function requireSourceAccess(
  sourceId: string,
  request?: Request
): Promise<{
  access: ChildAccessContext;
  source: LessonSource | null;
  error: NextResponse | null;
}> {
  const source = getLessonSourceById(sourceId);
  if (!source) {
    return {
      access: {
        childId: null,
        parentId: null,
        isParent: false,
        isOwner: false,
        isTeacher: false,
        isStudent: false,
        loginRequired: true,
        hasConfiguredStudents: false,
      },
      source: null,
      error: NextResponse.json({ error: "المصدر غير موجود" }, { status: 404 }),
    };
  }
  const { access, error } = await requireFolderAccess(source.folder_id, request);
  if (error) return { access, source, error };
  return { access, source, error: null };
}

export function toPublicSource(source: LessonSource, access: ChildAccessContext): LessonSource {
  return {
    ...source,
    uploaded_by: source.uploaded_by || "parent",
    can_delete: canManageSource(source, access),
  };
}
