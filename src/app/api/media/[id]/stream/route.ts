import fs from "node:fs";
import { NextResponse } from "next/server";
import { requireChildAccess } from "@/lib/auth";
import { getMediaById, getMediaOwnerChildId, getMediaOwnerParentId } from "@/lib/db";
import { resolveMediaFilePath } from "@/lib/media-storage";

function nodeStreamToWeb(stream: fs.ReadStream): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      stream.on("data", (chunk: Buffer | string) => {
        const bytes = typeof chunk === "string" ? Buffer.from(chunk) : chunk;
        controller.enqueue(new Uint8Array(bytes));
      });
      stream.on("end", () => controller.close());
      stream.on("error", (err) => controller.error(err));
    },
    cancel() {
      stream.destroy();
    },
  });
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

  if (access.isParent) {
    if (getMediaOwnerParentId(id) !== access.parentId) {
      return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
    }
  } else if (getMediaOwnerChildId(id) !== access.childId) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  }

  const fullPath = resolveMediaFilePath(media.file_path);
  if (!fullPath) {
    return NextResponse.json({ error: "الملف غير موجود على السيرفر" }, { status: 404 });
  }

  const stat = fs.statSync(fullPath);
  const fileSize = stat.size;
  const contentType =
    media.mime_type || (media.media_type === "video" ? "video/mp4" : "audio/wav");

  const rangeHeader = request.headers.get("range");
  if (rangeHeader) {
    const match = rangeHeader.match(/bytes=(\d*)-(\d*)/);
    if (!match) {
      return new NextResponse(null, {
        status: 416,
        headers: { "Content-Range": `bytes */${fileSize}` },
      });
    }

    const start = match[1] ? Number(match[1]) : 0;
    const end = match[2] ? Math.min(Number(match[2]), fileSize - 1) : fileSize - 1;

    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || start > end || end >= fileSize) {
      return new NextResponse(null, {
        status: 416,
        headers: { "Content-Range": `bytes */${fileSize}` },
      });
    }

    const chunkSize = end - start + 1;
    const stream = fs.createReadStream(fullPath, { start, end });
    return new NextResponse(nodeStreamToWeb(stream), {
      status: 206,
      headers: {
        "Content-Range": `bytes ${start}-${end}/${fileSize}`,
        "Accept-Ranges": "bytes",
        "Content-Length": String(chunkSize),
        "Content-Type": contentType,
        "Cache-Control": "private, max-age=3600",
      },
    });
  }

  const stream = fs.createReadStream(fullPath);
  return new NextResponse(nodeStreamToWeb(stream), {
    status: 200,
    headers: {
      "Accept-Ranges": "bytes",
      "Content-Length": String(fileSize),
      "Content-Type": contentType,
      "Cache-Control": "private, max-age=3600",
    },
  });
}
