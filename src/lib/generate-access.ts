import { NextResponse } from "next/server";
import { requireFolderAccess, type ChildAccessContext } from "./auth";
import { getChildById, getChildOwnerParentId, getParentById } from "./db";
import { allowRequest } from "./rate-limit";
import type { ParentAccount } from "./types";

/** Parent-granted per-child flag. Defaults ON for university grades, OFF for school. */
export function childMayGenerateAi(childId: string | null | undefined): boolean {
  if (!childId) return false;
  return Boolean(getChildById(childId)?.can_generate_ai);
}

export function accessMayGenerateAi(access: ChildAccessContext): boolean {
  if (access.isParent) return true;
  if (access.isStudent) return childMayGenerateAi(access.childId);
  return false;
}

export async function requireMayGenerateInFolder(
  folderId: string,
  request?: Request
): Promise<{
  access: ChildAccessContext;
  parent: ParentAccount | null;
  error: NextResponse | null;
}> {
  const { access, error } = await requireFolderAccess(folderId, request);
  if (error) return { access, parent: null, error };
  if (!accessMayGenerateAi(access)) {
    return {
      access,
      parent: null,
      error: NextResponse.json(
        { error: "مش مسموح ليك تعمل توليد بالذكاء الاصطناعي. اطلب من ولي الأمر يفتح لك الصلاحية." },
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

/** Per-student hourly cap so family Gemini keys are not burned through. Parents get a higher cap. */
export function generateThrottleError(access: ChildAccessContext): NextResponse | null {
  const key = access.isStudent ? access.childId : access.parentId;
  if (!key) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 401 });
  }
  const limit = access.isStudent ? 12 : 40;
  if (!allowRequest(`ai-gen:${key}`, limit, 60 * 60 * 1000)) {
    return NextResponse.json(
      { error: "حاولت تولد كتير في وقت قصير. استنى شوية وحاول تاني." },
      { status: 429 }
    );
  }
  return null;
}
