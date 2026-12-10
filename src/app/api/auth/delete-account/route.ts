import { NextResponse } from "next/server";
import {
  clearActiveChildCookie,
  clearParentSessionCookie,
  clearStudentSessionCookie,
  requireParentSession,
} from "@/lib/auth";
import { deleteParentAccount } from "@/lib/account-deletion";
import { deleteMediaFiles } from "@/lib/media-storage";

const DELETE_CONFIRM_TEXT = "حذف حسابي";

/**
 * Permanently deletes the signed-in parent's account, all child profiles
 * under it and their study data. Used by the in-app settings danger zone
 * and the public /delete-account page (Google Play account deletion).
 */
export async function POST(request: Request) {
  const { parent, error } = await requireParentSession();
  if (error || !parent) return error!;

  let body: { confirm?: unknown } = {};
  try {
    body = (await request.json()) as { confirm?: unknown };
  } catch {
    body = {};
  }
  if (String(body.confirm || "").trim() !== DELETE_CONFIRM_TEXT) {
    return NextResponse.json(
      { error: `اكتب «${DELETE_CONFIRM_TEXT}» للتأكيد` },
      { status: 400 }
    );
  }

  const result = deleteParentAccount(parent.id);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }
  deleteMediaFiles(result.mediaFiles);

  const res = NextResponse.json({
    ok: true,
    deletedChildren: result.deletedChildren,
  });
  clearParentSessionCookie(res);
  clearStudentSessionCookie(res);
  clearActiveChildCookie(res);
  return res;
}
