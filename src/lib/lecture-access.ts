import { NextResponse } from "next/server";
import { requireFolderAccess, type ChildAccessContext } from "./auth";
import { getChildById } from "./db";
import { getLecture, type LectureRow } from "./lectures";
import { getLectureStage, resumeOrphanedLectures } from "./lecture-jobs";

export function viewerIdFor(access: ChildAccessContext): string {
  return access.isParent ? `p:${access.parentId}` : `c:${access.childId}`;
}

/** Parent-granted per-child flag. Off by default for every student. */
export function childMayUploadLectures(childId: string | null | undefined): boolean {
  if (!childId) return false;
  return Boolean(getChildById(childId)?.can_upload_lectures);
}

export function accessMayUploadLectures(access: ChildAccessContext): boolean {
  if (access.isParent) return true;
  if (access.isStudent) return childMayUploadLectures(access.childId);
  return false;
}

/** Parent can delete any lecture; a student can delete only ones they uploaded themselves. */
export function canDeleteLecture(lecture: Pick<LectureRow, "uploaded_by">, access: ChildAccessContext): boolean {
  if (access.isParent) return true;
  return Boolean(access.isStudent && access.childId && lecture.uploaded_by === access.childId);
}

/** Only the owning student and their parent may touch a lecture (401 when logged out). */
export async function requireLectureAccess(
  lectureId: string,
  request: Request
): Promise<
  | { lecture: LectureRow; access: ChildAccessContext; viewerId: string; error: null }
  | { lecture: null; access: null; viewerId: ""; error: NextResponse }
> {
  resumeOrphanedLectures();
  const lecture = getLecture(lectureId);
  if (!lecture) {
    // Don't reveal existence to logged-out callers.
    const { error } = await requireFolderAccess("__none__", request);
    if (error && error.status === 401) return { lecture: null, access: null, viewerId: "", error };
    return {
      lecture: null,
      access: null,
      viewerId: "",
      error: NextResponse.json({ error: "المحاضرة غير موجودة" }, { status: 404 }),
    };
  }
  const { access, error } = await requireFolderAccess(lecture.folder_id, request);
  if (error) return { lecture: null, access: null, viewerId: "", error };
  return { lecture, access, viewerId: viewerIdFor(access), error: null };
}

export interface PublicLecture {
  id: string;
  media_id: string;
  folder_id: string;
  folder_name?: string;
  parent_folder_name?: string | null;
  title: string;
  duration_sec: number;
  status: LectureRow["status"];
  queued: boolean;
  stage: string;
  chunks_total: number;
  chunks_done: number;
  error: string;
  retry_at: number;
  has_transcript: boolean;
  favorite: boolean;
  file_size?: number;
  position_sec?: number;
  bookmarks_count?: number;
  created_at: string;
  stream_url: string;
  uploaded_by: string;
  can_delete?: boolean;
}

export function toPublicLecture(
  l: LectureRow & { folder_name?: string; parent_folder_name?: string | null; file_size?: number },
  extra?: { position_sec?: number; bookmarks_count?: number; can_delete?: boolean }
): PublicLecture {
  const st = getLectureStage(l.id);
  let status = l.status;
  let error = l.error;
  if ((status === "processing" || status === "transcribing") && !st.active && !st.queued) {
    status = "paused";
    error = error || "توقف التفريغ مؤقتاً. اضغط «استكمال التفريغ» لإكماله من حيث توقف.";
  }
  return {
    id: l.id,
    media_id: l.media_id,
    folder_id: l.folder_id,
    folder_name: l.folder_name,
    parent_folder_name: l.parent_folder_name,
    title: l.title,
    duration_sec: Number(l.duration_sec || 0),
    status,
    queued: st.queued,
    stage: st.stage,
    chunks_total: l.chunks_total,
    chunks_done: l.chunks_done,
    error,
    retry_at: l.retry_at,
    has_transcript: l.chunks_done > 0,
    favorite: Boolean(l.favorite),
    file_size: l.file_size,
    position_sec: extra?.position_sec,
    bookmarks_count: extra?.bookmarks_count,
    created_at: l.created_at,
    stream_url: `/api/media/${l.media_id}/stream`,
    uploaded_by: l.uploaded_by || "parent",
    can_delete: extra?.can_delete,
  };
}
