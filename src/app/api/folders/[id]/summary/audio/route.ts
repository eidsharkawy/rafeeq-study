import fs from "node:fs";
import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { requireFolderAccess, requireParentOwnsFolder } from "@/lib/auth";
import { getReadySummaryAudio, getSummaryAudioInfo, queueSummaryAudio } from "@/lib/summary-audio";

export const runtime = "nodejs";

/** Streams the spoken summary (mp3). Same access rule as the summary itself; supports Range for seeking. */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const { error } = await requireFolderAccess(id, request);
  if (error) return error;

  const audio = getReadySummaryAudio(id);
  if (!audio) {
    const info = getSummaryAudioInfo(id, { schedule: true });
    return NextResponse.json({ error: "الصوت لسه بيتجهّز", state: info.state }, { status: info.state === "pending" ? 202 : 404 });
  }

  const headers: Record<string, string> = {
    "Content-Type": "audio/mpeg",
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, max-age=3600",
    "X-Content-Type-Options": "nosniff",
  };
  const range = request.headers.get("range")?.match(/^bytes=(\d*)-(\d*)$/);
  if (range && (range[1] || range[2])) {
    let start = range[1] ? Number(range[1]) : audio.size - Number(range[2]);
    let end = range[1] && range[2] ? Number(range[2]) : audio.size - 1;
    start = Math.max(0, start);
    end = Math.min(audio.size - 1, end);
    if (start > end || start >= audio.size) {
      return new NextResponse(null, { status: 416, headers: { "Content-Range": `bytes */${audio.size}` } });
    }
    const stream = Readable.toWeb(fs.createReadStream(audio.filePath, { start, end })) as unknown as ReadableStream;
    return new NextResponse(stream, {
      status: 206,
      headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${audio.size}`, "Content-Length": String(end - start + 1) },
    });
  }
  const stream = Readable.toWeb(fs.createReadStream(audio.filePath)) as unknown as ReadableStream;
  return new NextResponse(stream, { status: 200, headers: { ...headers, "Content-Length": String(audio.size) } });
}

/** Parent: rebuild the spoken version now. */
export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const { error } = await requireParentOwnsFolder(id);
  if (error) return error;
  queueSummaryAudio(id, { force: true });
  return NextResponse.json({ state: "pending" }, { status: 202 });
}
