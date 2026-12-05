import { NextResponse } from "next/server";
import { requireParentSession, resolveChildAccess, type ChildAccessContext } from "./auth";
import { childMayAccessOwner, getFolderOwnerChildId, parentMayAccessOwner } from "./db";
import {
  scienceLabEnabledFor,
  scienceLabEnabledForChild,
  scienceLabForEveryone,
} from "./science-lab";
import type { ParentAccount } from "./types";

/**
 * Signed-in parent who may use Science Lab (owner, or everyone once the flag is on).
 * Others get a plain 404.
 */
export async function requireScienceLabParent(): Promise<{
  parent: ParentAccount | null;
  error: NextResponse | null;
}> {
  const { parent, error } = await requireParentSession();
  if (error || !parent) return { parent: null, error };
  if (!scienceLabEnabledFor(parent)) {
    return { parent: null, error: NextResponse.json({ error: "غير موجود" }, { status: 404 }) };
  }
  return { parent, error: null };
}

/**
 * Child or parent browsing Science Lab.
 * Feature-gated by owner / flag (404 when off). Parents browsing as a child can preview
 * read-only, never submit progress (403 on write).
 */
export async function requireScienceLabAccess(
  request: Request,
  opts: { write: boolean }
): Promise<{ access: ChildAccessContext; error: NextResponse | null }> {
  const access = await resolveChildAccess(request);
  if (!access.isParent && !access.isStudent) {
    return {
      access,
      error: NextResponse.json(
        { error: "يجب تسجيل دخول الطالب أولاً", loginRequired: true },
        { status: 401 }
      ),
    };
  }

  const allowed = access.isParent
    ? access.isOwner || scienceLabForEveryone()
    : Boolean(access.childId && scienceLabEnabledForChild(access.childId));

  if (!allowed) {
    return {
      access,
      error: NextResponse.json({ error: "غير موجود" }, { status: 404 }),
    };
  }

  if (opts.write && !access.isStudent) {
    return {
      access,
      error: NextResponse.json(
        { error: "تسجيل التقدم متاح من حساب الطالب فقط" },
        { status: 403 }
      ),
    };
  }

  return { access, error: null };
}

export function canAccessScienceFolder(access: ChildAccessContext, folderId: string): boolean {
  const ownerChildId = getFolderOwnerChildId(folderId);
  if (!ownerChildId) return false;
  if (access.isParent) {
    return access.isOwner || parentMayAccessOwner(ownerChildId, access.parentId);
  }
  return childMayAccessOwner(ownerChildId, access.childId);
}
