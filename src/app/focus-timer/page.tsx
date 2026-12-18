"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import confetti from "canvas-confetti";
import { Coffee, Home, Pause, Play, RotateCcw, Timer } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AppProvider";
import { RafiqFace } from "@/components/learn/RafiqFace";
import { FOCUS_BREAK_MINUTES, FOCUS_MINUTES, formatCountdown } from "@/lib/eight-ideas-core";
import { playFeedbackSound } from "@/lib/tts";

type Phase = "choose" | "focus" | "break" | "done";

/**
 * مؤقت التركيز: جلسة 15 أو 25 دقيقة بعدّاد ورفيق، بعدها استراحة 5 دقائق.
 * الجلسة المكتملة بتتسجل في تقدم الطفل (وXP) من السيرفر بعد ما الوقت
 * الحقيقي يعدي فعلاً.
 */
/** Current time at the moment an event happens (kept out of render). */
function nowMs(): number {
  return Date.now();
}

function FocusInner() {
  const { soundMuted, refreshState } = useApp();
  const [phase, setPhase] = useState<Phase>("choose");
  const [minutes, setMinutes] = useState<number>(15);
  const [secondsLeft, setSecondsLeft] = useState(15 * 60);
  const [paused, setPaused] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [earnedXp, setEarnedXp] = useState(0);
  const [stats, setStats] = useState<{ todayCount: number; totalCount: number; totalMinutes: number } | null>(null);
  const endsAtRef = useRef<number>(0);
  const remainingRef = useRef<number>(15 * 60);

  useEffect(() => {
    fetch("/api/learn/focus-timer", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => j && setStats(j))
      .catch(() => {});
  }, [phase]);

  const finishFocus = useCallback(async () => {
    playFeedbackSound("complete", !soundMuted);
    confetti({ particleCount: 80, spread: 70, origin: { y: 0.6 } });
    if (sessionId) {
      const res = await fetch("/api/learn/focus-timer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "complete", sessionId }),
      }).catch(() => null);
      const j = res?.ok ? await res.json() : null;
      if (j) {
        setEarnedXp(Number(j.xp || 0));
        if (j.stats) setStats(j.stats);
      }
      refreshState();
    }
    remainingRef.current = FOCUS_BREAK_MINUTES * 60;
    endsAtRef.current = Date.now() + FOCUS_BREAK_MINUTES * 60 * 1000;
    setSecondsLeft(FOCUS_BREAK_MINUTES * 60);
    setPaused(false);
    setPhase("break");
  }, [sessionId, soundMuted, refreshState]);

  useEffect(() => {
    if ((phase !== "focus" && phase !== "break") || paused) return;
    const tick = () => {
      const left = Math.max(0, Math.round((endsAtRef.current - Date.now()) / 1000));
      setSecondsLeft(left);
      if (left <= 0) {
        if (phase === "focus") void finishFocus();
        else setPhase("done");
      }
    };
    tick();
    const t = setInterval(tick, 500);
    return () => clearInterval(t);
  }, [phase, paused, finishFocus]);

  const start = async (mins: number) => {
    const res = await fetch("/api/learn/focus-timer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "start", minutes: mins }),
    }).catch(() => null);
    const j = res?.ok ? await res.json() : null;
    setSessionId(j?.session?.id || null);
    setMinutes(mins);
    remainingRef.current = mins * 60;
    endsAtRef.current = nowMs() + mins * 60 * 1000;
    setSecondsLeft(mins * 60);
    setPaused(false);
    setPhase("focus");
  };

  const togglePause = () => {
    if (paused) {
      endsAtRef.current = Date.now() + remainingRef.current * 1000;
      setPaused(false);
    } else {
      remainingRef.current = Math.max(0, Math.round((endsAtRef.current - Date.now()) / 1000));
      setPaused(true);
    }
  };

  const totalSec = phase === "break" ? FOCUS_BREAK_MINUTES * 60 : minutes * 60;
  const pct = Math.min(100, Math.round(((totalSec - secondsLeft) / totalSec) * 100));

  return (
    <div className="max-w-xl mx-auto space-y-5" data-testid="focus-timer-page">
      <div className="text-center space-y-1">
        <h1 className="text-2xl font-extrabold text-[#1F242B] inline-flex items-center gap-2">
          <Timer className="w-6 h-6 text-[#146B5E]" /> مؤقت التركيز
        </h1>
        <p className="text-sm font-bold text-[#5C6370]">
          ركّز مع رفيق {FOCUS_MINUTES.join(" أو ")} دقيقة، وبعدها استراحة {FOCUS_BREAK_MINUTES} دقائق.
        </p>
        {stats && stats.totalCount > 0 && (
          <p className="text-xs font-extrabold text-[#146B5E]">
            جلساتك المكتملة: {stats.totalCount} ({stats.totalMinutes} دقيقة تركيز) — النهارده {stats.todayCount}
          </p>
        )}
      </div>

      {phase === "choose" && (
        <div className="grid grid-cols-2 gap-3">
          {FOCUS_MINUTES.map((mins) => (
            <button
              key={mins}
              type="button"
              onClick={() => start(mins)}
              data-testid={`focus-start-${mins}`}
              className="tactile-card tactile-card-interactive rounded-3xl p-6 text-center cursor-pointer space-y-2"
            >
              <div className="flex justify-center">
                <RafiqFace mood="thinking" />
              </div>
              <div className="text-3xl font-extrabold text-[#1F242B]">{mins} دقيقة</div>
              <div className="text-xs font-extrabold text-[#146B5E] inline-flex items-center gap-1">
                <Play className="w-4 h-4" /> ابدأ التركيز
              </div>
            </button>
          ))}
        </div>
      )}

      {(phase === "focus" || phase === "break") && (
        <div className="tactile-card rounded-3xl p-6 sm:p-8 text-center space-y-4">
          <div className="flex justify-center">
            <RafiqFace mood={phase === "break" ? "happy" : "thinking"} />
          </div>
          <p className="font-extrabold text-[#1F242B]">
            {phase === "break"
              ? `🎉 خلصت جلسة التركيز${earnedXp ? ` وكسبت ${earnedXp} XP` : ""}! خد استراحة ${FOCUS_BREAK_MINUTES} دقائق: اشرب مية وحرّك جسمك`
              : paused
                ? "واقفين شوية... دوس كمّل لما ترجع"
                : "رفيق مركز معاك — ذاكر بهدوء لحد ما العدّاد يخلص 💪"}
          </p>
          <div
            className="text-6xl sm:text-7xl font-extrabold tabular-nums text-[#1F242B]"
            role="timer"
            aria-label={`فاضل ${formatCountdown(secondsLeft)}`}
            data-testid="focus-countdown"
          >
            {formatCountdown(secondsLeft)}
          </div>
          <div className="h-3 rounded-full bg-[#F2EADB] overflow-hidden border border-[#E4D9C8]">
            <div
              className={`h-full rounded-full transition-all ${phase === "break" ? "bg-[#E6A817]" : "bg-[#146B5E]"}`}
              style={{ width: `${pct}%` }}
            />
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={togglePause}
              className="tactile-btn tactile-btn-soft min-h-[48px] px-5 rounded-2xl font-extrabold inline-flex items-center gap-2 cursor-pointer"
            >
              {paused ? <Play className="w-5 h-5" /> : <Pause className="w-5 h-5" />}
              {paused ? "كمّل" : "وقّف شوية"}
            </button>
            {phase === "break" && (
              <button
                type="button"
                onClick={() => setPhase("done")}
                className="tactile-btn tactile-btn-teal min-h-[48px] px-5 rounded-2xl font-extrabold inline-flex items-center gap-2 cursor-pointer"
              >
                <Coffee className="w-5 h-5" /> خلصت الاستراحة
              </button>
            )}
            <button
              type="button"
              onClick={() => setPhase("choose")}
              className="tactile-btn tactile-btn-soft min-h-[48px] px-5 rounded-2xl font-extrabold inline-flex items-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-5 h-5" /> من الأول
            </button>
          </div>
          {phase === "focus" && (
            <p className="text-xs font-bold text-[#5C6370]">الجلسة بتتسجل في تقدمك لما الوقت يخلص كله.</p>
          )}
        </div>
      )}

      {phase === "done" && (
        <div className="tactile-card rounded-3xl p-8 text-center space-y-4">
          <div className="text-5xl">🌟</div>
          <h2 className="text-xl font-extrabold text-[#1F242B]">برافو! جلسة تركيز واستراحة خلصوا</h2>
          <div className="flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={() => setPhase("choose")}
              className="tactile-btn tactile-btn-primary min-h-[48px] px-5 rounded-2xl font-extrabold cursor-pointer"
            >
              جلسة كمان
            </button>
            <Link
              href="/"
              className="tactile-btn tactile-btn-soft min-h-[48px] px-5 rounded-2xl font-extrabold inline-flex items-center gap-2"
            >
              <Home className="w-5 h-5" /> مذاكرتي
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

export default function FocusTimerPage() {
  return (
    <AppShell>
      <FocusInner />
    </AppShell>
  );
}
