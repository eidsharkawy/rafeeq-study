import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import {
  getChildOwnerParentId,
  getDashboardStats,
  childMayAccessOwner,
  getFolderOwnerChildId,
  getWeakWords,
  parentMayAccessOwner,
  recordPracticeSession,
} from "@/lib/db";
import { awardSessionXp } from "@/lib/gamification";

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
      set_key?: string;
    };

    if (body.folder_id) {
      if (access.isParent) {
        if (!parentMayAccessOwner(getFolderOwnerChildId(body.folder_id), access.parentId)) {
          return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
        }
      } else {
        const ownerId = getFolderOwnerChildId(body.folder_id);
        if (ownerId && !childMayAccessOwner(ownerId, access.childId)) {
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
    const total = Math.min(500, Math.max(0, Math.round(Number(body.total || 0))));
    const score = Math.min(total, Math.max(0, Math.round(Number(body.score || 0))));
    // Empty finish: no session, no XP, no stars.
    if (total === 0) {
      return NextResponse.json({ session: null, stars_earned: 0, xp_earned: 0 }, { status: 201 });
    }
    const ratio = score / total;
    const stars_earned =
      score <= 0 ? 0 : ratio >= 0.9 ? 15 : ratio >= 0.7 ? 10 : ratio >= 0.4 ? 6 : 3;

    const sessionChildId = access.isParent ? body.child_id || activeChildId : activeChildId;
    const mode = String(body.mode || "practice").replace(/[^a-z-]/g, "").slice(0, 30) || "practice";
    const session = recordPracticeSession({
      folder_id: body.folder_id || null,
      child_id: sessionChildId,
      score,
      total,
      stars_earned,
      duration_sec: Math.min(4 * 3600, Math.max(0, Math.round(Number(body.duration_sec || 0)))),
      mode,
    });
    // Same set repeated today only pays the improvement (see awardSessionXp).
    const rawSetKey = String(body.set_key || "").slice(0, 2000);
    let setHash = 0;
    for (let i = 0; i < rawSetKey.length; i++) setHash = (setHash * 31 + rawSetKey.charCodeAt(i)) >>> 0;
    const setKey = rawSetKey
      ? `set:${mode}:${body.folder_id || ""}:${setHash.toString(36)}`
      : `set:${mode}:${body.folder_id || ""}:${total}`;
    const xp_earned = awardSessionXp(sessionChildId, String(session.id), score, total, setKey);

    return NextResponse.json({ session, stars_earned, xp_earned }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "تعذر تسجيل نتيجة التدريب" }, { status: 400 });
  }
}
