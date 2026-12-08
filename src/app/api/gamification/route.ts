import { NextResponse } from "next/server";
import { requireChildAccess, requireParentOwnsChild } from "@/lib/auth";
import {
  BADGES,
  getGamificationSummary,
  getUnseenRewards,
  markRewardsSeen,
  setDailyGoalConfig,
} from "@/lib/gamification";

export async function GET(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  const childId = access.childId!;
  const unseen = getUnseenRewards(childId).map((r) => ({
    ...r,
    badge: r.kind === "badge" ? BADGES.find((b) => b.code === r.code) || null : null,
  }));
  return NextResponse.json({ summary: getGamificationSummary(childId), unseen });
}

/** POST {action:"seen"} marks celebrations as shown; {action:"goal", childId, dailyGoal, goalType} lets a parent set the goal (XP or questions). */
export async function POST(request: Request) {
  let body: { action?: string; childId?: string; dailyGoal?: number; goalType?: string } = {};
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  }

  if (body.action === "goal") {
    const childId = String(body.childId || "");
    const { error } = await requireParentOwnsChild(childId);
    if (error) return error;
    const goal = Number(body.dailyGoal);
    if (!Number.isFinite(goal)) {
      return NextResponse.json({ error: "قيمة الهدف غير صحيحة" }, { status: 400 });
    }
    const cfg = setDailyGoalConfig(childId, body.goalType === "questions" ? "questions" : "xp", goal);
    return NextResponse.json({
      dailyGoal: cfg.type === "questions" ? cfg.questionsGoal : cfg.xpGoal,
      goalType: cfg.type,
      dailyGoalXp: cfg.xpGoal,
      dailyGoalQuestions: cfg.questionsGoal,
    });
  }

  if (body.action === "seen") {
    const { access, error } = await requireChildAccess(request);
    if (error) return error;
    markRewardsSeen(access.childId!);
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "إجراء غير معروف" }, { status: 400 });
}
