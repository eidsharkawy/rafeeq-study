"use client";

import React, { useEffect, useState } from "react";
import { Check, RotateCw, Turtle, Volume2 } from "lucide-react";
import { playFeedbackSound, speakWordAuto } from "@/lib/tts";
import type { VocabWord } from "@/lib/types";
import { flashcardFaces } from "@/lib/subject-games";
import { useApp } from "../AppProvider";
import { GameCompleteScreen } from "./GameCompleteScreen";
import { ReportButton } from "@/components/ReportButton";
import { RafiqFace } from "../learn/RafiqFace";

export function FlashcardsGame({
  words,
  folderId,
  backHref,
}: {
  words: VocabWord[];
  folderId: string | null;
  backHref: string;
}) {
  const { settings, soundMuted, refreshState } = useApp();
  const [deck, setDeck] = useState<VocabWord[]>(words);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [knownCount, setKnownCount] = useState(0);
  const [reviewLater, setReviewLater] = useState<VocabWord[]>([]);
  const [finished, setFinished] = useState(false);
  const [starsEarned, setStarsEarned] = useState(0);
  const [startedAt] = useState(() => Date.now());

  const current = deck[index];
  // Question first, answer on flip — for English vocab and every other subject.
  const faces = current ? flashcardFaces(current) : { subject: false, front: "", back: "" };

  useEffect(() => {
    if (!finished && current && autoSpeak) {
      const timer = setTimeout(() => {
        // Speak the front (the question), never the hidden answer.
        speakWordAuto(faces.front, { accent: settings.ttsAccent });
      }, 180);
      return () => clearTimeout(timer);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, current, autoSpeak, finished, settings.ttsAccent]);

  const finishRound = async (finalKnown: number, totalCards: number) => {
    setFinished(true);
    playFeedbackSound("complete", !soundMuted);
    const duration = Math.round((Date.now() - startedAt) / 1000);
    const res = await fetch("/api/practice", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        folder_id: folderId,
        mode: "flashcards",
        score: finalKnown,
        total: totalCards,
        set_key: deck.map((c) => c.id).join(","),
        duration_sec: duration,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setStarsEarned(Number(data.stars_earned || 5));
      refreshState();
    }
  };

  const handleGrade = async (known: boolean) => {
    if (!current) return;
    playFeedbackSound(known ? "correct" : "tap", !soundMuted);

    if (current.id.startsWith("card:")) {
      fetch(`/api/cards/${current.id.slice(5)}/progress`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ known }),
      }).catch(() => {});
    } else if (!current.id.startsWith("q:")) {
      fetch(`/api/words/${current.id}/progress`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ correct: known, mode: "flashcards" }),
      }).catch(() => {});
    }

    const nextKnown = known ? knownCount + 1 : knownCount;
    setKnownCount(nextKnown);
    if (!known) {
      setReviewLater((prev) => [...prev, current]);
    }

    if (index + 1 >= deck.length) {
      await finishRound(nextKnown, deck.length);
    } else {
      setFlipped(false);
      setIndex((i) => i + 1);
    }
  };

  const resetDeck = (customDeck: VocabWord[]) => {
    setDeck(customDeck);
    setIndex(0);
    setFlipped(false);
    setKnownCount(0);
    setReviewLater([]);
    setFinished(false);
    setStarsEarned(0);
  };

  if (finished) {
    return (
      <GameCompleteScreen
        score={knownCount}
        total={deck.length}
        starsEarned={starsEarned}
        backHref={backHref}
        wrongCount={reviewLater.length}
        onRetryWrong={() => resetDeck(reviewLater)}
        onRetryAll={() => resetDeck(words)}
      />
    );
  }

  if (!current) return null;

  const progress = Math.round(((index + 1) / deck.length) * 100);

  return (
    <div className="rafiq-qfit max-w-2xl mx-auto w-full">
      {/* Progress & Auto-speak toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex-1 min-w-[150px] space-y-1.5">
          <div className="flex justify-between text-xs font-bold text-[#5C6370]">
            <span>البطاقة {index + 1} من {deck.length}</span>
            <span className="inline-flex items-center gap-2"><span>حفظت {knownCount}</span><ReportButton
                itemType={current.id.startsWith("card:") ? "card" : current.id.startsWith("q:") ? "question" : "word"}
                itemId={current.id.replace(/^(card|q):/, "")}
              /></span>
          </div>
          <div className="h-2.5 rounded-full bg-[#F2EADB] border border-[#E4D9C8] overflow-hidden">
            <div
              className="h-full bg-[#2457A7] rounded-full transition-all duration-300"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>

        <button
          type="button"
          onClick={() => setAutoSpeak((v) => !v)}
          className={`px-3 py-2 min-h-[44px] rounded-xl text-xs font-bold border transition-colors cursor-pointer shrink-0 ${
            autoSpeak
              ? "bg-[#2457A7]/10 border-[#2457A7]/30 text-[#2457A7]"
              : "bg-[#FFFDF9] border-[#E4D9C8] text-[#5C6370]"
          }`}
        >
          {autoSpeak ? "نطق تلقائي: يعمل" : "نطق تلقائي: متوقف"}
        </button>
      </div>

      {/* 3D Flip Card */}
      <div className="flip-perspective h-[340px] sm:h-[370px]">
        <div
          onClick={() => setFlipped((f) => !f)}
          className={`flip-inner cursor-pointer ${flipped ? "flipped" : ""}`}
        >
          {/* Front: the question (English word, or the subject question) */}
          <div className="flip-face absolute inset-0 tactile-card rounded-3xl p-4 sm:p-6 flex flex-col items-center justify-between text-center">
            <div className="w-full flex items-center justify-between">
              <span className="px-3 py-1 rounded-full bg-[#F2EADB] text-xs font-bold text-[#5C6370]">
                {faces.subject ? "السؤال" : current.part_of_speech || "word"}
              </span>
              <span className="text-xs font-semibold text-[#5C6370]">{faces.subject ? "فكّر في الإجابة واضغط لقلب البطاقة" : "اضغط لقلب البطاقة"}</span>
            </div>

            <div className="space-y-3" dir={faces.subject ? "rtl" : "ltr"}>
              <div className="flex items-center justify-center gap-3"><RafiqFace mood="thinking" /><span className="text-5xl select-none">{current.emoji || "📝"}</span></div>
              <div className={faces.subject
                ? "font-extrabold text-2xl sm:text-3xl leading-relaxed text-[#1F242B]"
                : "font-english font-extrabold text-4xl sm:text-5xl text-[#1F242B]"}>
                {faces.front}
              </div>
              {!faces.subject && current.syllables && (
                <div className="font-english text-sm sm:text-base font-semibold text-[#2457A7] bg-[#2457A7]/10 px-3 py-1 rounded-full inline-block">
                  {current.syllables}
                </div>
              )}
              {!faces.subject && current.phonetic_ar && (
                <div dir="rtl" className="text-sm font-bold text-[#146B5E]">
                  النطق: {current.phonetic_ar}
                </div>
              )}
            </div>

            {/* Audio Buttons (stop propagation so card doesn't flip on speaker tap) */}
            <div
              className="flex items-center gap-3"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => speakWordAuto(faces.front, { accent: settings.ttsAccent })}
                className="tactile-btn tactile-btn-soft px-4 py-2.5 rounded-2xl text-sm font-bold inline-flex items-center gap-2 text-[#2457A7] cursor-pointer"
              >
                <Volume2 className="w-5 h-5" />
                <span>{faces.subject ? "اسمع السؤال" : "اسمع الكلمة"}</span>
              </button>
              <button
                type="button"
                onClick={() => speakWordAuto(faces.front, { slow: true, accent: settings.ttsAccent })}
                className="tactile-btn tactile-btn-soft px-3.5 py-2.5 rounded-2xl text-sm font-bold inline-flex items-center gap-1.5 text-[#5C6370] cursor-pointer"
              >
                <Turtle className="w-4 h-4" />
                <span>ببطء</span>
              </button>
            </div>
          </div>

          {/* Back: the answer (Arabic meaning + example, or the subject answer) */}
          <div className="flip-face flip-face-back absolute inset-0 tactile-card rounded-3xl p-4 sm:p-6 flex flex-col items-center justify-between text-center bg-[#FFFDF9]">
            <div className="w-full flex items-center justify-between">
              <span className="font-bold text-sm text-[#2457A7] truncate max-w-[55%]" dir={faces.subject ? "rtl" : "ltr"}>
                {faces.front}
              </span>
              <span className="text-xs font-semibold text-[#5C6370]">{faces.subject ? "الإجابة" : "المعنى والمثال"}</span>
            </div>

            <div className="space-y-4 max-w-md">
              <div className="flex justify-center"><RafiqFace mood="happy" feedback={false} className="w-16 shrink-0 sm:w-20" /></div>
              <div className="text-3xl sm:text-4xl font-extrabold text-[#1F242B] leading-relaxed">
                {faces.back}
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  speakWordAuto(faces.back, { accent: settings.ttsAccent });
                }}
                className="tactile-btn tactile-btn-soft px-4 py-2.5 rounded-2xl text-sm font-bold inline-flex items-center gap-2 text-[#2457A7] cursor-pointer"
              >
                <Volume2 className="w-5 h-5" />
                <span>{faces.subject ? "اسمع الإجابة" : "اسمع المعنى"}</span>
              </button>

              {current.example_en && (
                <div
                  onClick={(e) => {
                    e.stopPropagation();
                    speakWordAuto(current.example_en, { accent: settings.ttsAccent });
                  }}
                  className="p-4 rounded-2xl bg-[#F2EADB] border border-[#E4D9C8] space-y-1.5 hover:border-[#2457A7] transition-colors"
                >
                  <div className="flex items-center justify-center gap-2" dir="ltr">
                    <Volume2 className="w-4 h-4 text-[#2457A7] shrink-0" />
                    <p className="font-english text-sm sm:text-base font-bold text-[#1F242B]">
                      {current.example_en}
                    </p>
                  </div>
                  {current.example_ar && (
                    <p className="text-xs sm:text-sm text-[#5C6370]">{current.example_ar}</p>
                  )}
                </div>
              )}
            </div>

            <div className="text-xs text-[#5C6370]">{faces.subject ? "اضغط للرجوع للسؤال" : "اضغط للرجوع للكلمة الإنجليزية"}</div>
          </div>
        </div>
      </div>

      {/* Grading Action Buttons */}
      <div className="rafiq-next-bar grid grid-cols-2 gap-3.5">
        <button
          type="button"
          onClick={() => handleGrade(false)}
          className="tactile-btn tactile-btn-soft py-4 rounded-2xl font-extrabold text-base text-[#C44A20] flex items-center justify-center gap-2 cursor-pointer"
        >
          <RotateCw className="w-5 h-5" />
          <span>لسه شوية (أعدها)</span>
        </button>

        <button
          type="button"
          onClick={() => handleGrade(true)}
          className="tactile-btn tactile-btn-teal py-4 rounded-2xl font-extrabold text-base flex items-center justify-center gap-2 cursor-pointer"
        >
          <Check className="w-5 h-5" />
          <span>حفظتها تمام!</span>
        </button>
      </div>
    </div>
  );
}
