import fs from "node:fs";
import { NextResponse } from "next/server";
import { requireParentOwnsChild, requireParentSession } from "@/lib/auth";
import { getVoiceReportAudioRow } from "@/lib/voice-report";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Serves a cached voice-report MP3. The cache key alone is never enough:
 * the signed-in parent must own the child the report belongs to.
 */
export async function GET(request: Request) {
  const session = await requireParentSession();
  if (session.error || !session.parent) return session.error!;
  const key = new URL(request.url).searchParams.get("key") || "";
  const row = getVoiceReportAudioRow(key);
  if (!row) return NextResponse.json({ error: "الصوت غير موجود" }, { status: 404 });
  const { parent, error } = await requireParentOwnsChild(row.childId);
  if (error || !parent) return error!;
  const buf = fs.readFileSync(row.filePath);
  return new NextResponse(new Uint8Array(buf), {
    status: 200,
    headers: {
      "Content-Type": "audio/mpeg",
      "Content-Length": String(buf.length),
      "Cache-Control": "private, max-age=86400",
    },
  });
}
