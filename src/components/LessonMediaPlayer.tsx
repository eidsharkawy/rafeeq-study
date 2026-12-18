"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileAudio,
  FileVideo,
  Headphones,
  Link2,
  Loader2,
  Mic,
  Trash2,
  Upload,
  Video,
} from "lucide-react";
import type { LessonMedia } from "@/lib/types";

const YT_ID_RE = /^[A-Za-z0-9_-]{11}$/;

function ytEmbed(id: string | null | undefined): string | null {
  return id && YT_ID_RE.test(id) ? `https://www.youtube-nocookie.com/embed/${id}` : null;
}

async function readJsonSafe(res: Response): Promise<{ error?: string; [k: string]: unknown }> {
  try {
    return await res.json();
  } catch {
    if (res.status === 413) {
      return { error: "حجم الملف أكبر من الحد المسموح على السيرفر." };
    }
    return { error: `حدث خطأ غير متوقع (${res.status})` };
  }
}

function extractYouTubeEmbedUrl(url: string): string | null {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, "");
    if (host === "youtu.be") {
      const id = u.pathname.replace(/^\//, "").split("/")[0];
      return ytEmbed(id);
    }
    if (host === "youtube.com" || host === "m.youtube.com") {
      if (u.pathname === "/watch") {
        const id = u.searchParams.get("v");
        return ytEmbed(id);
      }
      if (u.pathname.startsWith("/shorts/") || u.pathname.startsWith("/embed/")) {
        const id = u.pathname.split("/")[2];
        return ytEmbed(id);
      }
    }
  } catch {
    return null;
  }
  return null;
}

function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

const VIDEO_STAGES: Array<{ key: string; label: string }> = [
  { key: "script", label: "كتابة الشرح" },
  { key: "audio", label: "تسجيل الصوت" },
  { key: "slides", label: "تجهيز الشرايح" },
  { key: "compose", label: "تركيب الفيديو" },
];

function videoStageIndex(stage: string | null): number {
  if (stage === "saving") return VIDEO_STAGES.length;
  const base = (stage || "").split(":")[0];
  const i = VIDEO_STAGES.findIndex((s) => s.key === base);
  return i < 0 ? 0 : i;
}

const ORIGIN_LABELS: Record<string, { label: string; cls: string }> = {
  ai_podcast: { label: "بودكاست AI", cls: "bg-[#146B5E] text-[#FFFDF9]" },
  ai_video: { label: "فيديو شرح AI", cls: "bg-[#7A4FB5] text-[#FFFDF9]" },
  notebooklm: { label: "NotebookLM", cls: "bg-[#2457A7] text-[#FFFDF9]" },
  upload: { label: "ملف مرفوع", cls: "bg-[#C44A20] text-[#FFFDF9]" },
  link: { label: "رابط خارجي", cls: "bg-[#9A6B16] text-[#FFFDF9]" },
};

