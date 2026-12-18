"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Volume2 } from "lucide-react";
import { speakArabic, speakEnglishKg } from "@/lib/kg-audio";
import type { KgListenTapRound } from "@/lib/kg-engine";
import { playFeedbackSound } from "@/lib/tts";
import { KgIllustration } from "./KgIllustration";
import { RafiqFace } from "../learn/RafiqFace";

export function KgListenTapActivity({
  rounds,
  isKg1,
  arabicVoiceAvailable,
  soundMuted,
  ttsAccent,
  onNoArabicVoice,
  onComplete,
  onAnswer,
}: {
  rounds: KgListenTapRound[];
  isKg1: boolean;
  arabicVoiceAvailable: boolean;
  soundMuted: boolean;
  ttsAccent: "en-US" | "en-GB";
  onNoArabicVoice: () => void;
  onComplete: (mistakes: number) => void;
  onAnswer?: (correct: boolean) => void;
}) {
  const [index, setIndex] = useState(0);
  const [roundWrong, setRoundWrong] = useState(0);
  const [totalMistakes, setTotalMistakes] = useState(0);
  const [shakingId, setShakingId] = useState<string | null>(null);
  const [solved, setSolved] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [speaking, setSpeaking] = useState(false);

  const current = rounds[index];

  const speakTarget = useCallback(() => {
    if (!current || soundMuted) return;
    setSpeaking(true);
    if (current.speakLang === "en") {
      speakEnglishKg(current.speakText, {
        accent: ttsAccent,
        slow: true,
        enabled: !soundMuted,
        onEnd: () => setSpeaking(false),
      });
    } else {
      void speakArabic(current.speakText, {
        enabled: !soundMuted,
        onEnd: () => setSpeaking(false),
      }).then((res) => {
        if (res.noArabicVoice) {
          setSpeaking(false);
          onNoArabicVoice();
        }
      });
    }
  }, [current, soundMuted, ttsAccent, onNoArabicVoice]);

  const [prevCurrent, setPrevCurrent] = useState(current);
  if (prevCurrent !== current) {
    setPrevCurrent(current);
    if (current) {
    setRoundWrong(0);
    setSolved(false);
    setFeedback(null);
    setShakingId(null);
    }
  }

  // النطق يبدأ بعد رسم الجولة مباشرة (جدولة زمنية زي باقي الألعاب)،
  // فحالة «بيتكلم» ما تتحدثش بشكل متزامن جوه جسم الـeffect نفسه.
  useEffect(() => {
    if (!current) return;
    const t = setTimeout(() => speakTarget(), 0);
    return () => clearTimeout(t);
  }, [current, speakTarget]);

  if (!current) return null;

  const showArabicVisualFallback =
    current.speakLang === "ar" && (!arabicVoiceAvailable || soundMuted);
  const isFirstLetter = current.kind === "first_letter";

  const handleChoose = (optId: string) => {
    if (solved) return;
    if (optId === current.answerId) {
      setSolved(true);
      setFeedback("أحسنت! 🌟");
      onAnswer?.(true);
      playFeedbackSound("correct", !soundMuted);
      setTimeout(() => {
        if (index + 1 >= rounds.length) {
          onComplete(totalMistakes);
        } else {
          setIndex((i) => i + 1);
        }
      }, 750);
    } else {
      playFeedbackSound("tap", !soundMuted);
      setRoundWrong((w) => w + 1);
      onAnswer?.(false);
      setTotalMistakes((m) => m + 1);
      setShakingId(optId);
      setFeedback("جرّب تاني 💪");
      setTimeout(() => setShakingId(null), 400);
    }
  };

  const minTileClass = isKg1 ? "min-h-[104px]" : "min-h-[84px]";

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <RafiqFace mood={solved ? "happy" : shakingId ? "sad" : "thinking"} className="rafiq-kg-face w-14 shrink-0 sm:w-16" />
        <p className="flex-1 text-base sm:text-lg font-extrabold text-[#1F242B]">{current.prompt}</p>
        <span className="px-3 py-1 rounded-full bg-[#F2EADB] text-xs font-extrabold text-[#5C6370] shrink-0">
          {index + 1} / {rounds.length}
        </span>
      </div>

      {/* Prompt / Speaker card */}
      <div className="flex flex-wrap items-center justify-center gap-4 py-2">
        <button
          type="button"
          onClick={speakTarget}
          aria-label="اسمع الصوت"
          className={`tactile-btn tactile-btn-primary min-h-[88px] min-w-[88px] px-6 py-4 rounded-3xl flex flex-col items-center justify-center gap-1 cursor-pointer ${
            speaking ? "speaking-pulse" : ""
          }`}
        >
          <Volume2 className="w-9 h-9" />
          <span className="text-xs font-extrabold">اسمع</span>
        </button>

        {(isFirstLetter || showArabicVisualFallback) && (
          <div className="tactile-card rounded-3xl px-6 py-4 flex items-center gap-3 bg-[#FFFDF9]">
            {current.visualFallback.emoji && (
              <KgIllustration
                word={current.speakText}
                label={current.visualFallback.label}
                emoji={current.visualFallback.emoji}
                size="md"
              />
            )}
            {current.visualFallback.hex && (
              <span
                className="w-12 h-12 rounded-2xl border-[3px] border-[#1F242B] shrink-0 shadow-sm"
                style={{ backgroundColor: current.visualFallback.hex }}
              />
            )}
            {current.visualFallback.svg && (
              <div
                className="w-14 h-14 shrink-0"
                dangerouslySetInnerHTML={{ __html: current.visualFallback.svg }}
              />
            )}
            <span
              className={`text-2xl sm:text-3xl font-extrabold text-[#1F242B] ${
                current.visualFallback.lang === "en" ? "font-english" : ""
              }`}
              dir={current.visualFallback.dir || "rtl"}
              lang={current.visualFallback.lang}
            >
              {current.visualFallback.wordMasked || current.visualFallback.label}
            </span>
          </div>
        )}
      </div>

      {feedback && (
        <p
          className={`text-center text-sm sm:text-base font-extrabold ${
            solved ? "text-[#146B5E]" : "text-[#C44A20]"
          }`}
        >
          {feedback}
        </p>
      )}

      {/* Options */}
      <div
        className={`grid gap-3 ${
          current.options.length === 3
            ? "grid-cols-3"
            : "grid-cols-2"
        }`}
      >
        {current.options.map((opt) => {
          const isAnswer = opt.id === current.answerId;
          const showHint = !solved && roundWrong >= 2 && isAnswer;
          const isShaking = shakingId === opt.id;
          const isSolvedChoice = solved && isAnswer;

          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => handleChoose(opt.id)}
              className={`tactile-card tactile-card-interactive ${minTileClass} rounded-3xl p-4 flex flex-col items-center justify-center gap-2 cursor-pointer transition-all ${
                isShaking ? "animate-shake border-[#E6A817]" : ""
              } ${
                isSolvedChoice
                  ? "ring-4 ring-[#146B5E] bg-[#146B5E]/10 scale-[1.02]"
                  : showHint
                    ? "ring-4 ring-[#146B5E]/70 animate-pulse bg-[#146B5E]/5"
                    : "bg-[#FFFDF9]"
              }`}
            >
              {opt.hex ? (
                <span
                  className="w-16 h-16 rounded-2xl border-[3px] border-[#1F242B] shadow-sm"
                  style={{ backgroundColor: opt.hex }}
                />
              ) : opt.svg ? (
                <div
                  className="w-16 h-16"
                  dangerouslySetInnerHTML={{ __html: opt.svg }}
                />
              ) : opt.picture || opt.emoji ? (
                <KgIllustration
                  picture={opt.picture}
                  word={opt.label}
                  emoji={opt.emoji}
                  size="lg"
                />
              ) : null}

              <span
                className={`font-extrabold text-[#1F242B] ${
                  opt.emoji || opt.svg || opt.hex ? "text-lg sm:text-xl" : "text-3xl sm:text-4xl"
                } ${opt.lang === "en" ? "font-english" : ""}`}
                dir={opt.dir || "rtl"}
                lang={opt.lang}
              >
                {opt.label}
              </span>

              {opt.sublabel && (
                <span className="text-sm font-bold text-[#5C6370]" dir={opt.dir || "rtl"}>
                  {opt.sublabel}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
