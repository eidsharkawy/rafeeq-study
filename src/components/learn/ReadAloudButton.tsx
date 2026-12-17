"use client";

import React, { useEffect, useRef, useState } from "react";
import { Square, Volume2 } from "lucide-react";
import { questionSpeechSegments } from "@/lib/eight-ideas-core";
import { speakArabicAudio, speakEnglishAudio, stopSpeaking } from "@/lib/tts";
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
      stopSpeaking();
    };
  }, [prompt]);

  if (soundMuted) return null;

  const toggle = () => {
    if (speaking) {
      tokenRef.current += 1;
      stopSpeaking();
      setSpeaking(false);
      return;
    }
    stopSpeaking();
    const token = ++tokenRef.current;
    const segments = questionSpeechSegments(prompt, options, questionType);
    if (segments.length === 0) return;
    setSpeaking(true);
    void (async () => {
      for (const segment of segments) {
        if (tokenRef.current !== token) return;
        // Arabic parts: Phonon natural voice only (pending = skip, never
        // the browser robot). English parts: English pronunciation voice.
        if (segment.lang === "ar-EG") {
          await speakArabicAudio(segment.text, { waitForEnd: true, kind: "instruction" });
        } else {
          await speakEnglishAudio(segment.text, { waitForEnd: true });
        }
      }
      if (tokenRef.current === token) setSpeaking(false);
    })();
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
