"use client";

import React, { useEffect, useRef, useState } from "react";
import { ArrowLeft, Lightbulb, Turtle, Volume2 } from "lucide-react";
import { playFeedbackSound, speakEnglish } from "@/lib/tts";
import { letterDiff, normalizeAnswer, similarity } from "@/lib/text-match";
import type { VocabWord } from "@/lib/types";
import { useApp } from "../AppProvider";
import { GameCompleteScreen } from "./GameCompleteScreen";
import { ReportButton } from "@/components/ReportButton";
import { RafiqFace } from "../learn/RafiqFace";
import { MistakeExplanation } from "../learn/MistakeExplanation";

/** Dictation: hear the word (existing TTS), type it, get instant feedback. */
export function DictationGame({
  words,
  folderId,
  backHref,
}: {
  words: VocabWord[];
  folderId: string | null;
  backHref: string;
}) {
  const { settings, soundMuted, refreshState } = useApp();
  const [deck, setDeck] = useState<VocabWord[]>(() =>
    words.filter((w) => /^[a-zA-Z\s'’-]+$/.test(w.word.trim()))
  );
  const [index, setIndex] = useState(0);
  const [typed, setTyped] = useState("");
  const [checked, setChecked] = useState<"idle" | "correct" | "wrong">("idle");
  const [hintLevel, setHintLevel] = useState(0);
  const [score, setScore] = useState(0);
  const [wrongWords, setWrongWords] = useState<VocabWord[]>([]);
  const [finished, setFinished] = useState(false);
  const [starsEarned, setStarsEarned] = useState(0);
  const [startedAt] = useState(() => Date.now());
  const inputRef = useRef<HTMLInputElement>(null);

  const usableDeck = deck.length > 0 ? deck : words;
  const current = usableDeck[index];

  useEffect(() => {
    if (!finished && current) {
      speakEnglish(current.word, { accent: settings.ttsAccent });
      inputRef.current?.focus();
    }
  }, [index, current, finished, settings.ttsAccent]);

  const handleCheck = () => {
    if (!current || checked !== "idle" || !typed.trim()) return;
    const isCorrect = normalizeAnswer(typed) === normalizeAnswer(current.word);
    setChecked(isCorrect ? "correct" : "wrong");
    playFeedbackSound(isCorrect ? "correct" : "wrong", !soundMuted);
    if (isCorrect) setScore((s) => s + 1);
    else {
      setWrongWords((prev) => [...prev, current]);
      speakEnglish(current.word, { slow: true, accent: settings.ttsAccent });
    }
    fetch(`/api/words/${current.id}/progress`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ correct: isCorrect, mode: "dictation" }),
    }).catch(() => {});
  };

  const handleNext = async () => {
    if (index + 1 >= usableDeck.length) {
      setFinished(true);
      playFeedbackSound("complete", !soundMuted);
      const res = await fetch("/api/practice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          folder_id: folderId,
          mode: "dictation",
          score,
          total: usableDeck.length,
          duration_sec: Math.round((Date.now() - startedAt) / 1000),
        }),
      }).catch(() => null);
      if (res?.ok) {
        const data = await res.json();
        setStarsEarned(Number(data.stars_earned || 5));
        refreshState();
      }
    } else {
      setTyped("");
      setHintLevel(0);
      setChecked("idle");
      setIndex((i) => i + 1);
    }
  };

  const restart = (list: VocabWord[]) => {
    setDeck(list);
    setIndex(0);
    setTyped("");
    setHintLevel(0);
    setChecked("idle");
    setScore(0);
    setWrongWords([]);
    setFinished(false);
  };

  if (finished) {
    return (
      <GameCompleteScreen
        score={score}
        total={usableDeck.length}
        starsEarned={starsEarned}
        backHref={backHref}
        wrongCount={wrongWords.length}
        onRetryWrong={() => restart(wrongWords)}
        onRetryAll={() => restart(words)}
      />
    );
  }

  if (!current) return null;
  const target = normalizeAnswer(current.word);

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <div className="flex items-center justify-between text-xs font-bold text-[#5C6370]">
        <span>الكلمة {index + 1} من {usableDeck.length}</span>
        <span className="inline-flex items-center gap-2"><span>الإجابات الصحيحة: {score}</span><ReportButton itemType="word" itemId={current.id} /></span>
      </div>

      <div className="tactile-card rounded-3xl p-6 text-center space-y-4">
        <div className="text-sm font-bold text-[#5C6370]">اسمع الكلمة واكتبها بالإنجليزي ✍️</div>
        <div className="flex items-center justify-center gap-2">
          <RafiqFace mood={checked === "correct" ? "happy" : checked === "wrong" ? "sad" : "thinking"} />
          <button
            type="button"
            onClick={() => speakEnglish(current.word, { accent: settings.ttsAccent })}
            className="tactile-btn tactile-btn-primary w-20 h-20 rounded-3xl inline-flex items-center justify-center cursor-pointer"
            aria-label="اسمع الكلمة"
          >
            <Volume2 className="w-9 h-9" />
          </button>
          <button
            type="button"
            onClick={() => speakEnglish(current.word, { slow: true, accent: settings.ttsAccent })}
            className="tactile-btn tactile-btn-soft px-3 py-2 min-h-[44px] rounded-xl text-xs font-bold text-[#5C6370] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Turtle className="w-4 h-4" />
            <span>ببطء</span>
          </button>
        </div>
        {hintLevel >= 1 && (
          <div className="text-lg font-extrabold text-[#1F242B]">
            {current.emoji || "📝"} {current.meaning_ar}
          </div>
        )}
        {hintLevel >= 2 && (
          <div className="text-sm font-bold text-[#146B5E]">
            تبدأ بحرف <span className="font-english text-lg" dir="ltr">{target[0]}</span> • عدد الحروف {target.replace(/\s/g, "").length}
          </div>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (checked === "idle") handleCheck();
          else void handleNext();
        }}
        className="space-y-3"
      >
        <input
          ref={inputRef}
          value={typed}
          onChange={(e) => checked === "idle" && setTyped(e.target.value)}
          readOnly={checked !== "idle"}
          dir="ltr"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="type here..."
          className={`w-full text-center font-english font-extrabold text-2xl sm:text-3xl px-4 py-4 rounded-2xl border-2 outline-none bg-[#FFFDF9] transition-colors ${
            checked === "correct"
              ? "border-[#146B5E] bg-[#146B5E]/10"
              : checked === "wrong"
                ? "border-[#C93B3B] bg-[#C93B3B]/10 animate-shake"
                : "border-[#E4D9C8] focus:border-[#2457A7]"
          }`}
        />

        {checked === "correct" && (
          <div className="text-center text-base font-extrabold text-[#146B5E]">صح! برافو عليك 🎉</div>
        )}
        {checked === "wrong" && (
          <div className="text-center space-y-1.5">
            <div className="text-sm font-bold text-[#C93B3B]">
              {similarity(typed, current.word) >= 0.6 ? "قريب جداً!" : "ولا يهمك!"} الكتابة الصحيحة:
            </div>
            <div className="flex justify-center gap-1 flex-wrap" dir="ltr">
              {letterDiff(typed, current.word).map((l, i) => (
                <span
                  key={i}
                  className={`w-8 h-10 rounded-lg font-english font-extrabold text-xl flex items-center justify-center border-2 ${
                    l.ch === " "
                      ? "border-transparent"
                      : l.ok
                        ? "border-[#146B5E] text-[#146B5E] bg-[#146B5E]/10"
                        : "border-[#C93B3B] text-[#C93B3B] bg-[#C93B3B]/10"
                  }`}
                >
                  {l.ch}
                </span>
              ))}
            </div>
            <div className="text-xs text-[#5C6370]">{current.meaning_ar}</div>
          </div>
        )}
        {checked === "wrong" && typed.trim() && (
          <MistakeExplanation
            key={`${current.id}:${typed}`}
            kind="word"
            id={current.id}
            chosen={typed}
            direction="ar_to_en"
            fallbackCorrect={current.word}
          />
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <button
            type="button"
            disabled={checked !== "idle" || hintLevel >= 2}
            onClick={() => setHintLevel((h) => h + 1)}
            className="tactile-btn tactile-btn-soft px-4 py-2.5 rounded-xl text-sm font-bold text-[#9A6B16] inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer"
          >
            <Lightbulb className="w-4 h-4" />
            <span>{hintLevel === 0 ? "تلميح: المعنى" : "تلميح: أول حرف"}</span>
          </button>
          {checked === "idle" ? (
            <button
              type="submit"
              disabled={!typed.trim()}
              className="tactile-btn tactile-btn-teal px-6 py-3 rounded-2xl text-sm sm:text-base font-bold disabled:opacity-45 cursor-pointer"
            >
              تحقق
            </button>
          ) : (
            <button
              type="submit"
              className="tactile-btn tactile-btn-primary px-6 py-3 rounded-2xl text-sm sm:text-base font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <span>{index + 1 >= usableDeck.length ? "عرض النتيجة" : "التالي"}</span>
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
