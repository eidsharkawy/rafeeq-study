import fs from "node:fs";
import { NextResponse } from "next/server";
import { requireOwnerSession } from "@/lib/auth";
import { getReportAudioFile } from "@/lib/content-reports";

export const runtime = "nodejs";

const MIME: Record<string, string> = {
  webm: "audio/webm",
  ogg: "audio/ogg",
  m4a: "audio/mp4",
  mp3: "audio/mpeg",
  wav: "audio/wav",
};

/** The student's voice note. Owner admin only (the GitHub issue links here). */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { error } = await requireOwnerSession();
  if (error) return error;
  const { id } = await context.params;
  const audio = getReportAudioFile(id);
  if (!audio) return NextResponse.json({ error: "لا يوجد تسجيل" }, { status: 404 });
  const buf = fs.readFileSync(audio.file);
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type": MIME[audio.ext] || "application/octet-stream",
      "Content-Length": String(buf.length),
      "Cache-Control": "private, no-store",
    },
  });
}
