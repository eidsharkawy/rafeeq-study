"use client";

import React, { useEffect, useRef } from "react";
import { useApp } from "../AppProvider";
import { playFeedbackSound } from "@/lib/tts";
import { RafiqAvatar, type RafiqMood, type RafiqPose } from "./RafiqAvatar";
import type { RafiqCharacter } from "@/lib/rafiq-companion-core";
import type { StudentThemeId } from "@/lib/student-themes";

export type { RafiqMood, RafiqPose };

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
        colors: ["#C44A20", "#E6A817", "#146B5E", "#2457A7"],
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
  pose,
  idle = true,
  character,
  studentTheme,
}: {
  mood: RafiqMood;
  className?: string;
  /** Set false for decorative/static uses (e.g. standing on the levels map). */
  feedback?: boolean;
  /**
   * Show the active child's own avatar as a small badge next to Rafiq,
   * so the child sees themselves with him while answering.
   */
  showChild?: boolean;
  pose?: RafiqPose;
  idle?: boolean;
  /** Optional character override (defaults to active student's choice). */
  character?: RafiqCharacter;
  /** Optional visual theme override (defaults to active student's theme). */
  studentTheme?: StudentThemeId;
}) {
  const { soundMuted } = useApp();
  const prevMood = useRef<RafiqMood | null>(null);

  useEffect(() => {
    const prev = prevMood.current;
    prevMood.current = mood;
    if (!feedback || prev === null || prev === mood) return;
    if (mood !== "happy" && mood !== "sad") return;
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

  // Render through RafiqAvatar so the face in questions/cards wears the
  // child's equipped accessories too, and the jump/wiggle moves the
  // whole character + accessories as one piece (see RafiqAvatar).
  // Width utilities only: the avatar box keeps the artwork's aspect
  // ratio, so height/block/centering utilities are handled here.
  const centered = (className ?? "").includes("mx-auto");
  const avatarClass =
    (className ?? "w-20 shrink-0 sm:w-24")
      .split(/\s+/)
      .filter((c) => c && !/^(sm:|md:|lg:)?h-/.test(c) && c !== "block" && c !== "mx-auto")
      .join(" ") || "w-20 shrink-0 sm:w-24";
  return (
    <span className={`relative inline-flex shrink-0 ${centered ? "mx-auto w-fit" : ""}`.trim()}>
      <RafiqAvatar
        mood={mood}
        className={avatarClass}
        showChild={showChild}
        pose={pose}
        idle={idle}
        character={character}
        studentTheme={studentTheme}
      />
    </span>
  );
}
