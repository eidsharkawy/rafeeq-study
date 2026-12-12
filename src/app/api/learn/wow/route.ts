import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import {
  answerAdventure, answerSmartBank, answerTreasureMap, answerVirtualLab,
  bedtimeStory, checkFamilyAnswer, chooseAdventure, completeBedtimeStory, createFamilyRoom,
  familyRoomState, familySubjects, honorVoiceBoard, joinFamilyRoom,
  logVoiceQuestion, miniTutorPlan, smartBankState, startAdventure,
  startTreasureMap, submitFamilyRoom, treasureMapState, virtualLabState,
  voiceBuddyState, wowHomePeek,
} from "@/lib/wow";

export const dynamic = "force-dynamic";

/** Ten «wow» features, child side. */
export async function GET(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  const childId = access.childId!;
  const params = new URL(request.url).searchParams;
  const view = params.get("view") || "home";
  switch (view) {
    case "home": return NextResponse.json(wowHomePeek(childId));
    case "voice-buddy": return NextResponse.json(voiceBuddyState(childId));
    case "family-subjects": return NextResponse.json({ subjects: familySubjects(childId) });
    case "family-room": {
      const r = familyRoomState(childId, params.get("code") || "");
      return NextResponse.json(r, { status: r.ok ? 200 : 404 });
    }
    case "virtual-lab": return NextResponse.json(virtualLabState(childId));
    case "smart-bank": return NextResponse.json(smartBankState(childId));
    case "treasure-map": return NextResponse.json(treasureMapState(childId, params.get("sessionId") || undefined));
    case "mini-tutor": return NextResponse.json(miniTutorPlan(childId));
    case "bedtime-story": return NextResponse.json(bedtimeStory(childId));
    case "honor-voice": return NextResponse.json(honorVoiceBoard(childId));
    default: return NextResponse.json({ error: "عرض غير معروف" }, { status: 400 });
  }
}

export async function POST(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  const childId = access.childId!;
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const action = String(body.action || "");
  const str = (k: string) => String(body[k] || "");
  switch (action) {
    case "voice-log":
      return NextResponse.json(logVoiceQuestion(childId, str("mode"), str("lessonName"), str("question")));
    case "adventure-start": {
      const r = startAdventure(childId);
      return NextResponse.json(r, { status: r.ok ? 200 : 400 });
    }
    case "adventure-answer": {
      const r = answerAdventure(childId, str("sessionId"), str("answer"));
      return NextResponse.json(r, { status: r.ok ? 200 : 400 });
    }
    case "adventure-choose": {
      const r = chooseAdventure(childId, str("sessionId"), Number(body.choiceIdx || 0));
      return NextResponse.json(r, { status: r.ok ? 200 : 400 });
    }
    case "family-create": {
      const r = createFamilyRoom(childId, str("subjectName"), str("playerName"), str("role"));
      return NextResponse.json(r, { status: r.ok ? 200 : 400 });
    }
    case "family-join": {
      const r = joinFamilyRoom(childId, str("code"), str("playerName"), str("role"));
      return NextResponse.json(r, { status: r.ok ? 200 : 400 });
    }
    case "family-check": {
      const r = checkFamilyAnswer(childId, str("code"), Number(body.index ?? -1), str("answer"));
      return NextResponse.json(r, { status: r.ok ? 200 : 400 });
    }
    case "family-submit": {
      const answers = Array.isArray(body.answers) ? body.answers.map(String) : [];
      const r = submitFamilyRoom(childId, str("code"), str("playerKey"), answers, Number(body.seconds || 0));
      return NextResponse.json(r, { status: r.ok ? 200 : 400 });
    }
    case "virtual-lab-answer": {
      const r = answerVirtualLab(childId, str("experimentId"), str("phase"), str("answer"));
      return NextResponse.json(r, { status: r.ok ? 200 : 400 });
    }
    case "smart-bank-answer": {
      const r = answerSmartBank(childId, str("sourceQuestionId"), str("answer"));
      return NextResponse.json(r, { status: r.ok ? 200 : 400 });
    }
    case "treasure-start": {
      const r = startTreasureMap(childId);
      return NextResponse.json(r, { status: r.ok ? 200 : 400 });
    }
    case "treasure-answer": {
      const r = answerTreasureMap(childId, str("sessionId"), str("questionId"), str("answer"));
      return NextResponse.json(r, { status: r.ok ? 200 : 400 });
    }
    case "bedtime-story-done":
      return NextResponse.json(completeBedtimeStory(childId, Number(body.words || 0)));
    default:
      return NextResponse.json({ error: "إجراء غير معروف" }, { status: 400 });
  }
}
