"use client";

import React, { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Delete, Lightbulb, Turtle, Volume2 } from "lucide-react";
import { playFeedbackSound, speakEnglish } from "@/lib/tts";
import type { VocabWord } from "@/lib/types";
import { useApp } from "../AppProvider";
import { GameCompleteScreen } from "./GameCompleteScreen";
import { ReportButton } from "@/components/ReportButton";
import { RafiqFace } from "../learn/RafiqFace";
import { BattleProvider } from "../learn/BattleArena";
import { MistakeExplanation } from "../learn/MistakeExplanation";
import { shuffleDeterministic } from "@/lib/game-characters";

interface LetterTile {
  id: number;
  char: string;
}

export function SpellBuilderGame({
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
    words.filter((w) => /^[a-zA-Z\s-]+$/.test(w.word.trim()))
  );
  const [index, setIndex] = useState(0);
  const [pickedIds, setPickedIds] = useState<number[]>([]);
  const [checked, setChecked] = useState<"idle" | "correct" | "wrong">("idle");
  const [score, setScore] = useState(0);
  const [wrongWords, setWrongWords] = useState<VocabWord[]>([]);
  const [finished, setFinished] = useState(false);
  const [starsEarned, setStarsEarned] = useState(0);
  const [seed, setSeed] = useState(0);
  const [startedAt] = useState(() => Date.now());

  const usableDeck = deck.length > 0 ? deck : words;
  const current = usableDeck[index];

  const targetLetters = useMemo(() => {
    if (!current) return "";
    return current.word.replace(/\s+/g, "").toLowerCase();
  }, [current]);

  const scrambledTiles: LetterTile[] = useMemo(() => {
    const chars = targetLetters.split("").map((char, idx) => ({ id: idx, char }));
    return shuffleDeterministic(chars, `sb:${seed}:${index}:${targetLetters}`);
  }, [targetLetters, index, seed]);

  useEffect(() => {
    if (!finished && current) {
      speakEnglish(current.word, { accent: settings.ttsAccent });
    }
  }, [index, current, finished, settings.ttsAccent]);

  const builtWord = pickedIds
    .map((id) => scrambledTiles.find((t) => t.id === id)?.char || "")
    .join("");

  const handlePickTile = (tileId: number) => {
    if (checked !== "idle" || pickedIds.includes(tileId)) return;
    playFeedbackSound("tap", !soundMuted);
    setPickedIds((prev) => [...prev, tileId]);
  };

  const handleBackspace = () => {
    if (checked !== "idle") return;
    setPickedIds((prev) => prev.slice(0, -1));
  };

  const handleHint = () => {
    if (checked !== "idle") return;
    const nextPos = pickedIds.length;
    if (nextPos >= targetLetters.length) return;
    const neededChar = targetLetters[nextPos];
    const matchTile = scrambledTiles.find(
      (t) => t.char === neededChar && !pickedIds.includes(t.id)
    );
    if (matchTile) {
      playFeedbackSound("tap", !soundMuted);
      setPickedIds((prev) => [...prev, matchTile.id]);
    }
  };

  const handleCheck = () => {
    if (!current || checked !== "idle") return;
    const isCorrect = builtWord === targetLetters;
    setChecked(isCorrect ? "correct" : "wrong");
    playFeedbackSound(isCorrect ? "correct" : "wrong", !soundMuted);
    speakEnglish(current.word, { accent: settings.ttsAccent });

    if (isCorrect) setScore((s) => s + 1);
    else setWrongWords((prev) => [...prev, current]);

    fetch(`/api/words/${current.id}/progress`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ answer: builtWord, mode: "spell-builder" }),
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
          mode: "spell-builder",
          score,
          total: usableDeck.length,
          set_key: usableDeck.map((w) => w.id).join(","),
          duration_sec: Math.round((Date.now() - startedAt) / 1000),
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setStarsEarned(Number(data.stars_earned || 5));
        refreshState();
      }
    } else {
      setPickedIds([]);
      setChecked("idle");
      setIndex((i) => i + 1);
    }
  };

  const restart = (list: VocabWord[]) => {
    setDeck(list);
    setSeed((s) => s + 1);
    setIndex(0);
    setPickedIds([]);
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

  return (
    <div className="rafiq-qfit max-w-2xl mx-auto">
      <div className="flex items-center justify-between text-xs font-bold text-[#5C6370]">
        <span>الكلمة {index + 1} من {usableDeck.length}</span>
        <span className="inline-flex items-center gap-2"><span>الإجابات الصحيحة: {score}</span><ReportButton itemType="word" itemId={current.id} /></span>
      </div>

      <BattleProvider
        key={seed}
        total={usableDeck.length}
        setKey={`spell-builder:${folderId || "v"}:${seed}:${usableDeck.map((w) => w.id).join(",")}`}
        lastResult={checked !== "idle" ? { key: `${current.id}:${index}:${seed}`, correct: checked === "correct" } : null}
      />

      {/* Clue Card */}
      <div className="rafiq-q-scroll space-y-3">
      <div className="tactile-card rounded-3xl p-4 sm:p-5 text-center space-y-2">
        <div className="flex items-center justify-center gap-3"><RafiqFace mood={checked === "correct" ? "happy" : checked === "wrong" ? "sad" : "thinking"} className="w-12 shrink-0 sm:w-14" /><span className="text-4xl select-none">{current.emoji || "📝"}</span></div>
        <div className="text-2xl sm:text-3xl font-extrabold text-[#1F242B]">
          {current.meaning_ar}
        </div>
        {current.phonetic_ar && (
          <div className="text-xs font-bold text-[#146B5E]">تلميح النطق: {current.phonetic_ar}</div>
        )}
        <div className="flex items-center justify-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => speakEnglish(current.word, { accent: settings.ttsAccent })}
            className="tactile-btn tactile-btn-soft px-4 py-2 min-h-[44px] rounded-xl text-xs font-bold text-[#2457A7] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Volume2 className="w-4 h-4" />
            <span>اسمع الكلمة</span>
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
      </div>

      {/* Answer Slots */}
      <div
        dir="ltr"
        className={`tactile-card rounded-2xl p-4 min-h-[76px] flex flex-wrap items-center justify-center gap-2 ${
          checked === "correct"
            ? "border-[#146B5E] bg-[#146B5E]/10"
            : checked === "wrong"
              ? "border-[#C93B3B] bg-[#C93B3B]/10 animate-shake"
              : ""
        }`}
      >
        {targetLetters.split("").map((_, pos) => {
          const tileId = pickedIds[pos];
          const tile = scrambledTiles.find((t) => t.id === tileId);
          return (
            <div
              key={pos}
              className={`w-11 h-12 sm:w-12 sm:h-14 rounded-xl border-2 font-english font-extrabold text-xl sm:text-2xl flex items-center justify-center transition-all ${
                tile
                  ? "bg-[#FFFDF9] border-[#2457A7] text-[#1F242B] shadow-xs"
                  : "bg-[#F2EADB]/70 border-dashed border-[#D1C3AE] text-transparent"
              }`}
            >
              {tile ? tile.char : "_"}
            </div>
          );
        })}
      </div>

      {checked === "wrong" && (
        <div className="text-center text-sm font-bold text-[#C93B3B]">
          الإجابة الصحيحة:{" "}
          <span className="font-english underline" dir="ltr">
            {targetLetters}
          </span>
        </div>
      )}

      {checked === "wrong" && builtWord && (
        <MistakeExplanation
          key={`${current.id}:${builtWord}`}
          kind="word"
          id={current.id}
          chosen={builtWord}
          direction="ar_to_en"
          fallbackCorrect={current.word}
        />
      )}

      {/* Letter Pool */}
      <div className="flex flex-wrap items-center justify-center gap-2.5" dir="ltr">
        {scrambledTiles.map((tile) => {
          const used = pickedIds.includes(tile.id);
          return (
            <button
              key={tile.id}
              type="button"
              disabled={used || checked !== "idle"}
              onClick={() => handlePickTile(tile.id)}
              className={`w-12 h-13 sm:w-14 sm:h-14 rounded-2xl font-english font-extrabold text-xl sm:text-2xl transition-all cursor-pointer ${
                used
                  ? "bg-[#F2EADB] text-[#B5A996] border border-[#E4D9C8] opacity-40 cursor-default"
                  : "tactile-btn tactile-btn-soft text-[#1F242B] hover:border-[#2457A7]"
              }`}
            >
              {tile.char}
            </button>
          );
        })}
      </div>

      {/* Controls */}
      </div>
      <div className="rafiq-next-bar flex flex-wrap items-center justify-between gap-3 pt-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={checked !== "idle" || pickedIds.length === 0}
            onClick={handleBackspace}
            className="tactile-btn tactile-btn-soft px-4 py-2.5 rounded-xl text-sm font-bold inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer"
          >
            <Delete className="w-4 h-4" />
            <span>مسح حرف</span>
          </button>

          <button
            type="button"
            disabled={checked !== "idle" || pickedIds.length >= targetLetters.length}
            onClick={handleHint}
            className="tactile-btn tactile-btn-soft px-4 py-2.5 rounded-xl text-sm font-bold text-[#9A6B16] inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer"
          >
            <Lightbulb className="w-4 h-4" />
            <span>تلميح</span>
          </button>
        </div>

        {checked === "idle" ? (
          <button
            type="button"
            disabled={pickedIds.length < targetLetters.length}
            onClick={handleCheck}
            className="tactile-btn tactile-btn-teal px-6 py-3 rounded-2xl text-sm sm:text-base font-bold disabled:opacity-45 cursor-pointer"
          >
            تحقق من الإجابة
          </button>
        ) : (
          <button
            type="button"
            onClick={handleNext}
            className="tactile-btn tactile-btn-primary px-6 py-3 rounded-2xl text-sm sm:text-base font-bold inline-flex items-center gap-2 cursor-pointer"
          >
            <span>{index + 1 >= usableDeck.length ? "عرض النتيجة" : "التالي"}</span>
            <ArrowLeft className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
}
