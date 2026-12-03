import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import {
  getChildOwnerParentId,
  getDashboardStats,
  getFolderOwnerChildId,
  getFolderOwnerParentId,
  getWeakWords,
  recordPracticeSession,
} from "@/lib/db";

export async function GET(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;

  const childId = access.childId!;
  const stats = getDashboardStats(childId);
  const weakWords = getWeakWords(40, childId);
  return NextResponse.json({ stats, weakWords, childId });
}

export async function POST(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;

  try {
    const body = (await request.json()) as {
      folder_id?: string | null;
      child_id?: string;
      mode?: string;
      score?: number;
      total?: number;
      duration_sec?: number;
    };

    if (body.folder_id) {
      if (access.isParent) {
        if (getFolderOwnerParentId(body.folder_id) !== access.parentId) {
          return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
        }
      } else {
        const ownerId = getFolderOwnerChildId(body.folder_id);
        if (ownerId && ownerId !== access.childId) {
          return NextResponse.json(
            { error: "لا يمكنك تسجيل تدريب على ملفات طالب آخر" },
            { status: 403 }
          );
        }
      }
    }

    if (access.isParent && body.child_id && getChildOwnerParentId(body.child_id) !== access.parentId) {
      return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
    }

    const activeChildId = access.childId!;
    const score = Math.max(0, Number(body.score || 0));
    const total = Math.max(0, Number(body.total || 0));
    const ratio = total > 0 ? score / total : 1;
    const stars_earned =
      total === 0
        ? 5
        : ratio >= 0.9
          ? 15
          : ratio >= 0.7
            ? 10
            : ratio >= 0.4
              ? 6
              : 3;

    const session = recordPracticeSession({
      folder_id: body.folder_id || null,
      child_id: access.isParent ? body.child_id || activeChildId : activeChildId,
      mode: body.mode || "practice",
      score,
      total,
      stars_earned,
      duration_sec: Math.max(0, Math.round(Number(body.duration_sec || 0))),
    });

    return NextResponse.json({ session, stars_earned }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "تعذر تسجيل نتيجة التدريب" }, { status: 400 });
  }
}
