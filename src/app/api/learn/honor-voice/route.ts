import fs from "node:fs";
import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { getHonorVoiceAudioFile, getOrCreateHonorVoiceAudio } from "@/lib/honor-voice-audio";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Voice honor-board announcer, Phonon natural voice only.
 * POST: generate (or reuse the fingerprinted cache) and report state —
 * "pending" when Phonon is down, never a robot-voice substitute.
 * GET ?key=: stream the cached Phonon MP3 to a child of the same family.
 */
export async function POST(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  const result = await getOrCreateHonorVoiceAudio(access.childId!);
  return NextResponse.json(result, { status: result.state === "ready" ? 200 : 202 });
}

export async function GET(request: Request) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;
  const key = new URL(request.url).searchParams.get("key") || "";
  const row = getHonorVoiceAudioFile(key, access.childId!);
  if (!row) return NextResponse.json({ error: "الصوت غير موجود" }, { status: 404 });
  const buf = fs.readFileSync(row.filePath);
  return new NextResponse(new Uint8Array(buf), {
    status: 200,
    headers: {
      "Content-Type": "audio/mpeg",
      "Content-Length": String(buf.length),
      "Cache-Control": "private, max-age=86400",
      "X-Rafiq-Voice-Provider": row.provider,
    },
  });
}
