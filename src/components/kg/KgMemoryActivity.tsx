"use client";

import React, { useEffect, useState } from "react";
import { speakArabic, speakEnglishKg } from "@/lib/kg-audio";
import type { KgMemoryCard, KgMemoryRound } from "@/lib/kg-engine";
import { playFeedbackSound } from "@/lib/tts";
import { KgIllustration } from "./KgIllustration";
import { RafiqFace } from "../learn/RafiqFace";

export function KgMemoryActivity({
  rounds,
  isKg1,
  soundMuted,
  ttsAccent,
  onNoArabicVoice,
  onComplete,
}: {
  rounds: KgMemoryRound[];
  isKg1: boolean;
  soundMuted: boolean;
  ttsAccent: "en-US" | "en-GB";
  onNoArabicVoice: () => void;
  onComplete: (mistakes: number) => void;
}) {
  const round = rounds[0];
  const [flippedIds, setFlippedIds] = useState<string[]>([]);
  const [matchedPairIds, setMatchedPairIds] = useState<string[]>([]);
  const [totalFlips, setTotalFlips] = useState(0);
  const [busy, setBusy] = useState(false);
  const [lastMatch, setLastMatch] = useState<boolean | null>(null);

  useEffect(() => {
    setFlippedIds([]);
    setMatchedPairIds([]);
    setTotalFlips(0);
    setBusy(false);
    setLastMatch(null);
  }, [round]);

  if (!round) return null;

  const speakCard = (card: KgMemoryCard) => {
    if (soundMuted) return;
    if (card.speakLang === "en") {
      speakEnglishKg(card.speakText, { accent: ttsAccent, slow: true, enabled: !soundMuted });
    } else {
      void speakArabic(card.speakText, { enabled: !soundMuted }).then((res) => {
        if (res.noArabicVoice) onNoArabicVoice();
      });
    }
  };

  const handleFlip = (card: KgMemoryCard) => {
    if (busy || matchedPairIds.includes(card.pairId) || flippedIds.includes(card.cardId)) {
      return;
    }

    const nextFlips = totalFlips + 1;
    setTotalFlips(nextFlips);
    playFeedbackSound("tap", !soundMuted);

    const nextFlipped = [...flippedIds, card.cardId];
    setFlippedIds(nextFlipped);

    if (nextFlipped.length < 2) return;

    const firstCard = round.cards.find((c) => c.cardId === nextFlipped[0]);
    if (!firstCard) return;

    if (firstCard.pairId === card.pairId) {
      setLastMatch(true);
      const nextMatched = [...matchedPairIds, card.pairId];
      setMatchedPairIds(nextMatched);
      setFlippedIds([]);
      playFeedbackSound("correct", !soundMuted);
      speakCard(card);

      if (nextMatched.length >= round.pairsCount) {
        const mistakes = Math.max(0, nextFlips - round.pairsCount * 2);
        setTimeout(() => onComplete(mistakes), 750);
      }
    } else {
      setLastMatch(false);
      setBusy(true);
      setTimeout(() => {
        setFlippedIds([]);
        setBusy(false);
      }, 850);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <RafiqFace
            mood={lastMatch === null ? "thinking" : lastMatch ? "happy" : "sad"}
            className="w-14 shrink-0 sm:w-16"
          />
          <p className="text-base sm:text-lg font-extrabold text-[#1F242B]">{round.prompt}</p>
        </div>
        <span className="px-3 py-1 rounded-full bg-[#F2EADB] text-xs font-extrabold text-[#5C6370]">
          {matchedPairIds.length} / {round.pairsCount}
        </span>
      </div>

      <div
        className={`grid gap-3 ${
          round.cards.length <= 6
            ? "grid-cols-2 sm:grid-cols-3"
            : "grid-cols-3 sm:grid-cols-4"
        }`}
      >
        {round.cards.map((card) => {
          const isMatched = matchedPairIds.includes(card.pairId);
          const isRevealed = isMatched || flippedIds.includes(card.cardId);

          return (
            <button
              key={card.cardId}
              type="button"
              onClick={() => handleFlip(card)}
              className={`tactile-card ${
                isKg1 ? "min-h-[112px]" : "min-h-[96px]"
              } rounded-3xl p-3 flex flex-col items-center justify-center gap-1 cursor-pointer transition-all ${
                isMatched
                  ? "ring-4 ring-[#146B5E] bg-[#146B5E]/12"
                  : isRevealed
                    ? "ring-3 ring-[#2457A7] bg-[#FFFDF9]"
                    : "bg-gradient-to-br from-[#F2EADB] to-[#E9DCC6] hover:border-[#2457A7]"
              }`}
            >
              {!isRevealed ? (
                <span className="text-3xl font-extrabold text-[#B87D00]">⭐</span>
              ) : (
                <>
                  {card.hex ? (
                    <span
                      className="w-12 h-12 rounded-2xl border-[3px] border-[#1F242B] shadow-sm"
                      style={{ backgroundColor: card.hex }}
                    />
                  ) : card.svg ? (
                    <div className="w-12 h-12" dangerouslySetInnerHTML={{ __html: card.svg }} />
                  ) : card.picture || card.emoji ? (
                    <KgIllustration
                      picture={card.picture}
                      word={card.speakText}
                      label={card.label}
                      emoji={card.emoji}
                      size="md"
                    />
                  ) : null}

                  {card.label && (
                    <span
                      className={`font-extrabold text-[#1F242B] text-center ${
                        card.emoji ? "text-base sm:text-lg" : "text-2xl sm:text-3xl"
                      } ${card.lang === "en" ? "font-english" : ""}`}
                      dir={card.dir || "rtl"}
                      lang={card.lang}
                    >
                      {card.label}
                    </span>
                  )}

                  {card.sublabel && (
                    <span className="text-xs font-bold text-[#5C6370]" dir={card.dir || "rtl"}>
                      {card.sublabel}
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
