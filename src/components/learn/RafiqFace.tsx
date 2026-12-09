"use client";

import React, { useEffect, useRef, useState } from "react";
import thinkingFace from "../../../assets/رفيق بيفكر.png";
import happyFace from "../../../assets/رفيق فرحان بالإجابة الصح.png";
import sadFace from "../../../assets/رفيق حزين بالإجابة الغلط.png";
import girlThinkingFace from "../../../assets/رفيقة بتفكر.png";
import girlHappyFace from "../../../assets/رفيقة فرحانة بالإجابة الصح.png";
import girlSadFace from "../../../assets/رفيقة حزينة بالإجابة الغلط.png";
import type { RafiqCharacter } from "@/lib/rafiq-companion-core";
import { useApp } from "../AppProvider";
import { playFeedbackSound } from "@/lib/tts";

export type RafiqMood = "thinking" | "happy" | "sad";

const FACES: Record<RafiqCharacter, Record<RafiqMood, typeof thinkingFace>> = {
  boy: { thinking: thinkingFace, happy: happyFace, sad: sadFace },
  girl: { thinking: girlThinkingFace, happy: girlHappyFace, sad: girlSadFace },
};

// Small confetti bursts are throttled globally so rapid correct answers
// (match pairs, KG tapping) celebrate without flooding the screen.
let lastConfettiAt = 0;

function smallConfettiBurst() {
  const now = Date.now();
  if (now - lastConfettiAt < 900) return;
  lastConfettiAt = now;
  import("canvas-confetti")
    .then((mod) =>
      mod.default({
        particleCount: 26,
        spread: 55,
        startVelocity: 24,
        scalar: 0.8,
        origin: { y: 0.55 },
        colors: ["#E05A2B", "#E6A817", "#146B5E", "#2457A7"],
        disableForReducedMotion: true,
      })
    )
    .catch(() => {});
}

/**
 * Rafiq's face next to a question: thinking while answering,
 * happy on a correct answer, sad on a wrong one (phase 4: he now moves,
 * makes a soft WebAudio sound, and throws a little confetti on correct).
 *
 * Feedback fires only on a mood *transition* after mount, so result lists
 * that render many happy/sad faces at once stay quiet, and nothing plays
 * before the child has interacted with the page. The sound respects the
 * existing mute toggle (AppProvider soundMuted / settings.soundEnabled);
 * playFeedbackSound de-duplicates against games that already play the
 * same sound themselves, so it is never heard twice.
 */
export function RafiqFace({
  mood,
  className,
  feedback = true,
  showChild = true,
}: {
  mood: RafiqMood;
  className?: string;
  /** Set false for decorative/static uses (e.g. standing on the levels map). */
  feedback?: boolean;
  /**
   * Show the active child's own avatar (emoji from their profile) as a
   * small badge next to Rafiq, so the child sees themselves with him
   * while answering. Applies everywhere RafiqFace is used (foundation
   * cards/quiz included); set false to hide it.
   */
  showChild?: boolean;
}) {
  const { soundMuted, activeChild, character } = useApp();
  const prevMood = useRef<RafiqMood | null>(null);
  const [animKey, setAnimKey] = useState(0);

  useEffect(() => {
    const prev = prevMood.current;
    prevMood.current = mood;
    if (!feedback || prev === null || prev === mood) return;
    if (mood !== "happy" && mood !== "sad") return;
    setAnimKey((k) => k + 1);
    // The floating companion reacts to the same correct/wrong moment.
    try {
      window.dispatchEvent(new CustomEvent("rafiq:mood", { detail: { mood } }));
    } catch { /* non-browser render */ }
    const interacted =
      typeof navigator === "undefined" ||
      !("userActivation" in navigator) ||
      navigator.userActivation.hasBeenActive;
    if (!interacted) return;
    playFeedbackSound(mood === "happy" ? "correct" : "wrong", !soundMuted);
    if (mood === "happy") smallConfettiBurst();
  }, [mood, feedback, soundMuted]);

  const face = FACES[character][mood];
  const animClass =
    animKey === 0 ? "" : mood === "happy" ? "rafiq-pop" : mood === "sad" ? "rafiq-wiggle" : "";
  const childAvatar = showChild ? activeChild?.avatar?.trim() : "";
  const centered = (className ?? "").includes("mx-auto");
  return (
    <span
      className={`relative inline-flex shrink-0 ${centered ? "mx-auto w-fit" : ""}`.trim()}
    >
      <img
        key={animKey}
        src={face.src}
        alt=""
        aria-hidden="true"
        className={`${className ?? "w-20 shrink-0 sm:w-24"} ${animClass}`.trim()}
      />
      {childAvatar ? (
        <span
          role="img"
          aria-label={`صورة ${activeChild?.name || "الطفل"}`}
          title={activeChild?.name || undefined}
          className="absolute -bottom-1 -left-1 flex h-9 w-9 items-center justify-center rounded-full border-2 border-[#E4D9C8] bg-[#FFFDF9] text-lg shadow-sm select-none"
        >
          {childAvatar}
        </span>
      ) : null}
    </span>
  );
}
