"use client";

import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { CheckCircle2, Flag, Loader2, Mic, Play, Square, Trash2, X } from "lucide-react";
import {
  REPORT_ITEM_LABELS,
  REPORT_MAX_AUDIO_SECONDS,
  REPORT_MAX_NOTE_CHARS,
  REPORT_REASONS,
  REPORT_REASON_LABELS,
  resolveReportTarget,
  type ReportItemType,
  type ReportReason,
} from "@/lib/content-reports-core";

const MIME_CANDIDATES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];

function pickMime(): string {
  if (typeof MediaRecorder === "undefined") return "";
  return MIME_CANDIDATES.find((m) => MediaRecorder.isTypeSupported(m)) || "";
}

function fmt(sec: number): string {
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
}

function ReportSheet({ itemType, itemId, onClose }: { itemType: ReportItemType; itemId: string; onClose: () => void }) {
  const [reason, setReason] = useState<ReportReason | "">("");
  const [text, setText] = useState("");
  const [audio, setAudio] = useState<Blob | null>(null);
  const [audioUrl, setAudioUrl] = useState("");
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [micError, setMicError] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const canRecord = typeof window !== "undefined" && typeof MediaRecorder !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia);

  const stopStream = useCallback(() => {
    if (timerRef.current) window.clearInterval(timerRef.current);
    timerRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  useEffect(() => {
    return () => {
      stopStream();
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        recorderRef.current.onstop = null;
        try {
          recorderRef.current.stop();
        } catch {
          // already stopped
        }
      }
    };
  }, [stopStream]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !recording) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, recording]);

  useEffect(() => {
    return () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
  }, [audioUrl]);

  const stopRecording = useCallback(() => {
    const rec = recorderRef.current;
    if (rec && rec.state !== "inactive") rec.stop();
  }, []);

  const startRecording = async () => {
    setMicError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mime = pickMime();
      const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      chunksRef.current = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      rec.onstop = () => {
        stopStream();
        setRecording(false);
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || mime || "audio/webm" });
        if (blob.size > 0) {
          setAudio(blob);
          setAudioUrl(URL.createObjectURL(blob));
        }
      };
      recorderRef.current = rec;
      rec.start();
      setSeconds(0);
      setRecording(true);
      const startedAt = Date.now();
      timerRef.current = window.setInterval(() => {
        const s = Math.floor((Date.now() - startedAt) / 1000);
        setSeconds(Math.min(s, REPORT_MAX_AUDIO_SECONDS));
        if (s >= REPORT_MAX_AUDIO_SECONDS) stopRecording();
      }, 250);
    } catch {
      stopStream();
      setMicError("مقدرناش نفتح الميكروفون. اسمح للمتصفح باستخدامه، أو اكتب المشكلة.");
    }
  };

  const clearAudio = () => {
    setAudio(null);
    setAudioUrl("");
    setSeconds(0);
  };

  const submit = async () => {
    if (!reason || busy) return;
    setBusy(true);
    setError("");
    try {
      const form = new FormData();
      form.set("item_type", itemType);
      form.set("item_id", itemId);
      form.set("reason", reason);
      form.set("text", text.trim());
      if (audio) {
        const ext = audio.type.includes("mp4") ? "m4a" : audio.type.includes("ogg") ? "ogg" : "webm";
        form.set("audio", audio, `voice.${ext}`);
      }
      const res = await fetch("/api/content-reports", { method: "POST", body: form });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error || "تعذر إرسال البلاغ");
      setDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر إرسال البلاغ");
    } finally {
      setBusy(false);
    }
  };

  const label = REPORT_ITEM_LABELS[itemType];

  return (
    <div
      className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-black/45 p-0 sm:p-4"
      role="presentation"
      onClick={() => !recording && onClose()}
      dir="rtl"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-title"
        data-testid="report-sheet"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#FFFDF9] border-2 border-[#E4D9C8] p-5 space-y-4 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="report-title" className="text-lg font-extrabold text-[#1F242B] flex items-center gap-2">
              <Flag className="w-5 h-5 text-[#C44A20]" />
              <span>بلّغ عن خطأ في {label}</span>
            </h2>
            <p className="text-xs text-[#5C6370] mt-1">هنراجع البلاغ ونصلّح الغلط لو لقيناه.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={recording}
            aria-label="إغلاق"
            className="w-10 h-10 shrink-0 rounded-xl bg-[#F2EADB] text-[#5C6370] inline-flex items-center justify-center cursor-pointer disabled:opacity-40"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {done ? (
          <div className="py-6 text-center space-y-3" data-testid="report-done">
            <CheckCircle2 className="w-12 h-12 text-[#146B5E] mx-auto" />
            <div className="font-extrabold text-[#1F242B]">شكرًا! وصلنا بلاغك</div>
            <button
              type="button"
              onClick={onClose}
              className="tactile-btn tactile-btn-primary px-6 py-2.5 min-h-[44px] rounded-2xl font-bold cursor-pointer"
            >
              تمام
            </button>
          </div>
        ) : (
          <>
            <fieldset className="space-y-2">
              <legend className="text-sm font-bold text-[#1F242B] mb-2">إيه المشكلة؟</legend>
              <div className="flex flex-wrap gap-2">
                {REPORT_REASONS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setReason(r)}
                    aria-pressed={reason === r}
                    className={`px-3.5 py-2 min-h-[44px] rounded-2xl border-2 text-sm font-bold cursor-pointer transition-colors ${
                      reason === r
                        ? "bg-[#C44A20] border-[#C44A20] text-[#FFFDF9]"
                        : "bg-[#FFFDF9] border-[#E4D9C8] text-[#1F242B] hover:border-[#C44A20]"
                    }`}
                  >
                    {REPORT_REASON_LABELS[r]}
                  </button>
                ))}
              </div>
            </fieldset>

            <label className="block space-y-1.5">
              <span className="text-sm font-bold text-[#1F242B]">اكتب التفاصيل (اختياري)</span>
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value.slice(0, REPORT_MAX_NOTE_CHARS))}
                rows={3}
                placeholder="مثلاً: الإجابة الصح هي..."
                className="w-full p-3 rounded-2xl bg-[#FFFDF9] border-2 border-[#E4D9C8] focus:border-[#2457A7] outline-none text-base text-[#1F242B]"
              />
            </label>

            {canRecord && (
              <div className="space-y-2">
                <div className="text-sm font-bold text-[#1F242B]">أو سجّل صوتك (اختياري، لحد دقيقة)</div>
                {!audio && !recording && (
                  <button
                    type="button"
                    onClick={startRecording}
                    className="tactile-btn tactile-btn-soft px-4 py-2 min-h-[44px] rounded-2xl text-sm font-bold text-[#2457A7] inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Mic className="w-4 h-4" />
                    <span>ابدأ التسجيل</span>
                  </button>
                )}
                {recording && (
                  <div className="flex items-center gap-3" data-testid="report-recording">
                    <span className="inline-flex items-center gap-2 text-sm font-bold text-[#C93B3B]">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#C93B3B] animate-pulse" />
                      <span dir="ltr">
                        {fmt(seconds)} / {fmt(REPORT_MAX_AUDIO_SECONDS)}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={stopRecording}
                      className="tactile-btn tactile-btn-primary px-4 py-2 min-h-[44px] rounded-2xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
                    >
                      <Square className="w-4 h-4" />
                      <span>إيقاف</span>
                    </button>
                  </div>
                )}
                {audio && audioUrl && (
                  <div className="flex items-center gap-2" data-testid="report-audio-preview">
                    <audio src={audioUrl} controls className="h-10 flex-1 min-w-0" />
                    <button
                      type="button"
                      onClick={clearAudio}
                      aria-label="حذف التسجيل"
                      className="w-10 h-10 shrink-0 rounded-xl bg-[#F2EADB] text-[#C93B3B] inline-flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )}
                {micError && <div className="text-xs font-bold text-[#B42318]">{micError}</div>}
              </div>
            )}

            {error && (
              <div role="alert" className="rounded-xl bg-[#F8E9E8] border border-[#B42318]/30 p-3 text-sm font-bold text-[#B42318]">
                {error}
              </div>
            )}

            <button
              type="button"
              onClick={submit}
              disabled={!reason || busy || recording}
              className="tactile-btn tactile-btn-primary w-full py-3 min-h-[48px] rounded-2xl font-extrabold inline-flex items-center justify-center gap-2 disabled:opacity-45 cursor-pointer"
            >
              {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : <Play className="w-4 h-4 rotate-180" />}
              <span>{busy ? "جاري الإرسال..." : "أرسل البلاغ"}</span>
            </button>
            {!reason && <p className="text-xs text-[#5C6370] text-center">اختار نوع المشكلة الأول.</p>}
          </>
        )}
      </div>
    </div>
  );
}

/** Small flag button: opens the "report a mistake" sheet for one question / card / word / lesson summary. */
export function ReportButton({
  itemType,
  itemId,
  className = "",
}: {
  itemType: ReportItemType;
  itemId: string;
  className?: string;
}) {
  const target = resolveReportTarget(itemType, itemId);
  const [open, setOpen] = useState(false);
  // Portals need the client: false on the server snapshot, true on the client.
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );

  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
        title="بلّغ عن خطأ"
        aria-label={`بلّغ عن خطأ في ${REPORT_ITEM_LABELS[target.itemType]}`}
        data-testid="report-button"
        className={`inline-flex items-center gap-1 px-2.5 min-h-[36px] rounded-xl text-xs font-bold text-[#5C6370] bg-[#F2EADB]/70 hover:bg-[#F2EADB] hover:text-[#C44A20] transition-colors cursor-pointer ${className}`}
      >
        <Flag className="w-3.5 h-3.5" />
        <span>بلّغ</span>
      </button>
      {open && mounted && createPortal(<ReportSheet itemType={target.itemType} itemId={target.itemId} onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}
