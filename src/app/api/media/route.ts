import crypto from "node:crypto";
import path from "node:path";
import { NextResponse } from "next/server";
import { requireFolderAccess, requireParentOwnsFolder } from "@/lib/auth";
import { addLessonMedia, getMediaByFolder } from "@/lib/db";
import {
  detectContainer,
  finalizeTempFile,
  removeTempFile,
  streamBodyToTempFile,
  UploadTooLargeError,
  type MediaContainer,
} from "@/lib/media-storage";
import { mediaQuotaError } from "@/lib/quotas";
import type { LessonMedia, MediaSourceOrigin, MediaType } from "@/lib/types";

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

/** Containers each extension may really contain (checked against magic bytes). */
const EXT_CONTAINERS: Record<string, MediaContainer[]> = {
  mp3: ["mp3"],
  wav: ["wav"],
  m4a: ["isobmff"],
  aac: ["aac", "isobmff"],
  ogg: ["ogg"],
  opus: ["ogg"],
  webm: ["webm"],
  mp4: ["isobmff"],
  m4v: ["isobmff"],
  mov: ["isobmff"],
};

const MAX_AUDIO_BYTES = 60 * 1024 * 1024;
const MAX_VIDEO_BYTES = 120 * 1024 * 1024;

function stripPrivate(m: LessonMedia) {
  return { ...m, file_path: m.file_path ? "stored" : "" };
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const folderId = (searchParams.get("folderId") || "").trim();
  if (!folderId) {
    return NextResponse.json({ media: [] });
  }

  const { error } = await requireFolderAccess(folderId, request);
  if (error) return error;

  return NextResponse.json({ media: getMediaByFolder(folderId, true).map(stripPrivate) });
}

async function handleFileUpload(request: Request) {
  const { searchParams } = new URL(request.url);
  const folderId = (searchParams.get("folderId") || "").trim();
  const title = (searchParams.get("title") || "").trim().slice(0, 200);
  const rawOrigin = (searchParams.get("sourceOrigin") || "notebooklm").trim();
  const rawPage = (searchParams.get("sourcePage") || "").trim();
  const originalName = (searchParams.get("filename") || "").trim().slice(0, 255);

  if (!folderId) {
    return NextResponse.json({ error: "معرف المجلد مطلوب" }, { status: 400 });
  }
  const { parent, error } = await requireParentOwnsFolder(folderId);
  if (error || !parent) return error!;

  const contentLength = Number(request.headers.get("content-length") || "");
  if (!Number.isFinite(contentLength) || contentLength <= 0 || !request.body) {
    return NextResponse.json(
      { error: "ملف الصوت أو الفيديو مطلوب (تعذر تحديد حجم الملف)" },
      { status: 411 }
    );
  }

  const ext = path.extname(originalName).toLowerCase().replace(/^\./, "");
  const fileMime = (request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();

  let mediaType: MediaType | null = null;
  if (ext === "webm") {
    mediaType = fileMime.startsWith("audio/") ? "audio" : "video";
  } else if (ext in VIDEO_EXT_MIME) {
    mediaType = "video";
  } else if (ext in AUDIO_EXT_MIME) {
    mediaType = "audio";
  }
  if (!mediaType) {
    return NextResponse.json(
      { error: "صيغة غير مدعومة. ارفع ملفات صوت (MP3/WAV/M4A/OGG) أو فيديو (MP4/WebM/MOV)." },
      { status: 400 }
    );
  }

  const maxBytes = mediaType === "video" ? MAX_VIDEO_BYTES : MAX_AUDIO_BYTES;
  if (contentLength > maxBytes) {
    return NextResponse.json(
      {
        error:
          mediaType === "video"
            ? "حجم الفيديو يتجاوز الحد الأقصى (120 ميجابايت)"
            : "حجم الملف الصوتي يتجاوز الحد الأقصى (60 ميجابايت)",
      },
      { status: 413 }
    );
  }

  const quotaErr = mediaQuotaError(parent, contentLength);
  if (quotaErr) {
    return NextResponse.json({ error: quotaErr }, { status: 413 });
  }

  const mediaId = `med-${crypto.randomUUID()}`;
  let upload: Awaited<ReturnType<typeof streamBodyToTempFile>>;
  try {
    upload = await streamBodyToTempFile(request.body, mediaId, ext, maxBytes);
  } catch (err) {
    if (err instanceof UploadTooLargeError) {
      return NextResponse.json({ error: "حجم الملف أكبر من الحد المسموح" }, { status: 413 });
    }
    return NextResponse.json({ error: "انقطع رفع الملف، حاول مرة أخرى" }, { status: 400 });
  }

  const container = detectContainer(upload.head);
  if (!container || !EXT_CONTAINERS[ext]?.includes(container)) {
    removeTempFile(upload.tempPath);
    return NextResponse.json(
      { error: "محتوى الملف لا يطابق صيغة صوت أو فيديو صحيحة. تأكد من الملف وحاول مرة أخرى." },
      { status: 400 }
    );
  }

  try {
    finalizeTempFile(upload.tempPath, upload.finalName);
  } catch {
    removeTempFile(upload.tempPath);
    return NextResponse.json({ error: "تعذر حفظ الملف على السيرفر" }, { status: 500 });
  }

  const resolvedMime =
    mediaType === "video" ? VIDEO_EXT_MIME[ext] || "video/mp4" : AUDIO_EXT_MIME[ext] || "audio/mpeg";
  const sourceOrigin: MediaSourceOrigin = rawOrigin === "upload" ? "upload" : "notebooklm";
  const parsedPage = rawPage ? Number(rawPage) : null;

  const media = addLessonMedia({
    id: mediaId,
    folder_id: folderId,
    title: title || originalName.replace(/\.[^.]+$/, "") || "شرح الدرس",
    media_type: mediaType,
    source_origin: sourceOrigin,
    mime_type: resolvedMime,
    file_path: upload.finalName,
    source_page: parsedPage && Number.isInteger(parsedPage) && parsedPage > 0 ? parsedPage : null,
    file_size: upload.bytes,
  });

  return NextResponse.json({ media: stripPrivate(media) }, { status: 201 });
}

export async function POST(request: Request) {
  try {
    const contentType = (request.headers.get("content-type") || "").toLowerCase();

    if (contentType.includes("multipart/form-data")) {
      return NextResponse.json(
        { error: "طريقة الرفع القديمة لم تعد مدعومة. حدّث الصفحة وحاول مرة أخرى." },
        { status: 415 }
      );
    }

    if (!contentType.includes("application/json")) {
      return await handleFileUpload(request);
    }

    // External link (YouTube / Google Drive / URL)
    const body = (await request.json()) as {
      folder_id?: string;
      title?: string;
      media_type?: MediaType;
      external_url?: string;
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
    const page = Number(body.source_page);
    const media = addLessonMedia({
      folder_id: body.folder_id,
      title: body.title?.trim().slice(0, 200) || "فيديو / رابط خارجي للدرس",
      media_type: mediaType,
      source_origin: "link",
      external_url: parsedUrl.toString(),
      source_page: Number.isInteger(page) && page > 0 ? page : null,
    });

    return NextResponse.json({ media: stripPrivate(media) }, { status: 201 });
  } catch (err) {
    console.error("media POST error:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "تعذر حفظ ملف الشرح" }, { status: 400 });
  }
}
