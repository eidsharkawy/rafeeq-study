"use client";

import React, { useMemo, useRef, useState } from "react";
import { Check } from "lucide-react";
import { speakArabic, speakEnglishKg } from "@/lib/kg-audio";
import type { KgMatchRound, KgOption } from "@/lib/kg-engine";
import { playFeedbackSound } from "@/lib/tts";
import { KgIllustration } from "./KgIllustration";
import { RafiqFace } from "../learn/RafiqFace";

const MATCH_COLORS = [
  "bg-[#146B5E]/12 border-[#146B5E]",
  "bg-[#2457A7]/12 border-[#2457A7]",
  "bg-[#E6A817]/18 border-[#E6A817]",
  "bg-[#C44A20]/12 border-[#C44A20]",
  "bg-[#6D3FA6]/12 border-[#6D3FA6]",
];

export function KgMatchActivity({
  rounds,
  isKg1,
  soundMuted,
  ttsAccent,
  onNoArabicVoice,
  onComplete,
  onAnswer,
}: {
  rounds: KgMatchRound[];
  isKg1: boolean;
  soundMuted: boolean;
  ttsAccent: "en-US" | "en-GB";
  onNoArabicVoice: () => void;
  onComplete: (mistakes: number) => void;
  onAnswer?: (correct: boolean) => void;
}) {
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<{ side: "left" | "right"; id: string } | null>(null);
  const [matchedIds, setMatchedIds] = useState<string[]>([]);
  const [mistakes, setMistakes] = useState(0);
  const [wrongCountOnSelected, setWrongCountOnSelected] = useState(0);
  const [shakingKey, setShakingKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>("اضغط على بطاقة ثم اضغط على اللي تناسبها");
  const dragOrigin = useRef<{ side: "left" | "right"; id: string; x: number; y: number } | null>(null);

  const current = rounds[index];
  const pairMap = useMemo(() => {
    const m = new Map<string, (typeof current.pairs)[number]>();
    if (current) {
      for (const p of current.pairs) m.set(p.id, p);
    }
    return m;
  }, [current]);

  if (!current) return null;

  const tryPair = (sideA: "left" | "right", idA: string, sideB: "left" | "right", idB: string) => {
    if (sideA === sideB) {
      setSelected({ side: sideB, id: idB });
      setWrongCountOnSelected(0);
      return;
    }
    if (idA === idB) {
      const nextMatched = [...matchedIds, idA];
      setMatchedIds(nextMatched);
      setSelected(null);
      setWrongCountOnSelected(0);
      setFeedback("توصيل صحيح! ✨");
      onAnswer?.(true);
      playFeedbackSound("correct", !soundMuted);

      const pair = pairMap.get(idA);
      if (pair && !soundMuted) {
        if (pair.speakLang === "en") {
          speakEnglishKg(pair.speakText, { accent: ttsAccent, slow: true, enabled: !soundMuted });
        } else {
          void speakArabic(pair.speakText, { enabled: !soundMuted }).then((res) => {
            if (res.noArabicVoice) onNoArabicVoice();
          });
        }
      }

      if (nextMatched.length >= current.pairs.length) {
        setTimeout(() => {
          if (index + 1 >= rounds.length) {
            onComplete(mistakes);
          } else {
            setIndex((i) => i + 1);
            setMatchedIds([]);
            setSelected(null);
            setWrongCountOnSelected(0);
          }
        }, 700);
      }
    } else {
      playFeedbackSound("tap", !soundMuted);
      onAnswer?.(false);
      setMistakes((m) => m + 1);
      setWrongCountOnSelected((w) => w + 1);
      setShakingKey(`${sideB}:${idB}`);
      setFeedback("جرّب تاني 💪");
      setTimeout(() => setShakingKey(null), 400);
    }
  };

  const handleCardTap = (side: "left" | "right", id: string) => {
    if (matchedIds.includes(id)) return;
    if (!selected) {
      setSelected({ side, id });
      setWrongCountOnSelected(0);
      playFeedbackSound("tap", !soundMuted);
      return;
    }
    if (selected.side === side && selected.id === id) {
      setSelected(null);
      setWrongCountOnSelected(0);
      return;
    }
    tryPair(selected.side, selected.id, side, id);
  };

  const renderCardBody = (opt: KgOption) => (
    <div className="flex flex-col items-center justify-center gap-1.5 text-center">
      {opt.hex ? (
        <span
          className="w-14 h-14 rounded-2xl border-[3px] border-[#1F242B] shadow-sm"
          style={{ backgroundColor: opt.hex }}
        />
      ) : opt.svg ? (
        <div className="w-14 h-14" dangerouslySetInnerHTML={{ __html: opt.svg }} />
      ) : opt.picture || opt.emoji ? (
        <KgIllustration picture={opt.picture} word={opt.label} emoji={opt.emoji} size="md" />
      ) : null}

      {opt.label && opt.label !== opt.emoji && (
        <span
          className={`font-extrabold text-[#1F242B] ${
            opt.emoji || opt.hex || opt.svg ? "text-base sm:text-lg" : "text-2xl sm:text-3xl"
          } ${opt.lang === "en" ? "font-english" : ""}`}
          dir={opt.dir || "rtl"}
          lang={opt.lang}
        >
          {opt.label}
        </span>
      )}
      {opt.sublabel && (
        <span className="text-xs font-bold text-[#5C6370]" dir={opt.dir || "rtl"}>
          {opt.sublabel}
        </span>
      )}
    </div>
  );

  const minH = isKg1 ? "min-h-[96px]" : "min-h-[80px]";

  const renderColumn = (items: KgOption[], side: "left" | "right") => (
    <div className="space-y-3">
      {items.map((opt) => {
        const matchIdx = matchedIds.indexOf(opt.id);
        const isMatched = matchIdx !== -1;
        const isSelected = selected?.side === side && selected.id === opt.id;
        const isHint =
          !isMatched &&
          wrongCountOnSelected >= 2 &&
          selected &&
          selected.side !== side &&
          selected.id === opt.id;
        const isShaking = shakingKey === `${side}:${opt.id}`;

        return (
          <button
            key={`${side}-${opt.id}`}
            type="button"
            data-match-side={side}
            data-match-id={opt.id}
            disabled={isMatched}
            onPointerDown={(e) => {
              if (!isMatched) {
                dragOrigin.current = { side, id: opt.id, x: e.clientX, y: e.clientY };
              }
            }}
            onPointerUp={(e) => {
              const orig = dragOrigin.current;
              dragOrigin.current = null;
              if (!orig) return;
              const dist = Math.hypot(e.clientX - orig.x, e.clientY - orig.y);
              if (dist >= 24) {
                const el = document.elementFromPoint(e.clientX, e.clientY);
                const btn = el?.closest("[data-match-id]") as HTMLElement | null;
                const targetSide = btn?.dataset.matchSide as "left" | "right" | undefined;
                const targetId = btn?.dataset.matchId;
                if (targetSide && targetId && targetSide !== orig.side && !matchedIds.includes(targetId)) {
                  tryPair(orig.side, orig.id, targetSide, targetId);
                }
              }
            }}
            onClick={() => handleCardTap(side, opt.id)}
            className={`w-full tactile-card ${minH} rounded-3xl p-3 sm:p-4 flex items-center justify-center relative cursor-pointer transition-all ${
              isShaking ? "animate-shake" : ""
            } ${
              isMatched
                ? `${MATCH_COLORS[matchIdx % MATCH_COLORS.length]} opacity-90 cursor-default`
                : isSelected
                  ? "ring-4 ring-[#2457A7] bg-[#2457A7]/8 scale-[1.02]"
                  : isHint
                    ? "ring-4 ring-[#146B5E] animate-pulse bg-[#146B5E]/8"
                    : "bg-[#FFFDF9] hover:border-[#2457A7]"
            }`}
          >
            {renderCardBody(opt)}
            {isMatched && (
              <span className="absolute top-2 left-2 w-6 h-6 rounded-full bg-[#146B5E] text-[#FFFDF9] flex items-center justify-center">
                <Check className="w-3.5 h-3.5" />
              </span>
            )}
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <RafiqFace mood={shakingKey ? "sad" : feedback === "توصيل صحيح! ✨" ? "happy" : "thinking"} className="rafiq-kg-face w-14 shrink-0 sm:w-16" />
        <p className="flex-1 text-base sm:text-lg font-extrabold text-[#1F242B]">{current.prompt}</p>
        <span className="px-3 py-1 rounded-full bg-[#F2EADB] text-xs font-extrabold text-[#5C6370]">
          {matchedIds.length} / {current.pairs.length}
        </span>
      </div>

      {feedback && (
        <p className="text-center text-sm font-bold text-[#5C6370]">{feedback}</p>
      )}

      <div className="grid grid-cols-2 gap-3 sm:gap-5">
        {renderColumn(current.rightItems, "right")}
        {renderColumn(current.leftItems, "left")}
      </div>
    </div>
  );
}
