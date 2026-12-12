import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import {
  answerDailyMath, answerSaturdayTest, arabicReadingDeck, bedtimeFlashcards,
  checkWordSprintAnswer, completeBedtimeFlashcards, dailyMathState, familyMonthlyGoal, finishWordSprint,
  recordArabicReading, saturdayTestState, setSmartReminder, smartReminderState,
  startWordSprint, subjectMasteryMap, tenMoreHomePeek, weeklyChildSummary, wordSprintRecord,
} from "@/lib/ten-more";
import { getChildOwnerParentId } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Next ten features, child side. GET views are peeks unless view=saturday&start=1 on Saturday. */
export async function GET(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  const childId = access.childId!;
  const params = new URL(request.url).searchParams;
  const view = params.get("view") || "home";
  switch (view) {
    case "home": return NextResponse.json(tenMoreHomePeek(childId));
    case "saturday": return NextResponse.json(saturdayTestState(childId, undefined, params.get("start") === "1"));
    case "arabic-reading": return NextResponse.json(arabicReadingDeck(childId));
    case "daily-math": return NextResponse.json(dailyMathState(childId));
    case "bedtime-flashcards": return NextResponse.json(bedtimeFlashcards(childId));
    case "mastery": return NextResponse.json(subjectMasteryMap(childId));
    case "family-monthly": {
      const parentId = getChildOwnerParentId(childId) || "";
      return NextResponse.json(parentId ? familyMonthlyGoal(parentId) : { configured: false });
    }
    case "weekly-summary": return NextResponse.json(weeklyChildSummary(childId));
    case "word-sprint": return NextResponse.json({ record: wordSprintRecord(childId) });
    case "smart-reminder": return NextResponse.json(smartReminderState(childId));
    default: return NextResponse.json({ error: "عرض غير معروف" }, { status: 400 });
  }
}

export async function POST(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  const childId = access.childId!;
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const action = String(body.action || "");
  switch (action) {
    case "saturday-answer": {
      const r = answerSaturdayTest(childId, String(body.questionId || ""), String(body.answer || ""));
      return NextResponse.json(r, { status: r.ok ? 200 : 400 });
    }
    case "arabic-reading": {
      return NextResponse.json(recordArabicReading(childId, {
        title: String(body.title || ""), target: String(body.target || ""), heard: String(body.heard || ""),
      }));
    }
    case "daily-math": {
      const r = answerDailyMath(childId, Number(body.answer));
      return NextResponse.json(r, { status: r.ok ? 200 : 400 });
    }
    case "bedtime-flashcards-done":
      return NextResponse.json(completeBedtimeFlashcards(childId, Number(body.cards || 0)));
    case "word-sprint-start": {
      const r = startWordSprint(childId);
      return NextResponse.json(r, { status: r.ok ? 200 : 400 });
    }
    case "word-sprint-check": {
      const r = checkWordSprintAnswer(
        childId,
        String(body.sessionId || ""),
        String(body.word_id || ""),
        String(body.meaning_ar || "")
      );
      return NextResponse.json(r, { status: r.ok ? 200 : 400 });
    }
    case "word-sprint-finish": {
      const answers = Array.isArray(body.answers)
        ? (body.answers as Array<Record<string, unknown>>).map((a) => ({
            word_id: String(a.word_id || ""), meaning_ar: String(a.meaning_ar || ""),
          }))
        : [];
      const r = finishWordSprint(childId, String(body.sessionId || ""), answers);
      return NextResponse.json(r, { status: r.ok ? 200 : 400 });
    }
    case "smart-reminder-set":
      return NextResponse.json(setSmartReminder(childId, body.enabled !== false, Number(body.leadMin || 15)));
    default:
      return NextResponse.json({ error: "إجراء غير معروف" }, { status: 400 });
  }
}
