"use client";

import React, { useCallback, useMemo, useState } from "react";
import { speakArabic } from "@/lib/kg-audio";
import { seededRandom, type KgCountTapRound } from "@/lib/kg-engine";
import { playFeedbackSound } from "@/lib/tts";
import { RafiqFace } from "../learn/RafiqFace";

export function KgCountActivity({
  rounds,
  isKg1,
  soundMuted,
  onNoArabicVoice,
  onComplete,
  onAnswer,
}: {
  rounds: KgCountTapRound[];
  isKg1: boolean;
  soundMuted: boolean;
  onNoArabicVoice: () => void;
  onComplete: (mistakes: number) => void;
  onAnswer?: (correct: boolean) => void;
}) {
  const [index, setIndex] = useState(0);
  const [countedIndices, setCountedIndices] = useState<number[]>([]);
  const [roundWrong, setRoundWrong] = useState(0);
  const [mistakes, setMistakes] = useState(0);
  const [shakingId, setShakingId] = useState<string | null>(null);
  const [solved, setSolved] = useState(false);
  const [feedback, setFeedback] = useState<string | null>("اضغط على كل شكل لتعدّه ثم اختار الرقم");

  const current = rounds[index];

  const [prevCurrent, setPrevCurrent] = useState(current);
  if (prevCurrent !== current) {
    setPrevCurrent(current);
    setCountedIndices([]);
    setRoundWrong(0);
    setSolved(false);
    setShakingId(null);
    setFeedback(
      current?.n === 0
        ? "السلة فاضية! كام شكل موجود؟"
        : "اضغط على كل شكل لتعدّه ثم اختار الرقم"
    );
  }

  // Loose organic staggered offsets (never a dull rigid straight line)
  const itemLayout = useMemo(() => {
    if (!current || current.n === 0) return [];
    const rand = seededRandom(`layout:${current.id}`);
    return Array.from({ length: current.n }, (_, i) => ({
      id: i,
      shiftY: Math.round((rand() - 0.5) * 14),
      rot: Math.round((rand() - 0.5) * 16),
    }));
  }, [current]);

  const handleCountTap = useCallback(
    (itemIdx: number) => {
      if (solved || countedIndices.includes(itemIdx)) return;
      const next = [...countedIndices, itemIdx];
      setCountedIndices(next);
      playFeedbackSound("tap", !soundMuted);
      if (!soundMuted) {
        void speakArabic(String(next.length), { enabled: !soundMuted }).then((res) => {
          if (res.noArabicVoice) onNoArabicVoice();
        });
      }
    },
    [solved, countedIndices, soundMuted, onNoArabicVoice]
  );

  if (!current) return null;

  const handleAnswer = (optId: string) => {
    if (solved) return;
    if (optId === current.answerId) {
      setSolved(true);
      setFeedback(`شاطر! العدد ${current.arabicIndic} 🌟`);
      onAnswer?.(true);
      playFeedbackSound("correct", !soundMuted);
      if (!soundMuted) {
        void speakArabic(current.speakText, { enabled: !soundMuted }).then((res) => {
          if (res.noArabicVoice) onNoArabicVoice();
        });
      }
      setTimeout(() => {
        if (index + 1 >= rounds.length) {
          onComplete(mistakes);
        } else {
          setIndex((i) => i + 1);
        }
      }, 850);
    } else {
      playFeedbackSound("tap", !soundMuted);
      setRoundWrong((w) => w + 1);
      onAnswer?.(false);
      setMistakes((m) => m + 1);
      setShakingId(optId);
      setFeedback("عدّهم تاني بالراحة 💪");
      setTimeout(() => setShakingId(null), 400);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <RafiqFace mood={solved ? "happy" : shakingId ? "sad" : "thinking"} className="rafiq-kg-face w-14 shrink-0 sm:w-16" />
        <p className="flex-1 text-base sm:text-lg font-extrabold text-[#1F242B]">{current.prompt}</p>
        <span className="px-3 py-1 rounded-full bg-[#F2EADB] text-xs font-extrabold text-[#5C6370] shrink-0">
          {index + 1} / {rounds.length}
        </span>
      </div>

      {/* Loose counting board */}
      <div className="tactile-card rounded-3xl p-5 sm:p-6 bg-[#FFFDF9] border-2 border-[#E4D9C8] min-h-[160px] flex flex-col items-center justify-center">
        {current.n === 0 ? (
          <div className="flex flex-col items-center gap-2 py-2">
            <span className="text-6xl leading-none opacity-80">🧺</span>
            <span className="text-sm font-extrabold text-[#5C6370]">سلة فاضية — صفر!</span>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-center gap-3 sm:gap-4 max-w-md py-2">
            {itemLayout.map((item) => {
              const orderNum = countedIndices.indexOf(item.id) + 1;
              const isCounted = orderNum > 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleCountTap(item.id)}
                  style={{ transform: `translateY(${item.shiftY}px) rotate(${item.rot}deg)` }}
                  className={`relative w-14 h-14 sm:w-16 sm:h-16 rounded-2xl flex items-center justify-center text-4xl sm:text-5xl transition-transform cursor-pointer ${
                    isCounted
                      ? "bg-[#146B5E]/12 ring-2 ring-[#146B5E] scale-105"
                      : "hover:scale-110 active:scale-95"
                  }`}
                >
                  <span>{current.emoji}</span>
                  {isCounted && (
                    <span className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-[#146B5E] text-[#FFFDF9] text-xs font-extrabold flex items-center justify-center shadow">
                      {orderNum}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {feedback && (
        <p className={`text-center text-sm font-extrabold ${solved ? "text-[#146B5E]" : "text-[#5C6370]"}`}>
          {feedback}
        </p>
      )}

      {/* Number options */}
      <div
        className={`grid gap-3 ${
          current.options.length === 3 ? "grid-cols-3" : "grid-cols-2 sm:grid-cols-4"
        }`}
      >
        {current.options.map((opt) => {
          const isAnswer = opt.id === current.answerId;
          const isHint = !solved && roundWrong >= 2 && isAnswer;
          const isSolved = solved && isAnswer;
          const isShaking = shakingId === opt.id;

          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => handleAnswer(opt.id)}
              className={`tactile-card tactile-card-interactive ${
                isKg1 ? "min-h-[96px]" : "min-h-[80px]"
              } rounded-3xl p-3 flex flex-col items-center justify-center gap-1 cursor-pointer transition-all ${
                isShaking ? "animate-shake" : ""
              } ${
                isSolved
                  ? "ring-4 ring-[#146B5E] bg-[#146B5E]/12 scale-105"
                  : isHint
                    ? "ring-4 ring-[#146B5E]/70 animate-pulse bg-[#146B5E]/5"
                    : "bg-[#FFFDF9]"
              }`}
            >
              <span className="font-english text-3xl sm:text-4xl font-extrabold text-[#1F242B]" dir="ltr">
                {opt.label}
              </span>
              {opt.sublabel && (
                <span className="text-lg font-extrabold text-[#2457A7]">{opt.sublabel}</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
