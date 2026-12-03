"use client";

import React, { useRef, useState } from "react";
import { Loader2, Mic, Upload } from "lucide-react";
import { LECTURE_ACCEPT, LECTURE_MAX_BYTES, uploadLecture, type PublicLecture } from "@/lib/lecture-client";

/** Parent-only: upload an audio lecture to a folder; transcription starts on the server. */
export function LectureUploader({
  folderId,
  onUploaded,
}: {
  folderId: string;
  onUploaded: (lecture: PublicLecture) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState("");

  const pick = (f: File | null) => {
    setError("");
    if (!f) return;
    if (f.size > LECTURE_MAX_BYTES) {
      setError("حجم الملف أكبر من 125 ميجابايت. قسّمه لجزئين أو صدّره بجودة أقل.");
      return;
    }
    setFile(f);
    if (!title) setTitle(f.name.replace(/\.[^.]+$/, ""));
  };

  const upload = async () => {
    if (!file || progress !== null) return;
    setError("");
    setProgress(0);
    try {
      const lecture = await uploadLecture(file, folderId, title.trim(), setProgress);
      setFile(null);
      setTitle("");
      if (inputRef.current) inputRef.current.value = "";
      onUploaded(lecture);
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر رفع المحاضرة");
    } finally {
      setProgress(null);
    }
  };

  return (
    <div className="rounded-2xl border-2 border-dashed border-[#E4D9C8] bg-[#FAF6EE] p-4 space-y-3">
      <div className="flex items-center gap-2 text-sm font-extrabold text-[#1F242B]">
        <Mic className="w-4 h-4 text-[#C44A20]" />
        <span>إضافة محاضرة صوتية</span>
      </div>
      <p className="text-xs text-[#5C6370]">
        MP3 أو M4A أو WAV أو OGG أو OPUS أو WEBM أو AAC، لحد 125 ميجابايت. بعد الرفع بيتضغط الملف ويتفرّغ لوحده
        ويتضاف للمادة كمصدر.
      </p>
      <input
        ref={inputRef}
        type="file"
        accept={LECTURE_ACCEPT}
        className="sr-only"
        id={`lecture-file-${folderId}`}
        onChange={(e) => pick(e.target.files?.[0] || null)}
      />
      <div className="flex flex-col sm:flex-row gap-2">
        <label
          htmlFor={`lecture-file-${folderId}`}
          className="tactile-btn tactile-btn-soft min-h-[44px] rounded-xl px-4 text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
        >
          <Upload className="w-4 h-4" />
          <span className="truncate max-w-[16rem]">{file ? file.name : "اختار ملف الصوت"}</span>
        </label>
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="اسم المحاضرة (اختياري)"
          maxLength={200}
          className="flex-1 min-h-[44px] rounded-xl border border-[#E4D9C8] bg-[#FFFDF9] px-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#C44A20]/40"
        />
        <button
          type="button"
          onClick={upload}
          disabled={!file || progress !== null}
          className="tactile-btn tactile-btn-primary min-h-[44px] rounded-xl px-5 text-sm font-extrabold inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
        >
          {progress !== null ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
          <span>{progress !== null ? `جاري الرفع ${progress}%` : "ارفع"}</span>
        </button>
      </div>
      {progress !== null && (
        <div className="h-2 rounded-full bg-[#F2EADB] overflow-hidden" aria-hidden>
          <div className="h-full bg-[#C44A20] transition-all" style={{ width: `${progress}%` }} />
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-xl bg-[#C93B3B]/10 border border-[#C93B3B]/30 px-3 py-2 text-xs font-bold text-[#A12F2F]">
          {error}
        </div>
      )}
    </div>
  );
}
