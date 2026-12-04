import { NextResponse } from "next/server";
import { requireChildAccess, requireParentSession } from "./auth";
import { parentQuizzesEnabledFor } from "./parent-quizzes";
import type { ParentAccount } from "./types";

/** A signed-in parent who may use parent quizzes (owner, or everyone once the flag is on). Others get a plain 404. */
export async function requireQuizParent(): Promise<{ parent: ParentAccount | null; error: NextResponse | null }> {
  const { parent, error } = await requireParentSession();
  if (error || !parent) return { parent: null, error };
  if (!parentQuizzesEnabledFor(parent)) {
    return { parent: null, error: NextResponse.json({ error: "غير موجود" }, { status: 404 }) };
  }
  return { parent, error: null };
}

/** The signed-in child. A parent browsing as a child can look but never solve (their tap would become the child's answer). */
export async function requireQuizChild(request: Request, opts: { solve: boolean }) {
  const { access, error } = await requireChildAccess(request);
  if (error) return { childId: null, access, error };
  if (!access.isStudent && opts.solve) {
    return {
      childId: null,
      access,
      error: NextResponse.json({ error: "الحل بيتم من حساب الطالب نفسه" }, { status: 403 }),
    };
  }
  return { childId: access.childId!, access, error: null };
}
