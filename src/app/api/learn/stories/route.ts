import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { completeStory, storiesReadToday } from "@/lib/perf-ideas";
import { STORIES } from "@/lib/stories-core";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  return NextResponse.json({
    stories: STORIES.map(({ questions, ...rest }) => ({
      ...rest,
      questions: questions.map((q) => ({ prompt: q.prompt, options: q.options })),
    })),
    readToday: storiesReadToday(access.childId!),
  });
}

export async function POST(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  const body = (await request.json().catch(() => ({}))) as {
    action?: string;
    storyId?: string;
    answers?: number[];
    questionIndex?: number;
    answerIndex?: number;
  };
  if (body.action === "check") {
    const story = STORIES.find((s) => s.id === String(body.storyId || ""));
    if (!story) return NextResponse.json({ error: "القصة مش موجودة" }, { status: 404 });
    const q = story.questions[Math.round(Number(body.questionIndex ?? -1))];
    if (!q) return NextResponse.json({ error: "السؤال مش موجود" }, { status: 404 });
    return NextResponse.json({ ok: true, correct: q.correctIndex === Number(body.answerIndex ?? -1) });
  }
  const result = completeStory(access.childId!, String(body.storyId || ""), body.answers || []);
  if (!result) return NextResponse.json({ error: "القصة مش موجودة" }, { status: 404 });
  return NextResponse.json(result);
}
