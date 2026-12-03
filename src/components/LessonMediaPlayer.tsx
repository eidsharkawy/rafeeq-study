"use client";

import React, { useState } from "react";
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

function extractYouTubeEmbedUrl(url: string): string | null {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, "");
    if (host === "youtu.be") {
      const id = u.pathname.replace(/^\//, "").split("/")[0];
      return id ? `https://www.youtube-nocookie.com/embed/${id}` : null;
    }
    if (host === "youtube.com" || host === "m.youtube.com") {
      if (u.pathname === "/watch") {
        const id = u.searchParams.get("v");
        return id ? `https://www.youtube-nocookie.com/embed/${id}` : null;
      }
      if (u.pathname.startsWith("/shorts/") || u.pathname.startsWith("/embed/")) {
        const id = u.pathname.split("/")[2];
        return id ? `https://www.youtube-nocookie.com/embed/${id}` : null;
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

const ORIGIN_LABELS: Record<string, { label: string; cls: string }> = {
  ai_podcast: { label: "بودكاست AI", cls: "bg-[#146B5E] text-[#FFFDF9]" },
  notebooklm: { label: "NotebookLM", cls: "bg-[#2457A7] text-[#FFFDF9]" },
  upload: { label: "ملف مرفوع", cls: "bg-[#E05A2B] text-[#FFFDF9]" },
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
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "تعذر توليد الشرح الصوتي");
      setStatusMsg("تم توليد وحفظ الشرح الصوتي بنجاح!");
      onMediaChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "تعذر توليد الشرح الصوتي");
    } finally {
      setGeneratingAi(false);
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
        const fd = new FormData();
        fd.append("folderId", folderId);
        fd.append("title", title.trim() || file.name.replace(/\.[^.]+$/, ""));
        fd.append("sourceOrigin", sourceOrigin);
        if (sourcePage.trim()) {
          fd.append("sourcePage", sourcePage.trim());
        } else if (selectedPages.length === 1 && selectedPages[0] > 0) {
          fd.append("sourcePage", String(selectedPages[0]));
        }
        fd.append("file", file);

        const res = await fetch("/api/media", { method: "POST", body: fd });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "تعذر رفع الملف");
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
        const data = await res.json();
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
        const data = await res.json();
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
              onClick={() => setShowUploadBox((v) => !v)}
              className="tactile-btn tactile-btn-primary px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>رفع صوت/فيديو (NotebookLM)</span>
            </button>
          </div>
        )}
      </div>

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
              {uploading ? "جاري الحفظ..." : "حفظ الشرح"}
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
                      <FileVideo className="w-4 h-4 text-[#E05A2B] shrink-0" />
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
