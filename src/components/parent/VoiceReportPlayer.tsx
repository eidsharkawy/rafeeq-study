"use client";

import React, { useRef, useState } from "react";
import { Loader2, Pause, Play, RotateCcw, Volume2 } from "lucide-react";

type State = "idle" | "loading" | "ready" | "error";

/**
 * تقرير صوتي لولي الأمر: on-demand spoken weekly report for the selected
 * child/week. First press generates (or reuses the server cache); the
 * transcript is always shown next to the player. Nothing auto-plays and
 * nothing is scheduled — generation happens only on this press.
 */
export function VoiceReportPlayer({ childId, week }: { childId: string; week: string }) {
  const [state, setState] = useState<State>("idle");
  const [script, setScript] = useState("");
  const [audioUrl, setAudioUrl] = useState("");
  const [error, setError] = useState("");
  const [playing, setPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  async function generate() {
    setState("loading");
    setError("");
    try {
      const res = await fetch("/api/parent/voice-report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ childId, week }),
      });
      const json = (await res.json()) as { script?: string; audioUrl?: string; error?: string };
      if (!res.ok || !json.audioUrl) throw new Error(json.error || "تعذر توليد التقرير الصوتي");
      setScript(json.script || "");
      setAudioUrl(json.audioUrl);
      setState("ready");
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر توليد التقرير الصوتي");
      setState("error");
    }
  }

  function togglePlay() {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      void audio.play().catch(() => setError("تعذر تشغيل الصوت، حاول تاني."));
    } else {
      audio.pause();
    }
  }

  return (
    <section className="tactile-card rounded-2xl p-4 space-y-3" data-testid="voice-parent-report" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-extrabold text-[#1F242B] flex items-center gap-2">
          <Volume2 className="w-5 h-5 text-[#2457A7]" />
          <span>تقرير صوتي لولي الأمر</span>
        </h3>
        {state === "idle" && (
          <button
            type="button"
            onClick={() => void generate()}
            data-testid="voice-report-generate"
            className="tactile-btn min-h-[44px] px-4 rounded-xl text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer"
          >
            <Play className="w-4 h-4" />
            <span>اسمع تقرير الأسبوع</span>
          </button>
        )}
        {state === "loading" && (
          <span className="inline-flex items-center gap-2 text-sm font-extrabold text-[#5C6370]" role="status">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>بيتجهز التقرير الصوتي…</span>
          </span>
        )}
        {state === "error" && (
          <button
            type="button"
            onClick={() => void generate()}
            data-testid="voice-report-retry"
            className="tactile-btn tactile-btn-soft min-h-[44px] px-4 rounded-xl text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>حاول تاني</span>
          </button>
        )}
        {state === "ready" && (
          <button
            type="button"
            onClick={togglePlay}
            data-testid="voice-report-playpause"
            aria-label={playing ? "إيقاف مؤقت" : "تشغيل"}
            className="tactile-btn min-h-[44px] px-4 rounded-xl text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer"
          >
            {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            <span>{playing ? "إيقاف مؤقت" : "تشغيل"}</span>
          </button>
        )}
      </div>

      {state === "idle" && (
        <p className="text-sm font-bold text-[#5C6370]">
          ملخص أسبوعي منطوق بالعربي عن نشاط ابنك ونقط قوته وضعفه، بيتولد لما تدوس بس.
        </p>
      )}
      {state === "error" && error && (
        <p role="alert" className="rounded-xl bg-[#F8E9E8] border border-[#B42318]/30 p-3 text-sm font-bold text-[#B42318]">
          {error}
        </p>
      )}
      {state === "ready" && audioUrl && (
        <>
          <audio
            ref={audioRef}
            src={audioUrl}
            preload="auto"
            controls
            className="w-full"
            data-testid="voice-report-audio"
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onEnded={() => setPlaying(false)}
            onError={() => setError("تعذر تحميل الصوت، حاول تاني.")}
          />
          {error && (
            <p role="alert" className="text-sm font-bold text-[#B42318]">
              {error}
            </p>
          )}
          {script && (
            <details open>
              <summary className="text-sm font-extrabold text-[#2457A7] cursor-pointer">نص التقرير</summary>
              <p className="mt-2 text-sm font-bold leading-7 text-[#1F242B]" data-testid="voice-report-script">
                {script}
              </p>
            </details>
          )}
        </>
      )}
    </section>
  );
}
