"use client";

import React, { useMemo, useState } from "react";
import { ArrowLeft, CheckCircle2, Volume2, XCircle } from "lucide-react";
import { playFeedbackSound, speakWordAuto } from "@/lib/tts";
import type { VocabWord } from "@/lib/types";
import { useApp } from "../AppProvider";
import { GameCompleteScreen } from "./GameCompleteScreen";
import { ReportButton } from "@/components/ReportButton";
import { RafiqFace } from "../learn/RafiqFace";
import { BattleProvider } from "../learn/BattleArena";
import { MistakeExplanation } from "../learn/MistakeExplanation";

interface McqRoundItem {
  word: VocabWord;
  direction: "en_to_ar" | "ar_to_en";
  options: Array<{ id: string; label: string; isEn: boolean }>;
}

function buildRounds(sourceWords: VocabWord[], poolWords: VocabWord[], seed: number): McqRoundItem[] {
  void seed;
  const shuffled = [...sourceWords].sort(() => Math.random() - 0.5);
  return shuffled.map((word, idx) => {
    const direction: "en_to_ar" | "ar_to_en" = idx % 2 === 0 ? "en_to_ar" : "ar_to_en";
    const others = poolWords
      .filter((w) => w.id !== word.id)
      .sort(() => Math.random() - 0.5)
      .slice(0, 3);

    const choices = [word, ...others]
      .sort(() => Math.random() - 0.5)
      .map((item) => ({
        id: item.id,
        label: direction === "en_to_ar" ? item.meaning_ar : item.word,
        isEn: direction === "ar_to_en",
      }));

    return { word, direction, options: choices };
  });
}

