"use client";

import React, { useEffect, useRef, useState } from "react";
import { Square, Volume2 } from "lucide-react";
import { questionSpeechSegments } from "@/lib/eight-ideas-core";
import { stopSpeaking } from "@/lib/tts";
import { useApp } from "../AppProvider";

/**
 * «اسمع السؤال»: reads the prompt and the options aloud, Arabic parts with an
 * Arabic voice and English parts with an English voice. Stops any other app
 * audio first (word pronunciation / Rafiq) so voices never overlap, and a
 * second tap stops the reading.
 */
export function ReadAloudButton({
  prompt,
  options,
  questionType,
}: {
  prompt: string;
  options: string[];
  questionType?: string;
}) {
  const { soundMuted, kidsMode } = useApp();
  const [speaking, setSpeaking] = useState(false);
  const tokenRef = useRef(0);

  useEffect(() => {
    return () => {
      tokenRef.current += 1;
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [prompt]);

  if (soundMuted) return null;

  const toggle = () => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    if (speaking) {
      tokenRef.current += 1;
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    stopSpeaking();
    const token = ++tokenRef.current;
    const segments = questionSpeechSegments(prompt, options, questionType);
    if (segments.length === 0) return;
    const voices = window.speechSynthesis.getVoices();
    setSpeaking(true);
    segments.forEach((segment, i) => {
      const utterance = new SpeechSynthesisUtterance(segment.text);
      utterance.lang = segment.lang;
      utterance.rate = segment.lang === "ar-EG" ? 0.92 : 0.85;
      const voice =
        voices.find((v) => v.lang.toLowerCase().startsWith(segment.lang.slice(0, 2))) || null;
      if (voice) utterance.voice = voice;
      if (i === segments.length - 1) {
        utterance.onend = () => {
          if (tokenRef.current === token) setSpeaking(false);
        };
        utterance.onerror = utterance.onend;
      }
      window.speechSynthesis.speak(utterance);
    });
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={speaking}
      data-testid="read-aloud"
      className={`inline-flex items-center gap-1.5 rounded-full font-extrabold cursor-pointer transition-colors ${
        kidsMode ? "px-4 py-2.5 text-sm min-h-[48px]" : "px-3 py-1.5 text-xs min-h-[40px]"
      } ${
        speaking
          ? "bg-[#C44A20] text-[#FFFDF9]"
          : "bg-[#2457A7]/10 text-[#2457A7] hover:bg-[#2457A7]/20"
      }`}
    >
      {speaking ? <Square className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
      <span>{speaking ? "وقّف القراءة" : "اسمع السؤال"}</span>
    </button>
  );
}
