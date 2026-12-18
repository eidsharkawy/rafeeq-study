"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Volume2 } from "lucide-react";
import { speakArabic, speakEnglishKg } from "@/lib/kg-audio";
import type { KgPictureQuizRound } from "@/lib/kg-engine";
import { playFeedbackSound } from "@/lib/tts";
import { KgIllustration } from "./KgIllustration";
import { RafiqFace } from "../learn/RafiqFace";

export function KgPictureQuizActivity({
  rounds,
  isKg1,
  soundMuted,
  ttsAccent,
  onNoArabicVoice,
  onComplete,
  onAnswer,
}: {
  rounds: KgPictureQuizRound[];
  isKg1: boolean;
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
    setShakingId(null);
    setFeedback(null);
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

  const handleChoose = (optId: string) => {
    if (solved) return;
    if (optId === current.answerId) {
      setSolved(true);
      setFeedback("برافو! إجابة صحيحة 🌟");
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

  const minTileClass = isKg1 ? "min-h-[104px]" : "min-h-[88px]";

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <RafiqFace mood={solved ? "happy" : shakingId ? "sad" : "thinking"} className="rafiq-kg-face w-14 shrink-0 sm:w-16" />
        <p className="flex-1 text-base sm:text-lg font-extrabold text-[#1F242B]">{current.prompt}</p>
        <span className="px-3 py-1 rounded-full bg-[#F2EADB] text-xs font-extrabold text-[#5C6370] shrink-0">
          {index + 1} / {rounds.length}
        </span>
      </div>

      {/* Main Prompt Card */}
      <div className="tactile-card rounded-3xl p-5 bg-[#FFFDF9] flex flex-row items-center justify-center gap-3 sm:gap-4">
        {current.subkind === "letter_form" && current.shownWord ? (
          <div
            className="w-28 h-28 sm:w-32 sm:h-32 rounded-3xl bg-[#FAF6EE] border-2 border-[#E4D9C8] flex items-center justify-center text-6xl font-extrabold text-[#146B5E] shrink-0"
            dir="rtl"
            lang="ar"
          >
            {current.shownWord}
          </div>
        ) : (
          current.subkind !== "word_to_pic" && (
            <KgIllustration
              picture={current.picture}
              word={current.speakText}
              emoji={current.emoji}
              size="xl"
            />
          )
        )}

        <div className="flex flex-col items-center gap-2 text-center">
          {current.subkind === "word_to_pic" && current.shownWord && (
            <div className="space-y-0.5">
              <div
                className={`text-3xl sm:text-4xl font-extrabold text-[#1F242B] ${
                  current.speakLang === "en" ? "font-english" : ""
                }`}
                dir={current.speakLang === "en" ? "ltr" : "rtl"}
                lang={current.speakLang}
              >
                {current.shownWord}
              </div>
              {current.shownMeaningAr && (
                <div className="text-sm font-bold text-[#5C6370]">{current.shownMeaningAr}</div>
              )}
            </div>
          )}

          {current.subkind === "pic_tick_cross" && current.shownWord && (
            <div className="px-5 py-2 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8]">
              <span
                className={`text-2xl sm:text-3xl font-extrabold text-[#2457A7] ${
                  current.speakLang === "en" ? "font-english" : ""
                }`}
                dir={current.speakLang === "en" ? "ltr" : "rtl"}
                lang={current.speakLang}
              >
                {current.shownWord}
              </span>
            </div>
          )}

          {(current.subkind === "pic_first_letter" || current.subkind === "pic_last_letter") &&
            current.maskedWord && (
              <div className="space-y-1">
                <div
                  className={`text-3xl sm:text-4xl font-extrabold tracking-wide text-[#2457A7] ${
                    current.speakLang === "en" ? "font-english" : ""
                  }`}
                  dir={current.speakLang === "en" ? "ltr" : "rtl"}
                  lang={current.speakLang}
                >
                  {current.maskedWord}
                </div>
                {current.shownMeaningAr && (
                  <div className="text-xs font-bold text-[#5C6370]">{current.shownMeaningAr}</div>
                )}
              </div>
            )}

          <button
            type="button"
            onClick={speakTarget}
            aria-label="اسمع النطق"
            className={`tactile-btn tactile-btn-soft min-h-[56px] px-5 py-2.5 rounded-2xl inline-flex items-center gap-2 text-sm font-extrabold text-[#2457A7] cursor-pointer ${
              speaking ? "speaking-pulse" : ""
            }`}
          >
            <Volume2 className="w-5 h-5" />
            <span>اسمع</span>
          </button>
        </div>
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

      {/* Options Grid */}
      <div
        className={`grid gap-3 ${
          current.options.length === 2
            ? "grid-cols-2"
            : current.options.length === 3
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
              {current.subkind === "word_to_pic" ? (
                <KgIllustration
                  picture={opt.picture}
                  word={opt.label}
                  emoji={opt.emoji}
                  size="lg"
                />
              ) : (
                <>
                  <span
                    className={`font-extrabold text-[#1F242B] ${
                      current.subkind === "pic_first_letter" ||
                      current.subkind === "pic_last_letter" ||
                      current.subkind === "pic_haraka" ||
                      current.subkind === "letter_form" ||
                      current.subkind === "pic_tick_cross"
                        ? "text-3xl sm:text-4xl"
                        : "text-xl sm:text-2xl"
                    } ${opt.lang === "en" ? "font-english" : ""}`}
                    dir={opt.dir || "rtl"}
                    lang={opt.lang}
                  >
                    {opt.label}
                  </span>
                  {opt.sublabel && (
                    <span className="text-xs sm:text-sm font-bold text-[#5C6370]">
                      {opt.sublabel}
                    </span>
                  )}
                </>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
