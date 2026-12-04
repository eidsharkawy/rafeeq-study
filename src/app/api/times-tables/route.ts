import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import {
  childMayUseTimesTables,
  completeStep,
  getDueFacts,
  getTimesState,
  gradeAnswers,
  recordAnswers,
  submitFinal,
  submitReview,
  submitSpeed,
  submitTableTest,
} from "@/lib/times-tables";
import { FINAL_TEST_SIZE, TABLE_TEST_SIZE } from "@/lib/times-content";
import { allowRequest } from "@/lib/rate-limit";

export const runtime = "nodejs";

async function gate(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return { error, childId: null as string | null };
  const childId = access.childId!;
  if (!childMayUseTimesTables(childId)) {
    return {
      error: NextResponse.json({ error: "جدول الضرب متاح لطلاب الابتدائي والإعدادي بس" }, { status: 403 }),
      childId: null as string | null,
    };
  }
  return { error: null, childId };
}

export async function GET(request: Request) {
  const g = await gate(request);
  if (g.error) return g.error;
  const url = new URL(request.url);
  if (url.searchParams.get("view") === "review") {
    return NextResponse.json({ due: getDueFacts(g.childId!, 10) });
  }
  return NextResponse.json({ state: getTimesState(g.childId!) });
}

export async function POST(request: Request) {
  const g = await gate(request);
  if (g.error) return g.error;
  const childId = g.childId!;
  if (!allowRequest(`times:${childId}`, 120, 60 * 1000)) {
    return NextResponse.json({ error: "بالراحة شوية، جرّب بعد لحظات" }, { status: 429 });
  }
  let body: { action?: string; table?: number; step?: number; answers?: unknown } = {};
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  }
  const action = String(body.action || "");

  if (action === "step") {
    const r = completeStep(childId, Number(body.table), Number(body.step));
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
    return NextResponse.json({ stepsDone: r.stepsDone, state: getTimesState(childId) });
  }

  if (action === "test") {
    const answers = gradeAnswers(body.answers, TABLE_TEST_SIZE);
    if (!answers) return NextResponse.json({ error: "إجابات غير صالحة" }, { status: 400 });
    const r = submitTableTest(childId, Number(body.table), answers);
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
    return NextResponse.json({ ...r, state: getTimesState(childId) });
  }

  if (action === "practice") {
    // Steps 2-4: record first-try answers so wrong facts get queued for review.
    const answers = gradeAnswers(body.answers, 40);
    if (!answers) return NextResponse.json({ error: "إجابات غير صالحة" }, { status: 400 });
    recordAnswers(childId, answers, { review: false });
    return NextResponse.json({ ok: true });
  }

  if (action === "speed") {
    const answers = gradeAnswers(body.answers, 200);
    if (!answers) return NextResponse.json({ error: "إجابات غير صالحة" }, { status: 400 });
    const r = submitSpeed(childId, answers);
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
    return NextResponse.json({ ...r, state: getTimesState(childId) });
  }

  if (action === "review") {
    const answers = gradeAnswers(body.answers, 20);
    if (!answers) return NextResponse.json({ error: "إجابات غير صالحة" }, { status: 400 });
    const r = submitReview(childId, answers);
    return NextResponse.json({ ...r, state: getTimesState(childId) });
  }

  if (action === "final") {
    const answers = gradeAnswers(body.answers, FINAL_TEST_SIZE);
    if (!answers) return NextResponse.json({ error: "إجابات غير صالحة" }, { status: 400 });
    const r = submitFinal(childId, answers);
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
    return NextResponse.json({ ...r, state: getTimesState(childId) });
  }

  return NextResponse.json({ error: "إجراء غير معروف" }, { status: 400 });
}
