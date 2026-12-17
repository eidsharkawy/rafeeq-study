"use client";

import React, { useCallback, useEffect, useState } from "react";
import confetti from "canvas-confetti";
import { X, Target, Award } from "lucide-react";
import { useApp } from "./AppProvider";
import { playFeedbackSound } from "@/lib/tts";
import { RafiqAvatar } from "./learn/RafiqAvatar";

interface UnseenReward {
  id: number;
  kind: "badge" | "goal";
  code: string;
  badge: { title: string; desc: string; emoji: string } | null;
}

/**
 * Checks for newly earned badges / daily-goal completion and shows a celebration screen.
 * Rewards are marked as seen only when the child closes the screen.
 */
export function RewardsCelebration({ delayMs = 0, onSeen }: { delayMs?: number; onSeen?: () => void }) {
  const { activeChild, soundMuted } = useApp();
  const [rewards, setRewards] = useState<UnseenReward[]>([]);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      fetch("/api/gamification", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((json) => {
          if (active && json?.unseen?.length) setRewards(json.unseen);
        })
        .catch(() => {});
    }, delayMs);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [delayMs, activeChild?.id]);

  useEffect(() => {
    if (rewards.length === 0) return;
    playFeedbackSound("correct", !soundMuted);
    const end = Date.now() + 950;
    const frame = () => {
      confetti({
        particleCount: 6,
        angle: 60,
        spread: 68,
        origin: { x: 0, y: 0.65 },
        colors: ["#C44A20", "#E6A817", "#146B5E", "#2457A7"],
        disableForReducedMotion: true,
      });
      confetti({
        particleCount: 6,
        angle: 120,
        spread: 68,
        origin: { x: 1, y: 0.65 },
        colors: ["#C44A20", "#E6A817", "#146B5E", "#2457A7"],
        disableForReducedMotion: true,
      });
      if (Date.now() < end) requestAnimationFrame(frame);
    };
    frame();
  }, [rewards.length, soundMuted]);

  const close = useCallback(() => {
    setRewards([]);
    fetch("/api/gamification", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "seen" }),
    })
      .catch(() => {})
      .finally(() => onSeen?.());
  }, [onSeen]);

  if (rewards.length === 0) return null;

  return (
    <div
      className="fixed inset-0 z-[60] bg-[#1F242B]/55 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="relative w-full max-w-md max-h-[calc(100dvh-32px)] overflow-y-auto tactile-card rounded-3xl p-5 sm:p-8 text-center space-y-4 sm:space-y-5 bg-[#FFFDF9]">
        <button
          type="button"
          onClick={close}
          aria-label="إغلاق"
          className="absolute top-3 left-3 w-11 h-11 rounded-xl bg-[#F2EADB] text-[#5C6370] flex items-center justify-center"
        >
          <X className="w-4 h-4" />
        </button>
        <div className="pt-4">
          <RafiqAvatar mood="happy" pose="celebrate" className="w-20 sm:w-24 mx-auto" />
        </div>
        <h2 className="text-2xl font-extrabold text-[#1F242B]">مبروك يا بطل!</h2>
        <div className="space-y-3">
          {rewards.map((r) =>
            r.kind === "goal" ? (
              <div key={r.id} className="p-4 rounded-2xl bg-[#146B5E]/10 border border-[#146B5E]/30">
                <div className="w-10 h-10 mx-auto mb-1.5 rounded-2xl bg-[#146B5E]/15 text-[#146B5E] flex items-center justify-center">
                  <Target className="w-5 h-5" aria-hidden="true" />
                </div>
                <div className="font-extrabold text-[#146B5E]">حققت هدف النهارده!</div>
                <div className="text-xs text-[#5C6370] mt-0.5">كمّل بكره عشان السلسلة متقطعش</div>
              </div>
            ) : (
              <div key={r.id} className="p-4 rounded-2xl bg-[#E6A817]/12 border border-[#E6A817]/40">
                <div className="w-10 h-10 mx-auto mb-1.5 rounded-2xl bg-[#E6A817]/20 text-[#9A6B16] flex items-center justify-center">
                  {r.badge?.emoji ? <span className="text-2xl leading-none">{r.badge.emoji}</span> : <Award className="w-5 h-5" aria-hidden="true" />}
                </div>
                <div className="font-extrabold text-[#9A6B16]">وسام جديد: {r.badge?.title || r.code}</div>
                {r.badge?.desc && <div className="text-xs text-[#5C6370] mt-0.5">{r.badge.desc}</div>}
              </div>
            )
          )}
        </div>
        <button
          type="button"
          onClick={close}
          className="tactile-btn tactile-btn-primary w-full py-3 rounded-2xl font-extrabold"
        >
          يلا نكمل!
        </button>
      </div>
    </div>
  );
}
