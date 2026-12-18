"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Volume2 } from "lucide-react";
import { speakArabic } from "@/lib/kg-audio";
import { toArabicIndic, type KgMathBookItem, type KgMathQuizRound } from "@/lib/kg-engine";
import { playFeedbackSound } from "@/lib/tts";
import { KgIllustration } from "./KgIllustration";
import { RafiqFace } from "../learn/RafiqFace";

function PictureGrid({
  picture,
  emoji,
  count,
  compact = false,
}: {
  picture?: string;
  emoji?: string;
  count: number;
  compact?: boolean;
}) {
  const safeCount = Math.max(1, Math.min(20, count));
  const colsCls =
    safeCount <= 3
      ? "grid-cols-3"
      : safeCount === 4
        ? "grid-cols-4"
        : safeCount <= 10
          ? "grid-cols-5"
          : "grid-cols-5";

  return (
    <div className={`grid ${colsCls} gap-2 justify-items-center ${compact ? "p-2" : "p-3"}`}>
      {Array.from({ length: safeCount }).map((_, idx) => (
        <KgIllustration
          key={idx}
          picture={picture}
          emoji={emoji}
          size="sm"
        />
      ))}
    </div>
  );
}

function TenFrameVisual({
  count,
  frameSize,
}: {
  count: number;
  frameSize: 5 | 10 | 20;
}) {
  const frames = frameSize === 20 ? [10, 10] : [frameSize];
  let remaining = Math.max(0, count);

  return (
    <div className="flex flex-col items-center gap-3 w-full">
      {frames.map((slots, fIdx) => {
        const cols = 5;
        const rows = slots === 5 ? 1 : 2;
        const filledHere = Math.min(slots, remaining);
        remaining -= filledHere;

        return (
          <div
            key={fIdx}
            className="grid grid-cols-5 gap-1.5 sm:gap-2 p-2.5 rounded-2xl bg-[#FAF6EE] border-2 border-[#1F242B]/80"
          >
            {Array.from({ length: cols * rows }).map((_, cellIdx) => {
              const filled = cellIdx < filledHere;
              return (
                <div
                  key={cellIdx}
                  className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl bg-[#FFFDF9] border-2 border-[#C8BCA9] flex items-center justify-center"
                >
                  {filled && (
                    <span
                      className={`w-6 h-6 sm:w-7 sm:h-7 rounded-full border-2 border-[#1F242B]/30 ${
                        fIdx === 0 ? "bg-[#C44A20]" : "bg-[#146B5E]"
                      }`}
                    />
                  )}
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

function SequenceVisual({
  seq,
  style = "line",
}: {
  seq: Array<number | null>;
  style?: "caterpillar" | "line";
}) {
  if (style === "caterpillar") {
    return (
      <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2 py-2" dir="rtl">
        {/* Smiling caterpillar head */}
        <div className="relative w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-[#2EAD4B] border-2 border-[#1F242B] flex items-center justify-center shadow-sm">
          <div className="flex flex-col items-center">
            <div className="flex gap-2">
              <span className="w-2 h-2 rounded-full bg-[#1F242B]" />
              <span className="w-2 h-2 rounded-full bg-[#1F242B]" />
            </div>
            <div className="w-5 h-2.5 border-b-2 border-[#1F242B] rounded-b-full mt-0.5" />
          </div>
        </div>
        {seq.map((val, idx) => {
          const isMissing = val === null;
          return (
            <div
              key={idx}
              className={`w-12 h-12 sm:w-14 sm:h-14 rounded-full border-2 flex items-center justify-center text-xl sm:text-2xl font-extrabold shadow-sm ${
                isMissing
                  ? "bg-[#FFF3C4] border-[#E6A817] text-[#C44A20] animate-pulse"
                  : "bg-[#66BB6A] border-[#1F242B] text-[#FFFDF9]"
              }`}
            >
              {isMissing ? "؟" : toArabicIndic(val)}
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className="w-full max-w-md px-2 py-3" dir="rtl">
      <div className="relative flex items-center justify-between gap-2">
        <div className="absolute left-3 right-3 top-1/2 -translate-y-1/2 h-1.5 rounded-full bg-[#2457A7]/30" />
        {seq.map((val, idx) => {
          const isMissing = val === null;
          return (
            <div
              key={idx}
              className={`relative z-10 w-12 h-12 sm:w-14 sm:h-14 rounded-2xl border-2 flex items-center justify-center text-xl sm:text-2xl font-extrabold ${
                isMissing
                  ? "bg-[#FFF3C4] border-[#E6A817] text-[#C44A20] scale-105"
                  : "bg-[#FFFDF9] border-[#2457A7] text-[#1F242B]"
              }`}
            >
              {isMissing ? "؟" : toArabicIndic(val)}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function NumberBondVisual({
  whole,
  partA,
  partB,
  missingPart = "b",
}: {
  whole: number;
  partA: number;
  partB: number;
  missingPart?: "whole" | "a" | "b";
}) {
  const renderLabel = (val: number, missing: boolean) => (missing ? "؟" : toArabicIndic(val));

  return (
    <div className="w-56 h-44 flex items-center justify-center">
      <svg viewBox="0 0 220 170" className="w-full h-full select-none" aria-hidden="true">
        <line x1="110" y1="45" x2="55" y2="122" stroke="#1F242B" strokeWidth="4" strokeLinecap="round" />
        <line x1="110" y1="45" x2="165" y2="122" stroke="#1F242B" strokeWidth="4" strokeLinecap="round" />

        {/* Whole top circle */}
        <circle
          cx="110"
          cy="42"
          r="30"
          fill={missingPart === "whole" ? "#FFF3C4" : "#E8F4FF"}
          stroke={missingPart === "whole" ? "#E6A817" : "#2457A7"}
          strokeWidth="4"
        />
        <text
          x="110"
          y="50"
          textAnchor="middle"
          fontSize="26"
          fontWeight="800"
          fill={missingPart === "whole" ? "#C44A20" : "#1F242B"}
        >
          {renderLabel(whole, missingPart === "whole")}
        </text>

        {/* Part A bottom left */}
        <circle
          cx="55"
          cy="125"
          r="28"
          fill={missingPart === "a" ? "#FFF3C4" : "#E8F7EA"}
          stroke={missingPart === "a" ? "#E6A817" : "#146B5E"}
          strokeWidth="4"
        />
        <text
          x="55"
          y="133"
          textAnchor="middle"
          fontSize="24"
          fontWeight="800"
          fill={missingPart === "a" ? "#C44A20" : "#1F242B"}
        >
          {renderLabel(partA, missingPart === "a")}
        </text>

        {/* Part B bottom right */}
        <circle
          cx="165"
          cy="125"
          r="28"
          fill={missingPart === "b" ? "#FFF3C4" : "#FFF1E5"}
          stroke={missingPart === "b" ? "#E6A817" : "#C44A20"}
          strokeWidth="4"
        />
        <text
          x="165"
          y="133"
          textAnchor="middle"
          fontSize="24"
          fontWeight="800"
          fill={missingPart === "b" ? "#C44A20" : "#1F242B"}
        >
          {renderLabel(partB, missingPart === "b")}
        </text>
      </svg>
    </div>
  );
}

function HeavyLightScaleVisual({
  leftPicture,
  rightPicture,
  leftLabel,
  rightLabel,
  heavySide = "left",
}: {
  leftPicture?: string;
  rightPicture?: string;
  leftLabel?: string;
  rightLabel?: string;
  heavySide?: "left" | "right";
}) {
  const leftHeavy = heavySide === "left";
  const tiltAngle = leftHeavy ? -10 : 10;

  return (
    <div className="w-full max-w-sm flex flex-col items-center gap-2 py-2">
      <div className="relative w-72 h-44 flex items-center justify-center">
        {/* Stand */}
        <svg viewBox="0 0 280 165" className="w-full h-full select-none" aria-hidden="true">
          <rect x="85" y="145" width="110" height="12" rx="6" fill="#5C6370" />
          <polygon points="128,145 140,60 152,145" fill="#8D95A2" stroke="#1F242B" strokeWidth="2.5" />
          <g transform={`rotate(${tiltAngle} 140 64)`}>
            <rect x="35" y="59" width="210" height="10" rx="5" fill="#C44A20" stroke="#1F242B" strokeWidth="2.5" />
            <circle cx="140" cy="64" r="8" fill="#E6A817" stroke="#1F242B" strokeWidth="2.5" />
            <line x1="55" y1="68" x2="55" y2="105" stroke="#1F242B" strokeWidth="2.5" />
            <line x1="225" y1="68" x2="225" y2="105" stroke="#1F242B" strokeWidth="2.5" />
            <path d="M25,105 Q55,122 85,105 Z" fill="#E6A817" stroke="#1F242B" strokeWidth="2.5" />
            <path d="M195,105 Q225,122 255,105 Z" fill="#E6A817" stroke="#1F242B" strokeWidth="2.5" />
          </g>
        </svg>

        {/* Left Pan Item */}
        <div
          className={`absolute left-3 flex flex-col items-center transition-transform ${
            leftHeavy ? "top-11" : "top-3"
          }`}
        >
          <KgIllustration picture={leftPicture} word={leftLabel} size="sm" />
        </div>

        {/* Right Pan Item */}
        <div
          className={`absolute right-3 flex flex-col items-center transition-transform ${
            !leftHeavy ? "top-11" : "top-3"
          }`}
        >
          <KgIllustration picture={rightPicture} word={rightLabel} size="sm" />
        </div>
      </div>

      <div className="flex items-center justify-between w-64 text-xs sm:text-sm font-extrabold text-[#1F242B]">
        <span>{leftLabel}</span>
        <span>{rightLabel}</span>
      </div>
    </div>
  );
}

function MathVisualStage({ item }: { item: KgMathBookItem }) {
  switch (item.mode) {
    case "count_pic":
      return (
        <PictureGrid
          picture={item.picture}
          emoji={item.emoji}
          count={item.count ?? 1}
        />
      );

    case "ten_frame":
      return (
        <TenFrameVisual
          count={item.count ?? 1}
          frameSize={item.frame_size ?? 10}
        />
      );

    case "sequence":
      return (
        <SequenceVisual
          seq={item.seq ?? []}
          style={item.seq_style ?? "line"}
        />
      );

    case "compare_groups":
      return (
        <div className="flex flex-wrap items-center justify-center gap-3 w-full" dir="ltr">
          <div className="rounded-2xl bg-[#FAF6EE] border-2 border-[#E4D9C8] p-2 min-w-[112px] flex justify-center">
            <PictureGrid
              picture={item.left_picture || item.picture}
              emoji={item.emoji}
              count={item.left_count ?? 1}
              compact
            />
          </div>
          <div className="w-12 h-12 rounded-2xl bg-[#FFF3C4] border-2 border-[#E6A817] flex items-center justify-center text-2xl font-extrabold text-[#C44A20]">
            ؟
          </div>
          <div className="rounded-2xl bg-[#FAF6EE] border-2 border-[#E4D9C8] p-2 min-w-[112px] flex justify-center">
            <PictureGrid
              picture={item.right_picture || item.picture}
              emoji={item.emoji}
              count={item.right_count ?? 1}
              compact
            />
          </div>
        </div>
      );

    case "compare_nums":
      return (
        <div className="flex items-center justify-center gap-4" dir="ltr">
          <div className="w-20 h-20 rounded-3xl bg-[#E8F4FF] border-2 border-[#2457A7] flex items-center justify-center text-4xl font-extrabold text-[#1F242B]">
            {toArabicIndic(item.left_count ?? 0)}
          </div>
          <div className="w-14 h-14 rounded-2xl bg-[#FFF3C4] border-2 border-[#E6A817] flex items-center justify-center text-2xl font-extrabold text-[#C44A20]">
            ؟
          </div>
          <div className="w-20 h-20 rounded-3xl bg-[#E8F7EA] border-2 border-[#146B5E] flex items-center justify-center text-4xl font-extrabold text-[#1F242B]">
            {toArabicIndic(item.right_count ?? 0)}
          </div>
        </div>
      );

    case "number_bond":
      return (
        <NumberBondVisual
          whole={item.whole ?? 5}
          partA={item.part_a ?? 2}
          partB={item.part_b ?? 3}
          missingPart={item.missing_part ?? "b"}
        />
      );

    case "pic_add":
      return (
        <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3" dir="ltr">
          <div className="rounded-2xl bg-[#FAF6EE] border-2 border-[#E4D9C8] p-2 flex flex-col items-center">
            <PictureGrid
              picture={item.left_picture || item.picture}
              emoji={item.emoji}
              count={item.left_count ?? 1}
              compact
            />
            <span className="text-sm font-extrabold text-[#2457A7]">
              {toArabicIndic(item.left_count ?? 1)}
            </span>
          </div>
          <span className="w-10 h-10 rounded-full bg-[#146B5E] text-[#FFFDF9] flex items-center justify-center text-2xl font-extrabold">
            +
          </span>
          <div className="rounded-2xl bg-[#FAF6EE] border-2 border-[#E4D9C8] p-2 flex flex-col items-center">
            <PictureGrid
              picture={item.right_picture || item.picture}
              emoji={item.emoji}
              count={item.right_count ?? 1}
              compact
            />
            <span className="text-sm font-extrabold text-[#C44A20]">
              {toArabicIndic(item.right_count ?? 1)}
            </span>
          </div>
          <span className="text-2xl font-extrabold text-[#1F242B]">= ؟</span>
        </div>
      );

    case "pic_sub":
      return (
        <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3" dir="ltr">
          <div className="rounded-2xl bg-[#FAF6EE] border-2 border-[#E4D9C8] p-2 flex flex-col items-center">
            <PictureGrid picture={item.left_picture || item.picture} emoji={item.emoji} count={item.left_count ?? 1} compact />
            <span className="text-sm font-extrabold text-[#2457A7]">{toArabicIndic(item.left_count ?? 1)}</span>
          </div>
          <span className="w-10 h-10 rounded-full bg-[#C44A20] text-[#FFFDF9] flex items-center justify-center text-2xl font-extrabold">−</span>
          <div className="relative rounded-2xl bg-[#C44A20]/5 border-2 border-dashed border-[#C44A20]/50 p-2 flex flex-col items-center opacity-70">
            <PictureGrid picture={item.right_picture || item.picture} emoji={item.emoji} count={item.right_count ?? 1} compact />
            <span className="text-sm font-extrabold text-[#C44A20]">{toArabicIndic(item.right_count ?? 1)}</span>
            <span aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center justify-center text-5xl font-extrabold text-[#C44A20]/45">✕</span>
          </div>
          <span className="text-2xl font-extrabold text-[#1F242B]">= ؟</span>
        </div>
      );

    case "ordinal": {
      const total = Math.max(3, Math.min(9, item.ordinal_total ?? 5));
      const targetIdx = Math.max(1, Math.min(total, item.ordinal_index ?? 1));
      return (
        <div className="w-full space-y-2" dir="rtl">
          <div className="text-xs font-extrabold text-[#146B5E] text-center">
            البداية من اليمين ←
          </div>
          <div className="flex flex-wrap items-end justify-center gap-2 sm:gap-3 pt-2">
            {Array.from({ length: total }).map((_, idx) => {
              const pos = idx + 1;
              const isTarget = pos === targetIdx;
              return (
                <div
                  key={idx}
                  className={`flex flex-col items-center gap-1 p-1.5 rounded-2xl transition-transform ${
                    isTarget
                      ? "ring-4 ring-[#E6A817] bg-[#FFF8D9] scale-110"
                      : "bg-[#FAF6EE]/60"
                  }`}
                >
                  <span
                    className={`text-xs font-extrabold ${
                      isTarget ? "text-[#C44A20]" : "text-[#5C6370]"
                    }`}
                  >
                    {isTarget ? "⬇ هذا" : toArabicIndic(pos)}
                  </span>
                  <KgIllustration
                    picture={item.picture}
                    emoji={item.emoji}
                    size="sm"
                  />
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    case "tall_short": {
      const leftTall = (item.tall_side ?? "left") === "left";
      return (
        <div className="w-full max-w-xs flex flex-col items-center gap-2">
          <div className="w-full flex items-end justify-around border-b-4 border-[#8D5524] pb-2 pt-4">
            <div className="flex flex-col items-center gap-2">
              <div className={leftTall ? "scale-125 origin-bottom" : "scale-75 origin-bottom"}>
                <KgIllustration
                  picture={item.left_picture || item.picture}
                  word={item.left_label}
                  size="lg"
                />
              </div>
              {item.left_label && (
                <span className="text-xs sm:text-sm font-extrabold text-[#1F242B]">
                  {item.left_label}
                </span>
              )}
            </div>
            <div className="flex flex-col items-center gap-2">
              <div className={!leftTall ? "scale-125 origin-bottom" : "scale-75 origin-bottom"}>
                <KgIllustration
                  picture={item.right_picture || item.picture}
                  word={item.right_label}
                  size="lg"
                />
              </div>
              {item.right_label && (
                <span className="text-xs sm:text-sm font-extrabold text-[#1F242B]">
                  {item.right_label}
                </span>
              )}
            </div>
          </div>
        </div>
      );
    }

    case "heavy_light":
      return (
        <HeavyLightScaleVisual
          leftPicture={item.left_picture}
          rightPicture={item.right_picture}
          leftLabel={item.left_label}
          rightLabel={item.right_label}
          heavySide={item.heavy_side}
        />
      );

    case "bar_chart": {
      const bars = item.bars ?? [];
      const maxVal = Math.max(1, ...bars.map((b) => b.value));
      return (
        <div className="w-full max-w-md rounded-2xl bg-[#FAF6EE] border-2 border-[#E4D9C8] p-4">
          <div className="grid grid-cols-3 gap-3 items-end h-40 border-b-2 border-[#1F242B]/60 pb-2 px-2">
            {bars.map((bar, idx) => {
              const pct = Math.max(18, Math.round((bar.value / maxVal) * 100));
              return (
                <div key={idx} className="h-full flex flex-col items-center justify-end gap-1">
                  <span className="text-xs sm:text-sm font-extrabold text-[#1F242B]">
                    {toArabicIndic(bar.value)}
                  </span>
                  <div
                    className="w-12 sm:w-14 rounded-t-xl border-2 border-[#1F242B]/30 transition-all"
                    style={{ height: `${pct}%`, backgroundColor: bar.color }}
                  />
                </div>
              );
            })}
          </div>
          <div className="grid grid-cols-3 gap-3 pt-2">
            {bars.map((bar, idx) => (
              <div key={idx} className="flex flex-col items-center gap-1">
                <KgIllustration picture={bar.picture} word={bar.label} size="sm" />
                <span className="text-xs font-extrabold text-[#1F242B] text-center">
                  {bar.label}
                </span>
              </div>
            ))}
          </div>
        </div>
      );
    }

    case "calendar":
    default:
      return (
        <div className="flex flex-col items-center gap-3">
          {item.picture && (
            <KgIllustration picture={item.picture} emoji={item.emoji} size="lg" />
          )}
          <div className="px-6 py-4 rounded-3xl bg-[#FAF6EE] border-2 border-[#E6A817]/60 text-xl sm:text-2xl font-extrabold text-[#2457A7] text-center">
            {item.badge_text || item.speak_text}
          </div>
        </div>
      );
  }
}

export function KgMathQuizActivity({
  rounds,
  isKg1,
  soundMuted,
  onNoArabicVoice,
  onComplete,
  onAnswer,
}: {
  rounds: KgMathQuizRound[];
  isKg1: boolean;
  soundMuted: boolean;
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
    void speakArabic(current.speakText, {
      enabled: !soundMuted,
      onEnd: () => setSpeaking(false),
    }).then((res) => {
      if (res.noArabicVoice) {
        setSpeaking(false);
        onNoArabicVoice();
      }
    });
  }, [current, soundMuted, onNoArabicVoice]);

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

  const minTileClass = isKg1 ? "min-h-[96px]" : "min-h-[84px]";
  const colsCls =
    current.options.length === 2
      ? "grid-cols-2"
      : current.options.length === 3
        ? "grid-cols-3"
        : "grid-cols-2";

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <RafiqFace mood={solved ? "happy" : shakingId ? "sad" : "thinking"} className="rafiq-kg-face w-14 shrink-0 sm:w-16" />
        <p className="flex-1 text-base sm:text-lg font-extrabold text-[#1F242B]">{current.prompt}</p>
        <span className="px-3 py-1 rounded-full bg-[#F2EADB] text-xs font-extrabold text-[#5C6370] shrink-0">
          {index + 1} / {rounds.length}
        </span>
      </div>

      {/* Visual Math Stage */}
      <div className="tactile-card rounded-3xl p-5 bg-[#FFFDF9] flex flex-col items-center justify-center gap-4">
        <MathVisualStage item={current.item} />

        <button
          type="button"
          onClick={speakTarget}
          aria-label="اسمع السؤال"
          className={`tactile-btn tactile-btn-soft min-h-[52px] px-5 py-2 rounded-2xl inline-flex items-center gap-2 text-sm font-extrabold text-[#2457A7] cursor-pointer ${
            speaking ? "speaking-pulse" : ""
          }`}
        >
          <Volume2 className="w-5 h-5" />
          <span>اسمع</span>
        </button>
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
      <div className={`grid gap-3 ${colsCls}`}>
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
              {opt.picture && (
                <KgIllustration picture={opt.picture} word={opt.label} size="md" />
              )}
              <span
                className={`${
                  current.mode === "compare_groups" || current.mode === "compare_nums"
                    ? "text-3xl sm:text-4xl"
                    : "text-xl sm:text-2xl"
                } font-extrabold text-[#1F242B] text-center`}
                dir={opt.dir || "rtl"}
                lang={opt.dir === "ltr" ? undefined : "ar"}
              >
                {opt.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