export function VocabMcqGame({
  words,
  folderId,
  backHref,
}: {
  words: VocabWord[];
  folderId: string | null;
  backHref: string;
}) {
  const { settings, soundMuted, refreshState } = useApp();
  const [seed, setSeed] = useState(0);
  const [activeWords, setActiveWords] = useState<VocabWord[]>(words);
  const rounds = useMemo(() => buildRounds(activeWords, words, seed), [activeWords, words, seed]);

  const [index, setIndex] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [score, setScore] = useState(0);
  const [wrongWords, setWrongWords] = useState<VocabWord[]>([]);
  const [finished, setFinished] = useState(false);
  const [starsEarned, setStarsEarned] = useState(0);
  const [startedAt] = useState(() => Date.now());

  const current = rounds[index];

  const handleSelect = (optionId: string) => {
    if (selectedId || !current) return;
    setSelectedId(optionId);
    const isCorrect = optionId === current.word.id;

    playFeedbackSound(isCorrect ? "correct" : "wrong", !soundMuted);
    if (current.direction === "ar_to_en") {
      speakWordAuto(current.word.word, { accent: settings.ttsAccent });
    }

    if (isCorrect) {
      setScore((s) => s + 1);
    } else {
      setWrongWords((prev) => [...prev, current.word]);
    }

    fetch(`/api/words/${current.word.id}/progress`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ correct: isCorrect, mode: "vocab-mcq" }),
    }).catch(() => {});
  };

  const handleNext = async () => {
    if (index + 1 >= rounds.length) {
      setFinished(true);
      playFeedbackSound("complete", !soundMuted);
      const res = await fetch("/api/practice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          folder_id: folderId,
          mode: "vocab-mcq",
          score,
          total: rounds.length,
          set_key: rounds.map((r) => r.word.id).join(","),
          duration_sec: Math.round((Date.now() - startedAt) / 1000),
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setStarsEarned(Number(data.stars_earned || 5));
        refreshState();
      }
    } else {
      setSelectedId(null);
      setIndex((i) => i + 1);
    }
  };

  const restart = (list: VocabWord[]) => {
    setActiveWords(list);
    setSeed((s) => s + 1);
    setIndex(0);
    setSelectedId(null);
    setScore(0);
    setWrongWords([]);
    setFinished(false);
  };

  if (finished) {
    return (
      <GameCompleteScreen
        score={score}
        total={rounds.length}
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
        <span>السؤال {index + 1} من {rounds.length}</span>
        <span className="inline-flex items-center gap-2"><span>الإجابات الصحيحة: {score}</span><ReportButton itemType="word" itemId={current.word.id} /></span>
      </div>
      <div className="h-2.5 rounded-full bg-[#F2EADB] border border-[#E4D9C8] overflow-hidden">
        <div
          className="h-full bg-[#146B5E] transition-all duration-300"
          style={{ width: `${Math.round(((index + 1) / rounds.length) * 100)}%` }}
        />
      </div>

      <BattleProvider
        key={seed}
        total={rounds.length}
        setKey={`vocab-mcq:${folderId || "v"}:${seed}:${rounds.map((r) => r.word.id).join(",")}`}
        lastResult={selectedId ? { key: `${current.word.id}:${index}:${seed}`, correct: selectedId === current.word.id } : null}
      />

      <div className="rafiq-q-scroll space-y-3">
      {/* Question Card */}
      <div className="tactile-card rounded-3xl p-4 sm:p-5 text-center space-y-2">
        <div className="text-xs font-bold text-[#5C6370]">
          {current.direction === "en_to_ar"
            ? "اختر المعنى العربي الصحيح للكلمة:"
            : "اختر الكلمة الإنجليزية الصحيحة للمعنى:"}
        </div>

        <div className="flex items-center justify-center gap-3"><RafiqFace mood={!selectedId ? "thinking" : selectedId === current.word.id ? "happy" : "sad"} className="w-12 shrink-0 sm:w-14" /><span className="text-4xl select-none">{current.word.emoji || "📝"}</span></div>

        {current.direction === "en_to_ar" ? (
          <div className="flex items-center justify-center gap-3" dir="ltr">
            <span className="font-english font-extrabold text-3xl sm:text-4xl text-[#1F242B]">
              {current.word.word}
            </span>
            <button
              type="button"
              onClick={() => speakWordAuto(current.word.word, { accent: settings.ttsAccent })}
              className="w-11 h-11 rounded-xl bg-[#2457A7]/12 text-[#2457A7] flex items-center justify-center cursor-pointer"
              aria-label="نطق الكلمة"
            >
              <Volume2 className="w-5 h-5" />
            </button>
          </div>
        ) : (
          <div className="text-2xl sm:text-3xl font-extrabold text-[#1F242B]">
            {current.word.meaning_ar}
          </div>
        )}
      </div>

      {/* Options */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {current.options.map((opt) => {
          const isPicked = selectedId === opt.id;
          const isRight = opt.id === current.word.id;
          let style = "bg-[#FFFDF9] border-[#E4D9C8] text-[#1F242B] hover:border-[#2457A7]";

          if (selectedId) {
            if (isRight) {
              style = "bg-[#146B5E]/15 border-[#146B5E] text-[#146B5E]";
            } else if (isPicked && !isRight) {
              style = "bg-[#C93B3B]/12 border-[#C93B3B] text-[#C93B3B] animate-shake";
            } else {
              style = "bg-[#FFFDF9] border-[#E4D9C8] opacity-55";
            }
          }

          return (
            <button
              key={opt.id}
              type="button"
              disabled={Boolean(selectedId)}
              onClick={() => handleSelect(opt.id)}
              dir={opt.isEn ? "ltr" : "rtl"}
              className={`rafiq-question-option min-h-[52px] px-4 py-3 rounded-2xl border-2 font-bold text-lg transition-all flex items-center justify-between gap-2 cursor-pointer disabled:cursor-default ${
                opt.isEn ? "font-english" : ""
              } ${style}`}
            >
              <span>{opt.label}</span>
              {selectedId && isRight && <CheckCircle2 className="w-5 h-5 text-[#146B5E] shrink-0" />}
              {selectedId && isPicked && !isRight && <XCircle className="w-5 h-5 text-[#C93B3B] shrink-0" />}
            </button>
          );
        })}
      </div>

      {selectedId && selectedId !== current.word.id && (
        <MistakeExplanation
          key={`${current.word.id}:${selectedId}:${current.direction}`}
          kind="word"
          id={current.word.id}
          chosen={current.options.find((o) => o.id === selectedId)?.label || selectedId}
          direction={current.direction}
          fallbackCorrect={current.direction === "en_to_ar" ? current.word.meaning_ar : current.word.word}
        />
      )}

      </div>
      {selectedId && (
        <div className="rafiq-next-bar flex justify-end">
          <button
            type="button"
            onClick={handleNext}
            className="tactile-btn tactile-btn-primary px-6 py-3 rounded-2xl font-bold inline-flex items-center gap-2 cursor-pointer"
          >
            <span>{index + 1 >= rounds.length ? "عرض النتيجة" : "السؤال التالي"}</span>
            <ArrowLeft className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
