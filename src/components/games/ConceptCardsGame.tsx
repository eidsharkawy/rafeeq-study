"use client";

import React, { useState } from "react";
import { Check, Lightbulb, RotateCw } from "lucide-react";
import { playFeedbackSound } from "@/lib/tts";
import type { StudyCard } from "@/lib/types";
import { useApp } from "../AppProvider";
import { GameCompleteScreen } from "./GameCompleteScreen";
import { ReportButton } from "@/components/ReportButton";
import { RafiqFace } from "../learn/RafiqFace";

export function ConceptCardsGame({
  cards,
  folderId,
  backHref,
}: {
  cards: StudyCard[];
  folderId: string | null;
  backHref: string;
}) {
  const { soundMuted, refreshState } = useApp();
  const [deck, setDeck] = useState<StudyCard[]>(cards);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [knownCount, setKnownCount] = useState(0);
  const [reviewLater, setReviewLater] = useState<StudyCard[]>([]);
  const [finished, setFinished] = useState(false);
  const [starsEarned, setStarsEarned] = useState(0);
  const [startedAt] = useState(() => Date.now());

  const current = deck[index];

  const handleGrade = async (known: boolean) => {
    if (!current) return;
    playFeedbackSound(known ? "correct" : "tap", !soundMuted);

    fetch(`/api/cards/${current.id}/progress`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ known }),
    }).catch(() => {});

    const nextKnown = known ? knownCount + 1 : knownCount;
    setKnownCount(nextKnown);
    if (!known) setReviewLater((prev) => [...prev, current]);

    if (index + 1 >= deck.length) {
      setFinished(true);
      playFeedbackSound("complete", !soundMuted);
      const res = await fetch("/api/practice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          folder_id: folderId,
          mode: "concept-cards",
          score: nextKnown,
          total: deck.length,
          set_key: deck.map((c) => c.id).join(","),
          duration_sec: Math.round((Date.now() - startedAt) / 1000),
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setStarsEarned(Number(data.stars_earned || 5));
        refreshState();
      }
    } else {
      setFlipped(false);
      setIndex((i) => i + 1);
    }
  };

  const restart = (list: StudyCard[]) => {
    setDeck(list);
    setIndex(0);
    setFlipped(false);
    setKnownCount(0);
    setReviewLater([]);
    setFinished(false);
  };

  if (finished) {
    return (
      <GameCompleteScreen
        score={knownCount}
        total={deck.length}
        starsEarned={starsEarned}
        backHref={backHref}
        wrongCount={reviewLater.length}
        onRetryWrong={() => restart(reviewLater)}
        onRetryAll={() => restart(cards)}
      />
    );
  }

  if (!current) return null;

  return (
    <div className="rafiq-qfit max-w-2xl mx-auto w-full">
      <div className="flex items-center justify-between text-xs font-bold text-[#5C6370]">
        <span>البطاقة {index + 1} من {deck.length}</span>
        <span className="inline-flex items-center gap-2"><span>فهمتها: {knownCount}</span><ReportButton itemType="card" itemId={current.id} /></span>
      </div>

      <div className="flip-perspective h-[320px] sm:h-[350px]">
        <div
          onClick={() => setFlipped((f) => !f)}
          className={`flip-inner cursor-pointer ${flipped ? "flipped" : ""}`}
        >
          <div className="flip-face absolute inset-0 tactile-card rounded-3xl p-4 sm:p-6 flex flex-col items-center justify-between text-center">
            <span className="px-3 py-1 rounded-full bg-[#146B5E]/10 text-xs font-bold text-[#146B5E]">
              السؤال / المفهوم
            </span>
            <RafiqFace mood="thinking" />
            <h2 className="text-2xl sm:text-3xl font-extrabold text-[#1F242B] leading-snug">
              {current.front}
            </h2>
            {current.hint ? (
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#9A6B16] bg-[#E6A817]/15 px-3 py-1.5 rounded-full">
                <Lightbulb className="w-3.5 h-3.5" />
                <span>تلميح: {current.hint}</span>
              </div>
            ) : (
              <span className="text-xs text-[#5C6370]">اضغط لرؤية الإجابة</span>
            )}
          </div>

          <div className="flip-face flip-face-back absolute inset-0 tactile-card rounded-3xl p-4 sm:p-6 flex flex-col items-center justify-between text-center">
            <span className="px-3 py-1 rounded-full bg-[#C44A20]/10 text-xs font-bold text-[#C44A20]">
              الإجابة والشرح
            </span>
            <RafiqFace mood="happy" feedback={false} className="w-16 shrink-0 sm:w-20" />
            <p className="text-lg sm:text-xl font-bold text-[#1F242B] leading-relaxed">
              {current.back}
            </p>
            <span className="text-xs text-[#5C6370]">اضغط للرجوع للسؤال</span>
          </div>
        </div>
      </div>

      <div className="rafiq-next-bar grid grid-cols-2 gap-3.5">
        <button
          type="button"
          onClick={() => handleGrade(false)}
          className="tactile-btn tactile-btn-soft py-4 rounded-2xl font-extrabold text-base text-[#C44A20] flex items-center justify-center gap-2 cursor-pointer"
        >
          <RotateCw className="w-5 h-5" />
          <span>سأراجعها لاحقاً</span>
        </button>

        <button
          type="button"
          onClick={() => handleGrade(true)}
          className="tactile-btn tactile-btn-teal py-4 rounded-2xl font-extrabold text-base flex items-center justify-center gap-2 cursor-pointer"
        >
          <Check className="w-5 h-5" />
          <span>فهمتها جيداً!</span>
        </button>
      </div>
    </div>
  );
}
