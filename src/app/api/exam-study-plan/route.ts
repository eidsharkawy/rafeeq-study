import { NextResponse } from "next/server";
import { requireChildAccess, requireParentOwnsChild } from "@/lib/auth";
import { dayKey } from "@/lib/dates";
import { getExamOptions } from "@/lib/learning";
import {
  completeExamPlanDay,
  createExamStudyPlan,
  getExamPlanDaySet,
  getTodayExamStudyPlan,
  listExamStudyPlans,
  setExamStudyPlanEnabled,
  type ExamPlanAnswer,
} from "@/lib/exam-study-plan";

export const dynamic = "force-dynamic";

/**
 * خطة مذاكرة ذكية حسب الامتحان.
 * GET ?today=1 (child): خطة النهارده بس — دي نقطة تكامل «النهارده»
 *   ({ today: null } الجمعة / مفيش خطة / النهارده مش يوم مراجعة).
 * GET (child): خطط الطالب + المواد المتاحة للإدخال + خطة النهارده.
 * GET ?childId= (parent): خطط ومواد الطفل ده بس (لازم يكون ابنه).
 * GET ?set=<planId>&day= (child): مجموعة اليوم القصيرة.
 * POST { action: "create", subjectId, examDate, childId? }:
 *   ولي الأمر بـ childId (بيتأكد إنه ابنه)، أو الطالب لنفسه.
 * POST { action: "disable" | "enable", planId, childId? }: نفس الصلاحيات.
 * POST { action: "complete", planId, day, answers } (child): تسجيل يوم خلص.
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const childId = params.get("childId") || "";
  if (childId) {
    const { parent, error } = await requireParentOwnsChild(childId);
    if (error || !parent) return error!;
    return NextResponse.json({
      plans: listExamStudyPlans(childId),
      subjects: getExamOptions(childId),
      today: getTodayExamStudyPlan(childId),
    });
  }
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  const me = access.childId!;
  if (params.get("today")) {
    return NextResponse.json({ today: getTodayExamStudyPlan(me, dayKey()) });
  }
  const setPlanId = params.get("set") || "";
  if (setPlanId) {
    const day = params.get("day") || dayKey();
    return NextResponse.json({ set: getExamPlanDaySet(me, setPlanId, day) });
  }
  return NextResponse.json({
    plans: listExamStudyPlans(me),
    subjects: getExamOptions(me),
    today: getTodayExamStudyPlan(me),
  });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const action = String(body.action || "");

  if (action === "complete") {
    const { access, error } = await requireChildAccess(request);
    if (error) return error;
    const answers = (Array.isArray(body.answers) ? body.answers : []) as ExamPlanAnswer[];
    return NextResponse.json(
      completeExamPlanDay(access.childId!, String(body.planId || ""), String(body.day || dayKey()), answers)
    );
  }

  if (action === "create" || action === "disable" || action === "enable") {
    // ولي الأمر بيحدد الطفل صراحة؛ الطالب بيشتغل على نفسه بس.
    const childId = String(body.childId || "");
    let targetChildId = "";
    let createdBy: "parent" | "child" = "child";
    if (childId) {
      const { parent, error } = await requireParentOwnsChild(childId);
      if (error || !parent) return error!;
      targetChildId = childId;
      createdBy = "parent";
    } else {
      const { access, error } = await requireChildAccess(request);
      if (error) return error;
      targetChildId = access.childId!;
      createdBy = access.isParent ? "parent" : "child";
    }

    if (action === "create") {
      const result = createExamStudyPlan(
        targetChildId,
        String(body.subjectId || ""),
        String(body.examDate || ""),
        createdBy
      );
      if ("error" in result) return NextResponse.json({ error: result.error }, { status: 400 });
      return NextResponse.json({ ok: true, plan: result.plan, today: getTodayExamStudyPlan(targetChildId) }, { status: 201 });
    }
    const ok = setExamStudyPlanEnabled(targetChildId, String(body.planId || ""), action === "enable");
    if (!ok) return NextResponse.json({ error: "الخطة مش موجودة" }, { status: 404 });
    return NextResponse.json({ ok: true, plans: listExamStudyPlans(targetChildId) });
  }

  return NextResponse.json({ error: "إجراء غير معروف" }, { status: 400 });
}
