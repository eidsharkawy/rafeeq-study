import { NextResponse } from "next/server";
import { requireLectureAccess, toPublicLecture } from "@/lib/lecture-access";
import { enqueueLecture } from "@/lib/lecture-jobs";
import { clearChunks, getLecture, updateLecture } from "@/lib/lectures";

export const runtime = "nodejs";

/** Resume (default) or redo ({restart:true}, parent only) the transcription. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const r = await requireLectureAccess(id, request);
  if (r.error) return r.error;
  const body = (await request.json().catch(() => ({}))) as { restart?: boolean };
  if (body.restart) {
    if (!r.access.isParent) return NextResponse.json({ error: "لولي الأمر فقط" }, { status: 403 });
    clearChunks(id);
    updateLecture(id, { chunks_done: 0, status: "transcribing", error: "" });
  } else if (r.lecture.status === "done") {
    return NextResponse.json({ lecture: toPublicLecture(r.lecture) });
  }
  updateLecture(id, { error: "", retry_at: 0, status: r.lecture.orig_file ? "processing" : "transcribing" });
  enqueueLecture(id);
  return NextResponse.json({ lecture: toPublicLecture(getLecture(id)!) });
}