export function LessonMediaPlayer({
  folderId,
  media,
  selectedPages = [],
  canManage = false,
  onMediaChanged,
}: {
  folderId: string;
  media: LessonMedia[];
  selectedPages?: number[];
  canManage?: boolean;
  onMediaChanged?: () => void;
}) {
  const [aiStyle, setAiStyle] = useState<"podcast" | "teacher">("podcast");
  const [generatingAi, setGeneratingAi] = useState(false);
  const [generatingVideo, setGeneratingVideo] = useState(false);
  const [videoStage, setVideoStage] = useState<string | null>(null);
  const [showUploadBox, setShowUploadBox] = useState(false);
  const [uploadMode, setUploadMode] = useState<"file" | "link">("file");
  const [title, setTitle] = useState("");
  const [sourceOrigin, setSourceOrigin] = useState<"notebooklm" | "upload">("notebooklm");
  const [sourcePage, setSourcePage] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [externalUrl, setExternalUrl] = useState("");
  const [externalType, setExternalType] = useState<"video" | "audio">("video");
  const [uploading, setUploading] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [openTranscripts, setOpenTranscripts] = useState<Record<string, boolean>>({});
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [usage, setUsage] = useState<{ usedBytes: number; quotaBytes: number } | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);

  const loadUsage = useCallback(async () => {
    if (!canManage) return;
    try {
      const res = await fetch("/api/media/usage", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setUsage({ usedBytes: Number(data.usedBytes || 0), quotaBytes: Number(data.quotaBytes || 0) });
      }
    } catch {
      // ignore
    }
  }, [canManage]);

  useEffect(() => {
    if (!canManage) return;
    let alive = true;
    fetch("/api/media/usage", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (alive && data) {
          setUsage({ usedBytes: Number(data.usedBytes || 0), quotaBytes: Number(data.quotaBytes || 0) });
        }
      })
      .catch(() => {
        // ignore
      });
    return () => {
      alive = false;
    };
  }, [canManage, media.length]);

  if (media.length === 0 && !canManage) {
    return null;
  }

  const handleGenerateAiAudio = async () => {
    if (!canManage || generatingAi) return;
    setGeneratingAi(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      const res = await fetch("/api/ai/generate-audio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          folderId,
          pages: selectedPages.length > 0 ? selectedPages : undefined,
          style: aiStyle,
        }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok || typeof data.jobId !== "string") {
        throw new Error(data.error || "تعذر توليد الشرح الصوتي");
      }
      setStatusMsg("جاري توليد الشرح الصوتي... قد يستغرق ذلك دقيقة أو دقيقتين.");

      const jobId = data.jobId;
      const startedAt = Date.now();
      // Poll the background job until it finishes (max ~8 minutes)
      while (Date.now() - startedAt < 8 * 60 * 1000) {
        await new Promise((r) => setTimeout(r, 3000));
        const pollRes = await fetch(`/api/ai/generate-audio?jobId=${encodeURIComponent(jobId)}`, {
          cache: "no-store",
        });
        const poll = await readJsonSafe(pollRes);
        if (!pollRes.ok) throw new Error(poll.error || "انقطعت عملية التوليد. حاول مرة أخرى.");
        if (poll.status === "done") {
          setStatusMsg("تم توليد وحفظ الشرح الصوتي بنجاح!");
          onMediaChanged?.();
          return;
        }
        if (poll.status === "error") {
          throw new Error(poll.error || "تعذر توليد الشرح الصوتي");
        }
      }
      throw new Error("استغرق التوليد وقتاً طويلاً. حدّث الصفحة بعد قليل للتحقق.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "تعذر توليد الشرح الصوتي");
    } finally {
      setGeneratingAi(false);
    }
  };

  const handleGenerateVideo = async () => {
    if (!canManage || generatingVideo) return;
    setGeneratingVideo(true);
    setVideoStage("script");
    setErrorMsg("");
    setStatusMsg("");
    try {
      const res = await fetch("/api/ai/generate-video", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          folderId,
          pages: selectedPages.length > 0 ? selectedPages : undefined,
        }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok || typeof data.jobId !== "string") {
        throw new Error(data.error || "تعذر تجهيز فيديو الشرح");
      }
      if (typeof data.stage === "string") setVideoStage(data.stage);
      const jobId = data.jobId;
      const startedAt = Date.now();
      while (Date.now() - startedAt < 14 * 60 * 1000) {
        await new Promise((r) => setTimeout(r, 3000));
        const pollRes = await fetch(`/api/ai/generate-video?jobId=${encodeURIComponent(jobId)}`, {
          cache: "no-store",
        });
        const poll = await readJsonSafe(pollRes);
        if (!pollRes.ok) throw new Error(poll.error || "انقطعت عملية التوليد. حاول مرة أخرى.");
        if (typeof poll.stage === "string") setVideoStage(poll.stage);
        if (poll.status === "done") {
          setStatusMsg("تم تجهيز فيديو الشرح وحفظه في الدرس!");
          onMediaChanged?.();
          loadUsage();
          return;
        }
        if (poll.status === "error") throw new Error(poll.error || "تعذر تجهيز فيديو الشرح");
      }
      throw new Error("استغرق تجهيز الفيديو وقتاً طويلاً. حدّث الصفحة بعد قليل للتحقق.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "تعذر تجهيز فيديو الشرح");
    } finally {
      setGeneratingVideo(false);
      setVideoStage(null);
    }
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setUploading(true);
    setErrorMsg("");
    setStatusMsg("");

    try {
      if (uploadMode === "file") {
        if (!file) throw new Error("اختر ملف صوت أو فيديو أولاً");
        const isVideo = file.type.startsWith("video/") || /\.(mp4|m4v|mov)$/i.test(file.name);
        const maxBytes = (isVideo ? 120 : 60) * 1024 * 1024;
        if (file.size > maxBytes) {
          throw new Error(isVideo ? "حجم الفيديو يتجاوز الحد الأقصى (120 ميجابايت)" : "حجم الملف الصوتي يتجاوز الحد الأقصى (60 ميجابايت)");
        }
        if (usage && usage.usedBytes + file.size > usage.quotaBytes) {
          throw new Error("المساحة المتاحة لحسابك لا تكفي لهذا الملف. احذف بعض ملفات الشرح القديمة أولاً.");
        }
        const params = new URLSearchParams({
          folderId,
          title: title.trim() || file.name.replace(/\.[^.]+$/, ""),
          sourceOrigin,
          filename: file.name,
        });
        if (sourcePage.trim()) {
          params.set("sourcePage", sourcePage.trim());
        } else if (selectedPages.length === 1 && selectedPages[0] > 0) {
          params.set("sourcePage", String(selectedPages[0]));
        }

        // Raw body upload (streamed to disk on the server) with progress reporting
        const result = await new Promise<{ status: number; data: { error?: string } }>((resolve, reject) => {
          const xhr = new XMLHttpRequest();
          xhr.open("POST", `/api/media?${params.toString()}`);
          xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
          xhr.upload.onprogress = (ev) => {
            if (ev.lengthComputable) setUploadProgress(Math.round((ev.loaded / ev.total) * 100));
          };
          xhr.onload = () => {
            let data: { error?: string } = {};
            try {
              data = JSON.parse(xhr.responseText || "{}");
            } catch {
              data = {
                error:
                  xhr.status === 413
                    ? "حجم الملف أكبر من الحد المسموح على السيرفر."
                    : `حدث خطأ غير متوقع (${xhr.status})`,
              };
            }
            resolve({ status: xhr.status, data });
          };
          xhr.onerror = () => reject(new Error("انقطع الاتصال أثناء رفع الملف"));
          xhr.send(file);
        });
        setUploadProgress(null);
        if (result.status < 200 || result.status >= 300) {
          throw new Error(result.data.error || "تعذر رفع الملف");
        }
      } else {
        if (!externalUrl.trim()) throw new Error("أدخل الرابط أولاً");
        const pageVal = sourcePage.trim()
          ? Number(sourcePage.trim())
          : selectedPages.length === 1 && selectedPages[0] > 0
            ? selectedPages[0]
            : null;
        const res = await fetch("/api/media", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            folder_id: folderId,
            title: title.trim() || "شرح فيديو / صوت للدرس",
            media_type: externalType,
            source_origin: "link",
            external_url: externalUrl.trim(),
            source_page: pageVal,
          }),
        });
        const data = await readJsonSafe(res);
        if (!res.ok) throw new Error(data.error || "تعذر حفظ الرابط");
      }

      setTitle("");
      setFile(null);
      setExternalUrl("");
      setSourcePage("");
      setShowUploadBox(false);
      setStatusMsg("تمت إضافة الشرح إلى الدرس بنجاح!");
      onMediaChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "حدث خطأ أثناء الحفظ");
    } finally {
      setUploadProgress(null);
      setUploading(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("هل تريد حذف هذا الشرح الصوتي/المرئي؟")) return;
    setDeletingId(id);
    setErrorMsg("");
    try {
      const res = await fetch(`/api/media/${id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await readJsonSafe(res);
        throw new Error(data.error || "تعذر الحذف");
      }
      onMediaChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "تعذر الحذف");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <section className="mb-8 tactile-card rounded-3xl p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg sm:text-xl font-extrabold text-[#1F242B] flex items-center gap-2">
            <Headphones className="w-5 h-5 text-[#2457A7]" />
            <span>الشرح الصوتي والفيديو للدرس</span>
            {media.length > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-[#2457A7]/12 text-[#2457A7] text-xs font-extrabold">
                {media.length}
              </span>
            )}
          </h2>
          <p className="text-xs text-[#5C6370] mt-0.5">
            استمع لبودكاست شرح الدرس أو شاهد فيديوهات وملفات NotebookLM قبل حل الأسئلة
          </p>
        </div>

        {canManage && (
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={aiStyle}
              onChange={(e) => setAiStyle(e.target.value as "podcast" | "teacher")}
              disabled={generatingAi}
              className="px-2.5 py-2 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] text-xs font-bold text-[#1F242B]"
            >
              <option value="podcast">بودكاست حواري (معلم + طالب)</option>
              <option value="teacher">شرح معلم مبسّط</option>
            </select>

            <button
              type="button"
              disabled={generatingAi}
              onClick={handleGenerateAiAudio}
              className="tactile-btn tactile-btn-teal px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {generatingAi ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Mic className="w-3.5 h-3.5" />
              )}
              <span>{generatingAi ? "جاري توليد البودكاست..." : "توليد بودكاست AI للدرس"}</span>
            </button>

            <button
              type="button"
              disabled={generatingVideo}
              onClick={handleGenerateVideo}
              title="فيديو شرائح مع شرح صوتي مسجّل لكل شريحة، يُحفظ في الدرس (2-5 دقائق)"
              className="tactile-btn px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 bg-[#7A4FB5] text-[#FFFDF9]"
            >
              {generatingVideo ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Video className="w-3.5 h-3.5" />
              )}
              <span>{generatingVideo ? "جاري تجهيز الفيديو..." : "اعمل فيديو شرح"}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowUploadBox((v) => !v)}
              className="tactile-btn tactile-btn-primary px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>رفع صوت/فيديو (NotebookLM)</span>
            </button>
          </div>
        )}
      </div>

      {canManage && usage && usage.quotaBytes > 0 && (
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px] font-bold text-[#5C6370]">
            <span>مساحة ملفات الشرح المستخدمة</span>
            <span dir="ltr">
              {formatFileSize(usage.usedBytes) || "0 KB"} / {formatFileSize(usage.quotaBytes)}
            </span>
          </div>
          <div className="h-2 rounded-full bg-[#F2EADB] overflow-hidden">
            <div
              className={`h-full rounded-full ${
                usage.usedBytes / usage.quotaBytes > 0.9 ? "bg-[#C93B3B]" : "bg-[#146B5E]"
              }`}
              style={{ width: `${Math.min(100, (usage.usedBytes / usage.quotaBytes) * 100)}%` }}
            />
          </div>
        </div>
      )}

      {canManage && generatingVideo && (
        <div className="p-3 rounded-2xl bg-[#7A4FB5]/8 border border-[#7A4FB5]/25 space-y-2" aria-live="polite">
          <p className="text-xs font-extrabold text-[#7A4FB5]">
            جاري تجهيز فيديو الشرح... يستغرق عادة 2 إلى 5 دقائق، ويمكنك متابعة المذاكرة في هذه الأثناء.
          </p>
          <ol className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            {VIDEO_STAGES.map((st, i) => {
              const current = videoStageIndex(videoStage);
              const state = i < current ? "done" : i === current ? "active" : "todo";
              return (
                <li
                  key={st.key}
                  className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold inline-flex items-center gap-1.5 ${
                    state === "done"
                      ? "bg-[#146B5E] text-[#FFFDF9]"
                      : state === "active"
                        ? "bg-[#7A4FB5] text-[#FFFDF9]"
                        : "bg-[#FFFDF9] border border-[#E4D9C8] text-[#5C6370]"
                  }`}
                >
                  {state === "active" ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <span>{state === "done" ? "✓" : i + 1}</span>
                  )}
                  <span>
                    {st.label}
                    {state === "active" && st.key === "audio" && videoStage?.includes(":")
                      ? ` (${videoStage.split(":")[1].replace("/", " من ")})`
                      : ""}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      )}

      {statusMsg && (
        <div className="p-3 rounded-2xl bg-[#146B5E]/10 border border-[#146B5E]/30 text-xs font-bold text-[#146B5E]">
          {statusMsg}
        </div>
      )}

      {errorMsg && (
        <div className="p-3 rounded-2xl bg-[#C93B3B]/10 border border-[#C93B3B]/30 text-xs font-bold text-[#C93B3B]">
          {errorMsg}
        </div>
      )}

      {canManage && showUploadBox && (
        <form
          onSubmit={handleUploadSubmit}
          className="p-4 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] space-y-3"
        >
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setUploadMode("file")}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 ${
                uploadMode === "file"
                  ? "bg-[#1F242B] text-[#FFFDF9]"
                  : "bg-[#FFFDF9] border border-[#E4D9C8] text-[#5C6370]"
              }`}
            >
              <Upload className="w-3.5 h-3.5" />
              <span>رفع ملف (MP3 / WAV / MP4)</span>
            </button>
            <button
              type="button"
              onClick={() => setUploadMode("link")}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 ${
                uploadMode === "link"
                  ? "bg-[#1F242B] text-[#FFFDF9]"
                  : "bg-[#FFFDF9] border border-[#E4D9C8] text-[#5C6370]"
              }`}
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>إضافة رابط YouTube / خارجي</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="عنوان الشرح (مثال: ملخص البوصلة من NotebookLM)"
              className="sm:col-span-2 px-3.5 py-2 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] text-xs sm:text-sm font-bold outline-none focus:border-[#2457A7]"
            />
            <input
              type="number"
              min={1}
              max={5000}
              value={sourcePage}
              onChange={(e) => setSourcePage(e.target.value)}
              placeholder="رقم الصفحة (اختياري)"
              className="px-3.5 py-2 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] text-xs font-bold outline-none focus:border-[#2457A7]"
            />
          </div>

          {uploadMode === "file" ? (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-center">
              <input
                type="file"
                accept="audio/*,video/*,.mp3,.wav,.m4a,.mp4,.webm,.mov"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                className="sm:col-span-2 text-xs font-bold text-[#1F242B] file:ml-3 file:px-3 file:py-1.5 file:rounded-xl file:border-0 file:bg-[#2457A7] file:text-[#FFFDF9] file:font-bold file:cursor-pointer"
              />
              <select
                value={sourceOrigin}
                onChange={(e) => setSourceOrigin(e.target.value as "notebooklm" | "upload")}
                className="px-3 py-2 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] text-xs font-bold"
              >
                <option value="notebooklm">مصدر: NotebookLM</option>
                <option value="upload">مصدر: تسجيل / ملف عام</option>
              </select>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                type="url"
                dir="ltr"
                required
                value={externalUrl}
                onChange={(e) => setExternalUrl(e.target.value)}
                placeholder="https://youtube.com/watch?v=..."
                className="sm:col-span-2 px-3.5 py-2 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] text-xs font-mono outline-none focus:border-[#2457A7]"
              />
              <select
                value={externalType}
                onChange={(e) => setExternalType(e.target.value as "video" | "audio")}
                className="px-3 py-2 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] text-xs font-bold"
              >
                <option value="video">نوع الرابط: فيديو</option>
                <option value="audio">نوع الرابط: صوت</option>
              </select>
            </div>
          )}

          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={uploading}
              className="tactile-btn tactile-btn-teal px-4 py-2 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {uploading
                ? uploadProgress !== null
                  ? `جاري الرفع... ${uploadProgress}%`
                  : "جاري الحفظ..."
                : "حفظ الشرح"}
            </button>
            <button
              type="button"
              onClick={() => setShowUploadBox(false)}
              className="tactile-btn tactile-btn-soft px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
            >
              إلغاء
            </button>
          </div>
        </form>
      )}

      {media.length === 0 ? (
        <div className="p-4 rounded-2xl bg-[#FAF6EE] border border-dashed border-[#D9CEBC] text-xs font-semibold text-[#5C6370] text-center">
          لا توجد ملفات شرح صوتي أو فيديو في هذا المجلد بعد. يمكنك توليد بودكاست AI فوري أو رفع ملف صوت/فيديو من NotebookLM.
        </div>
      ) : (
        <div className="space-y-3">
          {media.map((m) => {
            const originMeta = ORIGIN_LABELS[m.source_origin] || ORIGIN_LABELS.upload;
            const streamSrc = `/api/media/${m.id}/stream`;
            const ytEmbed = m.external_url ? extractYouTubeEmbedUrl(m.external_url) : null;
            const isTranscriptOpen = Boolean(openTranscripts[m.id]);

            return (
              <div
                key={m.id}
                className="p-4 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    {m.media_type === "video" ? (
                      <FileVideo className="w-4 h-4 text-[#C44A20] shrink-0" />
                    ) : (
                      <FileAudio className="w-4 h-4 text-[#146B5E] shrink-0" />
                    )}
                    <span className="font-extrabold text-sm sm:text-base text-[#1F242B]">
                      {m.title}
                    </span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${originMeta.cls}`}>
                      {originMeta.label}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-[#F2EADB] text-[#5C6370] text-[10px] font-bold inline-flex items-center gap-1">
                      {m.media_type === "video" ? (
                        <>
                          <Video className="w-3 h-3" />
                          <span>فيديو</span>
                        </>
                      ) : (
                        <>
                          <Headphones className="w-3 h-3" />
                          <span>صوت</span>
                        </>
                      )}
                    </span>
                    {m.source_page != null && (
                      <span className="px-2 py-0.5 rounded-full bg-[#2457A7]/10 text-[#2457A7] text-[10px] font-extrabold">
                        ص {m.source_page}
                      </span>
                    )}
                    {m.file_size > 0 && (
                      <span className="text-[10px] font-bold text-[#5C6370]">
                        {formatFileSize(m.file_size)}
                      </span>
                    )}
                  </div>

                  {canManage && (
                    <button
                      type="button"
                      disabled={deletingId === m.id}
                      onClick={() => handleDelete(m.id)}
                      className="p-1.5 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] text-[#C93B3B] hover:bg-[#C93B3B]/10 cursor-pointer"
                      title="حذف الشرح"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {m.file_path ? (
                  m.media_type === "video" ? (
                    <video
                      controls
                      playsInline
                      preload="metadata"
                      src={streamSrc}
                      className="w-full rounded-2xl max-h-96 bg-black"
                    />
                  ) : (
                    <audio controls preload="metadata" src={streamSrc} className="w-full" />
                  )
                ) : ytEmbed ? (
                  <div className="aspect-video w-full overflow-hidden rounded-2xl bg-black">
                    <iframe
                      src={ytEmbed}
                      title={m.title}
                      className="w-full h-full"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                    />
                  </div>
                ) : m.external_url ? (
                  <a
                    href={m.external_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#2457A7] text-[#FFFDF9] text-xs font-bold"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>فتح رابط الشرح الخارجي</span>
                  </a>
                ) : null}

                {m.script_text && (
                  <div>
                    <button
                      type="button"
                      onClick={() =>
                        setOpenTranscripts((prev) => ({
                          ...prev,
                          [m.id]: !isTranscriptOpen,
                        }))
                      }
                      className="inline-flex items-center gap-1 text-xs font-bold text-[#2457A7] hover:underline cursor-pointer"
                    >
                      {isTranscriptOpen ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                      <span>{isTranscriptOpen ? "إخفاء نص الشرح المكتوب" : "عرض نص الشرح المكتوب"}</span>
                    </button>

                    {isTranscriptOpen && (
                      <div className="mt-2 p-3.5 rounded-2xl bg-[#FFFDF9] border border-[#E4D9C8] text-xs sm:text-sm text-[#1F242B] leading-loose whitespace-pre-line">
                        {m.script_text}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
