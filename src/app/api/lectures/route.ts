import crypto from "node:crypto";
import path from "node:path";
import { NextResponse } from "next/server";
import { requireChildAccess, requireFolderAccess } from "@/lib/auth";
import { addLessonMedia, getChildOwnerParentId, getFolderOwnerChildId, getParentById } from "@/lib/db";
import { accessMayUploadLectures, canDeleteLecture, toPublicLecture, viewerIdFor } from "@/lib/lecture-access";
import { enqueueLecture, resumeOrphanedLectures } from "@/lib/lecture-jobs";
import {
  countBookmarksForViewer,
  createLecture,
  getPositionsForViewer,
  listLecturesForChild,
  listLecturesForFolderTree,
} from "@/lib/lectures";
import {
  detectContainer,
  finalizeTempFile,
  removeTempFile,
  streamBodyToTempFile,
  UploadTooLargeError,
  type MediaContainer,
} from "@/lib/media-storage";
import { mediaQuotaError } from "@/lib/quotas";
import { allowRequest } from "@/lib/rate-limit";

export const runtime = "nodejs";

/** Under nginx client_max_body_size (130m). */
const MAX_LECTURE_BYTES = 125 * 1024 * 1024;

const EXT_MIME: Record<string, string> = {
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  wav: "audio/wav",
  ogg: "audio/ogg",
  opus: "audio/ogg",
  webm: "audio/webm",
  aac: "audio/aac",
};

const EXT_CONTAINERS: Record<string, MediaContainer[]> = {
  mp3: ["mp3"],
  m4a: ["isobmff"],
  wav: ["wav"],
  ogg: ["ogg"],
  opus: ["ogg"],
  webm: ["webm"],
  aac: ["aac", "isobmff"],
};

export async function GET(request: Request) {
  resumeOrphanedLectures();
  const { searchParams } = new URL(request.url);
  const folderId = (searchParams.get("folderId") || "").trim();

  let access;
  let rows;
  if (folderId) {
    const res = await requireFolderAccess(folderId, request);
    if (res.error) return res.error;
    access = res.access;
    rows = listLecturesForFolderTree(folderId);
  } else {
    const res = await requireChildAccess(request);
    if (res.error) return res.error;
    access = res.access;
    rows = listLecturesForChild(res.access.childId!);
  }
  const viewerId = viewerIdFor(access);
  const positions = getPositionsForViewer(viewerId);
  const bookmarks = countBookmarksForViewer(viewerId);
  return NextResponse.json({
    lectures: rows.map((l) =>
      toPublicLecture(l, {
        position_sec: positions[l.id] || 0,
        bookmarks_count: bookmarks[l.id] || 0,
        can_delete: canDeleteLecture(l, access),
      })
    ),
    canUpload: accessMayUploadLectures(access),
  });
}

/** Raw-body upload: POST /api/lectures?folderId=..&filename=..&title=..
 *  Parent always; student only when their parent enabled «يقدر يرفع محاضرات صوتية».
 *  Counts against the parent's media quota.
 */
export async function POST(request: Request) {
  const { searchParams } = new URL(request.url);
  const folderId = (searchParams.get("folderId") || "").trim();
  const originalName = (searchParams.get("filename") || "").trim().slice(0, 255);
  const title = (searchParams.get("title") || "").trim().slice(0, 200);
  if (!folderId) return NextResponse.json({ error: "معرف المجلد مطلوب" }, { status: 400 });

  const { access, error } = await requireFolderAccess(folderId, request);
  if (error) return error;
  if (!accessMayUploadLectures(access)) {
    return NextResponse.json(
      { error: "مش مسموح ليك ترفع محاضرات. اطلب من ولي الأمر يفتح لك الصلاحية." },
      { status: 403 }
    );
  }
  if (!getFolderOwnerChildId(folderId)) return NextResponse.json({ error: "المجلد غير موجود" }, { status: 404 });
  // Recordings stay private to the child who is active, even inside a shared grade book.
  const childId = access.childId!;
  const parentId = access.isParent ? access.parentId : getChildOwnerParentId(childId);
  const parent = parentId ? getParentById(parentId) : null;
  if (!parent) return NextResponse.json({ error: "غير مصرح" }, { status: 401 });
  const throttleKey = access.isStudent ? access.childId! : parent.id;
  if (!allowRequest(`lecture-upload:${throttleKey}`, 15, 60 * 60 * 1000)) {
    return NextResponse.json(
      { error: "رفعت محاضرات كتير في وقت قصير. استنى شوية وحاول تاني." },
      { status: 429 }
    );
  }

  const ext = path.extname(originalName).toLowerCase().replace(/^\./, "");
  if (!(ext in EXT_MIME)) {
    return NextResponse.json(
      { error: "صيغة غير مدعومة. ارفع ملف صوت MP3 أو M4A أو WAV أو OGG أو OPUS أو WEBM أو AAC." },
      { status: 400 }
    );
  }
  const contentLength = Number(request.headers.get("content-length") || "");
  if (!Number.isFinite(contentLength) || contentLength <= 0 || !request.body) {
    return NextResponse.json({ error: "ملف المحاضرة مطلوب (تعذر تحديد حجم الملف)" }, { status: 411 });
  }
  if (contentLength > MAX_LECTURE_BYTES) {
    return NextResponse.json({ error: "حجم الملف يتجاوز الحد الأقصى (125 ميجابايت)" }, { status: 413 });
  }
  const quotaErr = mediaQuotaError(parent, contentLength);
  if (quotaErr) return NextResponse.json({ error: quotaErr }, { status: 413 });

  const mediaId = `med-${crypto.randomUUID()}`;
  let upload: Awaited<ReturnType<typeof streamBodyToTempFile>>;
  try {
    upload = await streamBodyToTempFile(request.body, `${mediaId}-orig`, ext, MAX_LECTURE_BYTES);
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
      { error: "محتوى الملف لا يطابق صيغة صوت صحيحة. تأكد من الملف وحاول مرة أخرى." },
      { status: 400 }
    );
  }
  try {
    finalizeTempFile(upload.tempPath, upload.finalName);
  } catch {
    removeTempFile(upload.tempPath);
    return NextResponse.json({ error: "تعذر حفظ الملف على السيرفر" }, { status: 500 });
  }

  const finalTitle = title || originalName.replace(/\.[^.]+$/, "") || "محاضرة صوتية";
  addLessonMedia({
    id: mediaId,
    folder_id: folderId,
    title: finalTitle,
    media_type: "audio",
    source_origin: "lecture",
    mime_type: EXT_MIME[ext],
    file_path: upload.finalName,
    file_size: upload.bytes,
  });
  const lecture = createLecture({
    mediaId,
    folderId,
    childId,
    title: finalTitle,
    originalName,
    origFile: upload.finalName,
    uploadedBy: access.isParent ? "parent" : access.childId!,
  });
  enqueueLecture(lecture.id);
  return NextResponse.json({ lecture: toPublicLecture(lecture) }, { status: 201 });
}
