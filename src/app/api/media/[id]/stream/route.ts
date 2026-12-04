import fs from "node:fs";
import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { childMayAccessOwner, getMediaById, getMediaOwnerChildId, parentMayAccessOwner } from "@/lib/db";
import { resolveMediaFilePath } from "@/lib/media-storage";

function fileStream(fullPath: string, start?: number, end?: number): ReadableStream<Uint8Array> {
  const stream =
    start === undefined ? fs.createReadStream(fullPath) : fs.createReadStream(fullPath, { start, end });
  // Readable.toWeb respects backpressure, so slow clients don't buffer the whole file in memory
  return Readable.toWeb(stream) as unknown as ReadableStream<Uint8Array>;
}

/** Parse a single "bytes=" range, including suffix ranges ("bytes=-500" = last 500 bytes). */
function parseRange(header: string, size: number): { start: number; end: number } | null {
  const match = header.trim().match(/^bytes=(\d*)-(\d*)$/);
  if (!match) return null;
  const [, rawStart, rawEnd] = match;
  if (!rawStart && !rawEnd) return null;
  let start: number;
  let end: number;
  if (!rawStart) {
    const suffix = Number(rawEnd);
    if (!Number.isInteger(suffix) || suffix <= 0) return null;
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(rawStart);
    end = rawEnd ? Math.min(Number(rawEnd), size - 1) : size - 1;
  }
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || start > end || start >= size) {
    return null;
  }
  return { start, end };
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { access, error } = await requireChildAccess(request);
  if (error) return error;

  const { id } = await context.params;
  const media = getMediaById(id);
  if (!media) {
    return NextResponse.json({ error: "ملف الشرح غير موجود" }, { status: 404 });
  }

  const mediaOwner = getMediaOwnerChildId(id);
  if (access.isParent) {
    if (!parentMayAccessOwner(mediaOwner, access.parentId)) {
      return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
    }
  } else if (!childMayAccessOwner(mediaOwner, access.childId)) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  }

  const fullPath = resolveMediaFilePath(media.file_path);
  if (!fullPath) {
    return NextResponse.json({ error: "الملف غير موجود على السيرفر" }, { status: 404 });
  }

  const fileSize = fs.statSync(fullPath).size;
  const contentType =
    media.mime_type || (media.media_type === "video" ? "video/mp4" : "audio/mpeg");
  const baseHeaders = {
    "Accept-Ranges": "bytes",
    "Content-Type": contentType,
    "Content-Disposition": "inline",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "private, max-age=3600",
  };

  const rangeHeader = request.headers.get("range");
  if (rangeHeader) {
    const range = parseRange(rangeHeader, fileSize);
    if (!range) {
      return new NextResponse(null, {
        status: 416,
        headers: { "Content-Range": `bytes */${fileSize}` },
      });
    }
    return new NextResponse(fileStream(fullPath, range.start, range.end), {
      status: 206,
      headers: {
        ...baseHeaders,
        "Content-Range": `bytes ${range.start}-${range.end}/${fileSize}`,
        "Content-Length": String(range.end - range.start + 1),
      },
    });
  }

  return new NextResponse(fileStream(fullPath), {
    status: 200,
    headers: { ...baseHeaders, "Content-Length": String(fileSize) },
  });
}
