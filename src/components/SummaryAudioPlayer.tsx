"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Headphones, Loader2, Pause, Play, RefreshCw } from "lucide-react";
import {
  shouldPollSummaryAudio,
  shouldShowFloatingSummaryAudio,
} from "@/lib/summary-audio-core";

export interface SummaryAudioPayload {
  state: "ready" | "pending" | "failed" | "none";
  durationSec: number | null;
  updatedAt: string | null;
  naturalVoice?: boolean;
  fallbackReason?: string | null;
  regenerating?: boolean;
}

function fmt(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

const SPEEDS = [1, 1.25, 0.8];

/** "اسمع الملخص": plays the spoken (Arabic) version of the lesson summary. */
export function SummaryAudioPlayer({
  folderId,
  audio,
  onPoll,
  canRebuild = false,
  onRebuild,
}: {
  folderId: string;
  audio: SummaryAudioPayload | null | undefined;
  onPoll: () => void;
  canRebuild?: boolean;
  onRebuild?: () => Promise<void> | void;
}) {
  const ref = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [started, setStarted] = useState(false);
  const [ended, setEnded] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(audio?.durationSec || 0);
  const [speed, setSpeed] = useState(1);
  const [failed, setFailed] = useState(false);
  const [rebuilding, setRebuilding] = useState(false);
  // Listening XP: server-tracked covered playback (see summary-audio-listen).
  const [listenXp, setListenXp] = useState(0);
  const [listenCap, setListenCap] = useState(0);
  const [listenPct, setListenPct] = useState(0);
  const [listenToast, setListenToast] = useState("");
  const listenSessionRef = useRef<string | null>(null);
  const listenTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const seekSyncRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const state = audio?.state || "none";

  // Keep checking until the spoken version is ready. Polling must not stop
  // on "failed"/"none": the server retries in the background, and stopping
  // here left the bar missing until a manual page refresh. The callback is
  // kept in a ref so a new onPoll identity never resets the interval.
  const pollRef = useRef(onPoll);
  useEffect(() => {
    pollRef.current = onPoll;
  }, [onPoll]);
  useEffect(() => {
    if (!shouldPollSummaryAudio(state) && !audio?.regenerating) return;
    const t = setInterval(() => pollRef.current(), state === "pending" || audio?.regenerating ? 6000 : 15000);
    return () => clearInterval(t);
  }, [state, audio?.regenerating]);

  useEffect(() => {
    if (state !== "ready") return;
    const el = ref.current;
    return () => el?.pause();
  }, [state, folderId, audio?.updatedAt]);

  useEffect(() => {
    setPlaying(false);
    setStarted(false);
    setEnded(false);
    setTime(0);
    setFailed(false);
    setDuration(audio?.durationSec || 0);
    setListenXp(0);
    setListenCap(0);
    setListenPct(0);
    setListenToast("");
    listenSessionRef.current = null;
  }, [folderId, audio?.updatedAt, audio?.durationSec]);

  // Heartbeat the real playhead to the server while playing; it credits
  // only wall-clock-plausible covered intervals and grants XP as coverage
  // grows. Seeking re-anchors (the skipped span earns nothing).
  const sendListen = async (action: "start" | "heartbeat" | "finish") => {
    const el = ref.current;
    if (!el) return;
    try {
      const r = await fetch(`/api/folders/${encodeURIComponent(folderId)}/summary/audio/listen`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        keepalive: action === "finish",
        body: JSON.stringify({
          action,
          sessionId: listenSessionRef.current,
          positionSec: el.currentTime,
          durationSec: Number.isFinite(el.duration) ? el.duration : duration,
          rate: el.playbackRate,
          muted: el.muted,
          volume: el.volume,
        }),
      });
      const j = (await r.json().catch(() => null)) as {
        sessionId?: string;
        xpGranted?: number;
        xpTodayLesson?: number;
        xpCapToday?: number;
        coveragePct?: number;
        completed?: boolean;
        expired?: boolean;
      } | null;
      if (!r.ok || !j) {
        if (j?.expired) {
          listenSessionRef.current = null;
          if (action === "heartbeat" && !el.paused) void sendListen("start");
        }
        return;
      }
      if (j.sessionId) listenSessionRef.current = j.sessionId;
      setListenXp(j.xpTodayLesson || 0);
      setListenCap(j.xpCapToday || 0);
      setListenPct(j.coveragePct || 0);
      if ((j.xpGranted || 0) > 0) {
        setListenToast(
          j.completed
            ? `🎧 برافو يا بطل! سمعت الدرس وخدت +${j.xpGranted} XP (مجموع سماع الدرس النهارده ${j.xpTodayLesson} من ${j.xpCapToday} XP) ونقط سماع في المسابقة`
            : `🎧 برافو! خدت +${j.xpGranted} XP على سماع الدرس (مجموع النهارده ${j.xpTodayLesson} من ${j.xpCapToday} XP) — كمّل السماع عشان تاخد الباقي`
        );
      }
    } catch {
      /* listening XP must never break playback */
    }
  };
  const sendListenRef = useRef(sendListen);
  sendListenRef.current = sendListen;

  useEffect(() => {
    return () => {
      if (listenTimerRef.current) clearInterval(listenTimerRef.current);
      if (seekSyncRef.current) clearTimeout(seekSyncRef.current);
      if (listenSessionRef.current) void sendListenRef.current("finish");
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const triggerRebuild = async () => {
    if (!onRebuild || rebuilding) return;
    setRebuilding(true);
    try {
      await onRebuild();
    } finally {
      setRebuilding(false);
    }
  };

  if (state === "none") {
    return (
      <div className="sum-audio" data-testid="summary-audio-pending" role="status">
        <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
        <span className="font-bold text-sm">الصوت بيتجهّز، وزرار «اسمع الملخص» هيظهر هنا أول ما يخلص</span>
      </div>
    );
  }

  if (state === "failed") {
    return (
      <div className="sum-audio" data-testid="summary-audio-failed" dir="rtl">
        <span className="text-sm font-bold text-[#B42318]">تعذر تجهيز الصوت حالياً، جرّب تاني</span>
        {onRebuild && (
          <button
            type="button"
            onClick={triggerRebuild}
            disabled={rebuilding}
            data-testid="summary-audio-rebuild"
            className="tactile-btn tactile-btn-soft min-h-[44px] px-3 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {rebuilding ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
            <span>إعادة محاولة</span>
          </button>
        )}
      </div>
    );
  }

  if (state === "pending") {
    return (
      <div className="sum-audio" data-testid="summary-audio-pending" role="status">
        <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
        <span className="font-bold text-sm">الصوت بيتجهّز، وزرار «اسمع الملخص» هيظهر هنا أول ما يخلص</span>
      </div>
    );
  }

  const src = `/api/folders/${encodeURIComponent(folderId)}/summary/audio?v=${encodeURIComponent(audio?.updatedAt || "")}`;
  const toggle = () => {
    const el = ref.current;
    if (!el) return;
    if (el.paused) {
      el.playbackRate = speed;
      void el.play().catch(() => setFailed(true));
    } else {
      el.pause();
    }
  };
  const cycleSpeed = () => {
    const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
    setSpeed(next);
    if (ref.current) ref.current.playbackRate = next;
  };

  return (
    <div className="sum-audio" data-testid="summary-audio" dir="rtl">
      <audio
        ref={ref}
        src={src}
        preload="none"
        onPlay={() => {
          setPlaying(true);
          setStarted(true);
          setEnded(false);
          setFailed(false);
          if (!listenSessionRef.current) void sendListenRef.current("start");
          if (listenTimerRef.current) clearInterval(listenTimerRef.current);
          listenTimerRef.current = setInterval(() => void sendListenRef.current("heartbeat"), 8000);
        }}
        onPause={() => {
          setPlaying(false);
          if (listenTimerRef.current) clearInterval(listenTimerRef.current);
          if (listenSessionRef.current) void sendListenRef.current("heartbeat");
        }}
        onEnded={() => {
          setPlaying(false);
          setStarted(false);
          setEnded(true);
          setTime(0);
          if (listenTimerRef.current) clearInterval(listenTimerRef.current);
          if (listenSessionRef.current) {
            void sendListenRef.current("finish").then(() => {
              listenSessionRef.current = null;
            });
          }
        }}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => {
          if (Number.isFinite(e.currentTarget.duration)) setDuration(e.currentTarget.duration);
        }}
        onError={() => {
          setPlaying(false);
          setFailed(true);
        }}
      />
      <button
        type="button"
        onClick={toggle}
        data-testid="summary-audio-play"
        aria-label={playing ? "إيقاف مؤقت للملخص الصوتي" : "اسمع الملخص"}
        className="tactile-btn tactile-btn-primary min-h-[48px] px-4 rounded-xl text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer"
      >
        {playing ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}
        <span>{playing ? "إيقاف مؤقت" : "اسمع الملخص"}</span>
      </button>
      <div className="flex-1 min-w-[140px] flex items-center gap-3">
        <Headphones className="w-5 h-5 shrink-0 text-[#5C6370]" aria-hidden="true" />
        <input
          type="range"
          min={0}
          max={duration > 0 ? duration : 1}
          step={1}
          value={Math.min(time, duration || 0)}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (ref.current) ref.current.currentTime = v;
            setTime(v);
            if (v > 0 && duration > 0 && v < duration) setEnded(false);
            // Re-anchor listening tracking at the seek target (skipped
            // span earns nothing; listening from here counts).
            if (listenSessionRef.current) {
              if (seekSyncRef.current) clearTimeout(seekSyncRef.current);
              seekSyncRef.current = setTimeout(() => void sendListenRef.current("heartbeat"), 600);
            }
          }}
          aria-label="موضع التشغيل"
          className="flex-1 accent-[#2457A7] cursor-pointer"
          dir="ltr"
        />
        <span className="text-xs font-bold text-[#5C6370] tabular-nums" dir="ltr">
          {fmt(time)} / {fmt(duration)}
        </span>
      </div>
      <button
        type="button"
        onClick={cycleSpeed}
        aria-label={`سرعة التشغيل ${speed}`}
        className="tactile-btn tactile-btn-soft min-h-[44px] min-w-[56px] px-3 rounded-xl text-sm font-extrabold cursor-pointer"
        dir="ltr"
      >
        {speed}x
      </button>
      {(canRebuild || audio?.naturalVoice === false) && onRebuild && (
        <button
          type="button"
          onClick={triggerRebuild}
          disabled={rebuilding}
          data-testid="summary-audio-rebuild"
          aria-label="تحديث الصوت"
          title="تحديث الصوت بالنسخة الجديدة"
          className="tactile-btn tactile-btn-soft min-h-[44px] px-3 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
        >
          {rebuilding ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
          <span>{audio?.naturalVoice === false ? "تجديد بالصوت الطبيعي" : "تحديث الصوت"}</span>
        </button>
      )}
      {audio?.naturalVoice === false && (
        <span role="status" className="w-full text-sm font-bold text-[#8A4B00]">
          {audio.regenerating
            ? "الصوت الطبيعي بيتجهّز دلوقتي، والصوت الحالي شغال لحد ما الجديد يخلص…"
            : `${audio.fallbackReason || "ده صوت عادي مؤقت"} — اضغط «تجديد بالصوت الطبيعي» بعد تجديد الرصيد، أو هيتجدد تلقائياً.`}
        </span>
      )}
      <span className="listen-xp-hint w-full text-sm font-bold" data-testid="summary-audio-listen-hint">
        🎧 اسمع الملخص للآخر وخد XP ونقط سماع في المسابقة (بونص سماع لحد ١٠ نقاط في اليوم)
        {listenPct > 0 && (
          <>
            {" "}— سمعت {listenPct}٪ من الدرس النهارده
            {listenCap > 0 ? ` وخدت ${listenXp} من ${listenCap} XP` : ""}
          </>
        )}
      </span>
      {listenToast && (
        <span role="status" className="listen-xp-toast w-full text-sm font-extrabold" data-testid="summary-audio-listen-xp">
          {listenToast}
        </span>
      )}
      {failed && (
        <span role="alert" className="w-full text-sm font-bold text-[#B42318]">
          الصوت مش شغال دلوقتي، جرّب تاني بعد شوية.
        </span>
      )}
      {shouldShowFloatingSummaryAudio({ started, ended, failed }) &&
        createPortal(
          <button
            type="button"
            onClick={toggle}
            data-testid="summary-audio-floating-toggle"
            aria-label={playing ? "إيقاف مؤقت للملخص الصوتي" : "تشغيل الملخص الصوتي"}
            title={playing ? "إيقاف مؤقت" : "تشغيل الملخص"}
            className="summary-audio-floating no-print"
          >
            <span className="summary-audio-floating-face" aria-hidden="true">
              {playing ? <Pause className="h-[18px] w-[18px]" /> : <Play className="h-[18px] w-[18px]" />}
            </span>
          </button>,
          document.body
        )}
    </div>
  );
}
