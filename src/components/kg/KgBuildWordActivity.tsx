"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Volume2 } from "lucide-react";
import { speakArabic, speakEnglishKg } from "@/lib/kg-audio";
import type { KgBuildWordRound } from "@/lib/kg-engine";
import { playFeedbackSound } from "@/lib/tts";
import { KgIllustration } from "./KgIllustration";
import { RafiqFace } from "../learn/RafiqFace";

export function KgBuildWordActivity({
  rounds,
  isKg1,
  soundMuted,
  ttsAccent,
  onNoArabicVoice,
  onComplete,
  onAnswer,
}: {
  rounds: KgBuildWordRound[];
  isKg1: boolean;
  soundMuted: boolean;
  ttsAccent: "en-US" | "en-GB";
  onNoArabicVoice: () => void;
  onComplete: (mistakes: number) => void;
  onAnswer?: (correct: boolean) => void;
}) {
  const [index, setIndex] = useState(0);
  const [slots, setSlots] = useState<Array<string | null>>([]);
  const [roundWrong, setRoundWrong] = useState(0);
  const [mistakes, setMistakes] = useState(0);
  const [shakingTileId, setShakingTileId] = useState<string | null>(null);
  const [solved, setSolved] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const current = rounds[index];

  const speakWord = useCallback(() => {
    if (!current || soundMuted) return;
    if (current.lang === "en") {
      speakEnglishKg(current.speakText, { accent: ttsAccent, slow: true, enabled: !soundMuted });
    } else {
      void speakArabic(current.speakText, { enabled: !soundMuted }).then((res) => {
        if (res.noArabicVoice) onNoArabicVoice();
      });
    }
  }, [current, soundMuted, ttsAccent, onNoArabicVoice]);

  const [prevCurrent, setPrevCurrent] = useState(current);
  if (prevCurrent !== current) {
    setPrevCurrent(current);
    if (current) {
      setSlots(Array(current.targetLetters.length).fill(null));
      setRoundWrong(0);
      setSolved(false);
      setShakingTileId(null);
      setFeedback(null);
    }
  }

  useEffect(() => {
    if (!current) return;
    speakWord();
  }, [current, speakWord]);

  if (!current) return null;

  const usedTileIds = new Set(slots.filter((s): s is string => Boolean(s)));
  const tileMap = new Map(current.bank.map((t) => [t.tileId, t]));
  const nextEmptyIdx = slots.findIndex((s) => s === null);

  const placeTile = (tileId: string, slotIdx: number) => {
    if (solved || slotIdx < 0 || slotIdx >= current.targetLetters.length) return;
    const tile = tileMap.get(tileId);
    if (!tile) return;

    const expectedChar = current.targetLetters[slotIdx];
    if (tile.ch !== expectedChar) {
      playFeedbackSound("tap", !soundMuted);
      setShakingTileId(tileId);
      setRoundWrong((w) => w + 1);
      onAnswer?.(false);
      setMistakes((m) => m + 1);
      setFeedback("الحرف ده في مكان تاني — جرّب تاني 💪");
      setTimeout(() => setShakingTileId(null), 400);
      return;
    }

    const updated = [...slots];
    updated[slotIdx] = tileId;
    setSlots(updated);
    setFeedback(null);
    playFeedbackSound("tap", !soundMuted);

    if (updated.every((s) => s !== null)) {
      setSolved(true);
      setFeedback("رائع! بنيت الكلمة! 🌟");
      onAnswer?.(true);
      playFeedbackSound("correct", !soundMuted);
      speakWord();
      setTimeout(() => {
        if (index + 1 >= rounds.length) {
          onComplete(mistakes);
        } else {
          setIndex((i) => i + 1);
        }
      }, 1050);
    }
  };

  const handleTileTap = (tileId: string) => {
    if (solved || usedTileIds.has(tileId)) return;
    if (nextEmptyIdx === -1) return;
    placeTile(tileId, nextEmptyIdx);
  };

  const handleSlotTap = (slotIdx: number) => {
    if (solved || slots[slotIdx] === null) return;
    const updated = [...slots];
    updated[slotIdx] = null;
    setSlots(updated);
  };

  const expectedNextChar =
    nextEmptyIdx !== -1 ? current.targetLetters[nextEmptyIdx] : null;
  const tileMin = isKg1 ? "min-h-[88px] min-w-[88px]" : "min-h-[72px] min-w-[72px]";

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <RafiqFace mood={solved ? "happy" : shakingTileId ? "sad" : "thinking"} className="rafiq-kg-face w-14 shrink-0 sm:w-16" />
        <p className="flex-1 text-base sm:text-lg font-extrabold text-[#1F242B]">{current.prompt}</p>
        <span className="px-3 py-1 rounded-full bg-[#F2EADB] text-xs font-extrabold text-[#5C6370]">
          {index + 1} / {rounds.length}
        </span>
      </div>

      {/* Picture + audio */}
      <div className="flex flex-col items-center gap-2 py-2">
        <button
          type="button"
          onClick={speakWord}
          className="tactile-card rounded-3xl px-8 py-4 flex items-center gap-4 bg-[#FFFDF9] hover:border-[#2457A7] cursor-pointer"
        >
          <KgIllustration word={current.text} emoji={current.emoji} size="lg" />
          <span className="w-12 h-12 rounded-2xl bg-[#2457A7]/12 text-[#2457A7] flex items-center justify-center">
            <Volume2 className="w-6 h-6" />
          </span>
        </button>
        {current.meaningAr && (
          <span className="text-sm font-bold text-[#5C6370]">{current.meaningAr}</span>
        )}
      </div>

      {/* Finished joined word banner */}
      {solved && (
        <div
          className={`text-center py-2 px-5 mx-auto w-fit rounded-2xl bg-[#146B5E]/15 border-2 border-[#146B5E] text-3xl sm:text-4xl font-extrabold text-[#146B5E] ${
            current.lang === "en" ? "font-english" : ""
          }`}
          dir={current.lang === "en" ? "ltr" : "rtl"}
          lang={current.lang}
        >
          {current.text}
        </div>
      )}

      {/* Target slots */}
      <div
        className="flex flex-wrap items-center justify-center gap-3"
        dir={current.lang === "en" ? "ltr" : "rtl"}
        lang={current.lang}
      >
        {current.targetLetters.map((_, sIdx) => {
          const tileId = slots[sIdx];
          const tile = tileId ? tileMap.get(tileId) : null;
          const isActiveSlot = !solved && sIdx === nextEmptyIdx;
          return (
            <button
              key={sIdx}
              type="button"
              data-slot-idx={sIdx}
              onClick={() => handleSlotTap(sIdx)}
              className={`${tileMin} px-4 rounded-2xl border-2 text-3xl font-extrabold flex items-center justify-center transition-all ${
                current.lang === "en" ? "font-english" : ""
              } ${
                tile
                  ? "bg-[#146B5E]/12 border-[#146B5E] text-[#1F242B] cursor-pointer"
                  : isActiveSlot
                    ? "bg-[#FFFDF9] border-[#2457A7] border-dashed ring-2 ring-[#2457A7]/25"
                    : "bg-[#F2EADB]/70 border-[#D8CBB8] border-dashed"
              }`}
            >
              {tile ? tile.ch : ""}
            </button>
          );
        })}
      </div>

      {feedback && (
        <p className={`text-center text-sm font-extrabold ${solved ? "text-[#146B5E]" : "text-[#C44A20]"}`}>
          {feedback}
        </p>
      )}

      {/* Letter bank */}
      <div
        className="flex flex-wrap items-center justify-center gap-3 pt-2"
        dir={current.lang === "en" ? "ltr" : "rtl"}
        lang={current.lang}
      >
        {current.bank.map((tile) => {
          const used = usedTileIds.has(tile.tileId);
          const isShaking = shakingTileId === tile.tileId;
          const isHint =
            !solved &&
            !used &&
            roundWrong >= 2 &&
            expectedNextChar !== null &&
            tile.ch === expectedNextChar;

          return (
            <button
              key={tile.tileId}
              type="button"
              disabled={used || solved}
              onClick={() => handleTileTap(tile.tileId)}
              onPointerUp={(e) => {
                if (used || solved) return;
                const el = document.elementFromPoint(e.clientX, e.clientY);
                const slotBtn = el?.closest("[data-slot-idx]") as HTMLElement | null;
                if (slotBtn?.dataset.slotIdx !== undefined) {
                  const targetSlot = Number(slotBtn.dataset.slotIdx);
                  if (!Number.isNaN(targetSlot) && slots[targetSlot] === null) {
                    placeTile(tile.tileId, targetSlot);
                  }
                }
              }}
              className={`tactile-card tactile-card-interactive ${tileMin} px-5 rounded-2xl text-3xl font-extrabold flex items-center justify-center cursor-pointer transition-all ${
                current.lang === "en" ? "font-english" : ""
              } ${
                used
                  ? "opacity-25 scale-90 cursor-default"
                  : isShaking
                    ? "animate-shake border-[#E6A817]"
                    : isHint
                      ? "ring-4 ring-[#146B5E] animate-pulse bg-[#146B5E]/8"
                      : "bg-[#FFFDF9]"
              }`}
            >
              {tile.ch}
            </button>
          );
        })}
      </div>
    </div>
  );
}
