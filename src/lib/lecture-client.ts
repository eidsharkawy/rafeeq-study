import type { PublicLecture } from "./lecture-access";

export type { PublicLecture };

export interface LectureSegmentDto {
  start: number;
  text: string;
}

export interface LectureBookmarkDto {
  id: string;
  position_sec: number;
  note: string;
  created_at: string;
}

export const LECTURE_ACCEPT = ".mp3,.m4a,.wav,.ogg,.opus,.webm,.aac,audio/*";
export const LECTURE_MAX_BYTES = 125 * 1024 * 1024;
export const LECTURE_SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2];

export function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

export function formatDuration(sec: number): string {
  const s = Math.round(Number(sec) || 0);
  if (s <= 0) return "";
  const h = Math.floor(s / 3600);
  const m = Math.round((s % 3600) / 60);
  if (h > 0) return `${h} س ${m} د`;
  return m > 0 ? `${m} دقيقة` : `${s} ثانية`;
}

export function isLectureWorking(l: PublicLecture): boolean {
  return l.status === "processing" || l.status === "transcribing";
}

export function lectureStatusText(l: PublicLecture): string {
  if (l.status === "done") return "التفريغ جاهز";
  if (l.status === "processing") return l.queued ? "في الدور للتجهيز" : "بنجهّز الملف الصوتي";
  if (l.status === "transcribing") {
    if (l.queued) return "في الدور للتفريغ";
    return l.chunks_total > 0 ? `بيتفرّغ ${l.chunks_done} من ${l.chunks_total}` : "بيتفرّغ";
  }
  if (l.status === "paused") return "التفريغ متوقف مؤقتاً";
  return "حصل خطأ في التفريغ";
}

export function lectureProgressPct(l: PublicLecture): number {
  if (l.status === "done") return 100;
  if (!l.chunks_total) return l.status === "processing" ? 3 : 0;
  return Math.round((l.chunks_done / l.chunks_total) * 100);
}

/** Raw-body upload with progress (the server streams it to disk). */
export function uploadLecture(
  file: File,
  folderId: string,
  title: string,
  onProgress: (pct: number) => void
): Promise<PublicLecture> {
  const params = new URLSearchParams({ folderId, filename: file.name, title });
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `/api/lectures?${params.toString()}`);
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) onProgress(Math.round((ev.loaded / ev.total) * 100));
    };
    xhr.onload = () => {
      let data: { error?: string; lecture?: PublicLecture } = {};
      try {
        data = JSON.parse(xhr.responseText || "{}");
      } catch {
        data = { error: xhr.status === 413 ? "حجم الملف أكبر من المسموح على السيرفر." : `خطأ غير متوقع (${xhr.status})` };
      }
      if (xhr.status >= 200 && xhr.status < 300 && data.lecture) resolve(data.lecture);
      else reject(new Error(data.error || "تعذر رفع المحاضرة"));
    };
    xhr.onerror = () => reject(new Error("انقطع الاتصال أثناء رفع الملف"));
    xhr.send(file);
  });
}

export async function resumeLecture(id: string): Promise<void> {
  const res = await fetch(`/api/lectures/${id}/transcribe`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  if (!res.ok) {
    const j = await res.json().catch(() => ({}));
    throw new Error(j.error || "تعذر استكمال التفريغ");
  }
}
