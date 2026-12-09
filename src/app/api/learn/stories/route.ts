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
  const body = (await request.json().catch(() => ({}))) as { storyId?: string; answers?: number[] };
  const result = completeStory(access.childId!, String(body.storyId || ""), body.answers || []);
  if (!result) return NextResponse.json({ error: "القصة مش موجودة" }, { status: 404 });
  return NextResponse.json(result);
}
