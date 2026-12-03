import crypto from "node:crypto";
import path from "node:path";
import { NextResponse } from "next/server";
import { requireFolderAccess, requireParentOwnsFolder } from "@/lib/auth";
import { addLessonMedia, getMediaByFolder } from "@/lib/db";
import { saveMediaBuffer } from "@/lib/media-storage";
import type { MediaSourceOrigin, MediaType } from "@/lib/types";

const AUDIO_EXT_MIME: Record<string, string> = {
  mp3: "audio/mpeg",
  wav: "audio/wav",
  m4a: "audio/mp4",
  aac: "audio/aac",
  ogg: "audio/ogg",
  opus: "audio/ogg",
  webm: "audio/webm",
};

const VIDEO_EXT_MIME: Record<string, string> = {
  mp4: "video/mp4",
  m4v: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
};

const MAX_AUDIO_BYTES = 60 * 1024 * 1024;
const MAX_VIDEO_BYTES = 120 * 1024 * 1024;

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const folderId = (searchParams.get("folderId") || "").trim();
  if (!folderId) {
    return NextResponse.json({ media: [] });
  }

  const { error } = await requireFolderAccess(folderId, request);
  if (error) return error;

  return NextResponse.json({ media: getMediaByFolder(folderId, true) });
}

export async function POST(request: Request) {
  try {
    const contentType = request.headers.get("content-type") || "";

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const folderId = String(formData.get("folderId") || "").trim();
      const title = String(formData.get("title") || "").trim();
      const rawOrigin = String(formData.get("sourceOrigin") || "notebooklm").trim();
      const rawPage = String(formData.get("sourcePage") || "").trim();
      const file = formData.get("file");

      if (!folderId) {
        return NextResponse.json({ error: "معرف المجلد مطلوب" }, { status: 400 });
      }
      const { error } = await requireParentOwnsFolder(folderId);
      if (error) return error;

      if (!(file instanceof File) || file.size === 0) {
        return NextResponse.json({ error: "ملف الصوت أو الفيديو مطلوب" }, { status: 400 });
      }

      const ext = path.extname(file.name || "").toLowerCase().replace(/^\./, "");
      const fileMime = (file.type || "").toLowerCase();

      let mediaType: MediaType | null = null;
      let resolvedMime = "";

      if (fileMime.startsWith("video/") || ext in VIDEO_EXT_MIME) {
        mediaType = "video";
        resolvedMime = VIDEO_EXT_MIME[ext] || fileMime || "video/mp4";
        if (file.size > MAX_VIDEO_BYTES) {
          return NextResponse.json(
            { error: "حجم الفيديو يتجاوز الحد الأقصى (120 ميجابايت)" },
            { status: 400 }
          );
        }
      } else if (fileMime.startsWith("audio/") || ext in AUDIO_EXT_MIME) {
        mediaType = "audio";
        resolvedMime = AUDIO_EXT_MIME[ext] || fileMime || "audio/mpeg";
        if (file.size > MAX_AUDIO_BYTES) {
          return NextResponse.json(
            { error: "حجم الملف الصوتي يتجاوز الحد الأقصى (60 ميجابايت)" },
            { status: 400 }
          );
        }
      }

      if (!mediaType) {
        return NextResponse.json(
          { error: "صيغة غير مدعومة. ارفع ملفات صوت (MP3/WAV/M4A) أو فيديو (MP4/WebM/MOV)." },
          { status: 400 }
        );
      }

      const safeExt =
        ext || (mediaType === "video" ? "mp4" : resolvedMime.includes("wav") ? "wav" : "mp3");
      const mediaId = `med-${crypto.randomUUID().slice(0, 8)}`;
      const buf = Buffer.from(await file.arrayBuffer());
      const savedFileName = saveMediaBuffer(mediaId, safeExt, buf);

      const sourceOrigin: MediaSourceOrigin =
        rawOrigin === "upload" ? "upload" : "notebooklm";
      const parsedPage = rawPage ? Number(rawPage) : null;

      const media = addLessonMedia({
        id: mediaId,
        folder_id: folderId,
        title: title || file.name.replace(/\.[^.]+$/, "") || "شرح الدرس",
        media_type: mediaType,
        source_origin: sourceOrigin,
        mime_type: resolvedMime,
        file_path: savedFileName,
        source_page: parsedPage && Number.isInteger(parsedPage) ? parsedPage : null,
        file_size: buf.length,
      });

      return NextResponse.json({ media }, { status: 201 });
    }

    // External link (YouTube / Google Drive / URL)
    const body = (await request.json()) as {
      folder_id?: string;
      title?: string;
      media_type?: MediaType;
      external_url?: string;
      source_origin?: MediaSourceOrigin;
      source_page?: number | null;
    };

    if (!body.folder_id || !body.external_url?.trim()) {
      return NextResponse.json({ error: "المجلد والرابط مطلوبان" }, { status: 400 });
    }

    const { error } = await requireParentOwnsFolder(body.folder_id);
    if (error) return error;

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(body.external_url.trim());
    } catch {
      return NextResponse.json({ error: "الرابط غير صالح" }, { status: 400 });
    }
    if (parsedUrl.protocol !== "https:" && parsedUrl.protocol !== "http:") {
      return NextResponse.json({ error: "يجب أن يبدأ الرابط بـ http أو https" }, { status: 400 });
    }

    const mediaType: MediaType = body.media_type === "audio" ? "audio" : "video";
    const media = addLessonMedia({
      folder_id: body.folder_id,
      title: body.title?.trim() || "فيديو / رابط خارجي للدرس",
      media_type: mediaType,
      source_origin: body.source_origin || "link",
      external_url: parsedUrl.toString(),
      source_page: body.source_page ?? null,
    });

    return NextResponse.json({ media }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "تعذر حفظ ملف الشرح" },
      { status: 400 }
    );
  }
}
