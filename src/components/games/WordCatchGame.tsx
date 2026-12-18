"use client";

import React, { useMemo, useRef, useState } from "react";
import { ArrowLeft, CheckCircle2, Flame, Sparkles, Volume2, XCircle } from "lucide-react";
import { playFeedbackSound, speakWordAuto } from "@/lib/tts";
import { shuffleDeterministic } from "@/lib/game-characters";
import type { QuizQuestion, VocabWord } from "@/lib/types";
import { useApp } from "../AppProvider";
import { GameCompleteScreen } from "./GameCompleteScreen";
import { BattleProvider } from "../learn/BattleArena";
import { useBattleTheme } from "../learn/useBattleTheme";

interface BubbleOption {
  id: string;
  label: string;
  isEn: boolean;
  isCorrect: boolean;
}

interface CatchRound {
  key: string;
  wordId?: string;
  questionId?: string;
  prompt: string;
  speakText?: string;
  emoji: string;
  answerLabel: string;
  options: BubbleOption[];
}

const BUBBLE_TONES = [
  "bg-[#FFFDF9] border-[#2457A7] text-[#1F242B] hover:bg-[#2457A7]/10",
  "bg-[#FFFDF9] border-[#146B5E] text-[#1F242B] hover:bg-[#146B5E]/10",
  "bg-[#FFFDF9] border-[#C44A20] text-[#1F242B] hover:bg-[#C44A20]/10",
  "bg-[#FFFDF9] border-[#7A4FB5] text-[#1F242B] hover:bg-[#7A4FB5]/10",
];

function buildRounds(words: VocabWord[], questions: QuizQuestion[], seed: number): CatchRound[] {
  if (words.length >= 2) {
    const picked = shuffleDeterministic(words, `wc:${seed}`).slice(0, 12);
    return picked.map((w, idx) => {
      const pool = shuffleDeterministic(
        words.filter((o) => o.id !== w.id),
        `wc-opt:${seed}:${w.id}:${idx}`
      ).slice(0, 3);
      const enToAr = idx % 2 === 0;
      const options = shuffleDeterministic(
        [w, ...pool].map((item) => ({
          id: item.id,
          label: enToAr ? item.meaning_ar : item.word,
          isEn: !enToAr,
          isCorrect: item.id === w.id,
        })),
        `wc-shuf:${seed}:${w.id}`
      );
      return {
        key: w.id,
        wordId: w.id,
        prompt: enToAr ? w.word : w.meaning_ar,
        speakText: w.word,
        emoji: w.emoji || "🎈",
        answerLabel: enToAr ? w.meaning_ar : w.word,
        options,
      };
    });
  }

  return shuffleDeterministic(
    questions.filter((q) => Array.isArray(q.options) && q.options.length >= 2),
    `wc-q:${seed}`
  )
    .slice(0, 12)
    .map((q) => ({
      key: q.id,
      questionId: q.id,
      prompt: q.prompt,
      emoji: "🎯",
      answerLabel: q.correct_answer,
      options: shuffleDeterministic(q.options, `wc-qopt:${seed}:${q.id}`).map((opt, oi) => ({
        id: `${q.id}:${oi}`,
        label: opt,
        isEn: /[a-zA-Z]/.test(opt) && !/[\u0600-\u06FF]/.test(opt),
        isCorrect: opt.trim().toLowerCase() === q.correct_answer.trim().toLowerCase(),
      })),
    }));
}

/**
 * لعبة «صياد الكلمات» التفاعلية: بالونات كلمات ملونة تطفو في ساحة اللعب،
 * يختار الطفل الكلمة/المعنى الصحيح وتدعم كل الشخصيات القابلة للاختيار.
 */
export function WordCatchGame({
  words,
  questions = [],
  folderId,
  backHref,
}: {
  words: VocabWord[];
  questions?: QuizQuestion[];
  folderId: string | null;
  backHref: string;
}) {
  const { settings, soundMuted, activeChild, refreshState } = useApp();
  const { theme } = useBattleTheme(activeChild?.id);
  const [seed, setSeed] = useState(1);
  const rounds = useMemo(() => buildRounds(words, questions, seed), [words, questions, seed]);

  const [index, setIndex] = useState(0);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [finished, setFinished] = useState(false);
  const [starsEarned, setStarsEarned] = useState(0);
  const startedAtRef = useRef<number>(0);

  if (startedAtRef.current === 0 && typeof window !== "undefined") {
    startedAtRef.current = Date.now();
  }

  const current = rounds[index];
  const currentOpt = pickedId && current ? current.options.find((o) => o.id === pickedId) : undefined;
  // Question rounds arrive without answers (server grading, audit A3):
  // grading result for the picked bubble arrives from /api/learn/answer.
  const [gradedPick, setGradedPick] = useState<{ correct: boolean; correctAnswer: string } | null>(null);
  const [grading, setGrading] = useState(false);
  const optCorrect = (opt: BubbleOption): boolean => {
    if (current?.questionId && gradedPick) {
      return opt.label.trim().toLowerCase() === gradedPick.correctAnswer.trim().toLowerCase();
    }
    return opt.isCorrect;
  };
  const pickedCorrect = currentOpt
    ? current?.questionId && gradedPick
      ? gradedPick.correct
      : currentOpt.isCorrect
    : false;

  const handleCatch = async (opt: BubbleOption) => {
    if (pickedId || grading || !current) return;
    setPickedId(opt.id);
    let correct = opt.isCorrect;
    if (current.questionId && !current.answerLabel) {
      setGrading(true);
      try {
        const res = await fetch("/api/learn/answer", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: current.questionId, answer: opt.label }),
        });
        if (res.ok) {
          const data = await res.json();
          correct = Boolean(data.correct);
          setGradedPick({ correct, correctAnswer: String(data.correct_answer || "") });
        } else {
          setGradedPick({ correct: false, correctAnswer: "" });
        }
      } catch {
        setGradedPick({ correct: false, correctAnswer: "" });
      }
      setGrading(false);
    }
    playFeedbackSound(correct ? "correct" : "wrong", !soundMuted);
    if (current.speakText) {
      speakWordAuto(current.speakText, { accent: settings.ttsAccent });
    }
    if (correct) {
      setScore((s) => s + 1);
      setStreak((st) => st + 1);
    } else {
      setStreak(0);
    }
    if (current.wordId) {
      fetch(`/api/words/${current.wordId}/progress`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answer: opt.label, mode: "word-catch" }),
      }).catch(() => {});
    }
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
          mode: "word-catch",
          score,
          total: rounds.length,
          set_key: rounds.map((x) => x.key).join(","),
          duration_sec: Math.max(1, Math.round((Date.now() - (startedAtRef.current || Date.now())) / 1000)),
        }),
      }).catch(() => null);
      if (res?.ok) {
        const data = await res.json();
        setStarsEarned(Number(data.stars_earned || 5));
        refreshState();
      }
      return;
    }
    setPickedId(null);
    setGradedPick(null);
    setIndex((i) => i + 1);
  };

  const restart = () => {
    setSeed((s) => s + 1);
    setIndex(0);
    setPickedId(null);
    setGradedPick(null);
    setScore(0);
    setStreak(0);
    setFinished(false);
    startedAtRef.current = Date.now();
  };

  if (finished) {
    return (
      <GameCompleteScreen
        score={score}
        total={rounds.length}
        starsEarned={starsEarned}
        backHref={backHref}
        onRetryAll={restart}
      />
    );
  }

  if (!current) {
    return (
      <div className="max-w-xl mx-auto tactile-card rounded-3xl p-8 text-center font-bold text-[#5C6370]">
        لا يوجد محتوى كافٍ لتشغيل صياد الكلمات حالياً.
      </div>
    );
  }

  return (
    <div className="rafiq-qfit max-w-2xl mx-auto w-full">
      <div className="flex items-center justify-between text-xs font-extrabold text-[#5C6370]">
        <span>بالون {index + 1} من {rounds.length} • شخصية {theme.heroEmoji}</span>
        <div className="flex items-center gap-2">
          {streak >= 2 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#C44A20]/12 px-2.5 py-0.5 text-[#C44A20]">
              <Flame className="w-3.5 h-3.5" /> سلسلة ×{streak}
            </span>
          )}
          <span className="rounded-full bg-[#146B5E]/12 px-2.5 py-0.5 text-[#146B5E]">
            صيد: {score}
          </span>
        </div>
      </div>

      <BattleProvider
        key={seed}
        total={rounds.length}
        setKey={`word-catch:${folderId || "v"}:${seed}`}
        lastResult={
          currentOpt
            ? { key: `wc:${seed}:${index}:${current.key}`, correct: pickedCorrect }
            : null
        }
      />

      <div
        className="rafiq-q-scroll rounded-3xl border-2 border-[#E4D9C8] p-4 sm:p-6 space-y-4 shadow-sm"
        style={{ background: `linear-gradient(180deg, ${theme.skyFrom} 0%, ${theme.skyTo} 100%)` }}
      >
        {/* الهدف */}
        <div className="rounded-2xl bg-[#FFFDF9]/95 border border-[#E4D9C8] p-4 text-center space-y-2 shadow-xs">
          <div className="text-xs font-bold text-[#5C6370]">اضغط على البالون الصح قبل ما يطير:</div>
          <div className="flex items-center justify-center gap-2.5 flex-wrap">
            <span className="text-3xl select-none">{current.emoji}</span>
            <h2
              dir={/[a-zA-Z]/.test(current.prompt) && !/[\u0600-\u06FF]/.test(current.prompt) ? "ltr" : "rtl"}
              className="text-xl sm:text-3xl font-extrabold text-[#1F242B]"
            >
              {current.prompt}
            </h2>
            {current.speakText && (
              <button
                type="button"
                onClick={() => speakWordAuto(current.speakText!, { accent: settings.ttsAccent })}
                className="w-10 h-10 rounded-xl bg-[#2457A7]/12 text-[#2457A7] inline-flex items-center justify-center cursor-pointer"
                aria-label="نطق الكلمة"
              >
                <Volume2 className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>

        {/* بالونات الكلمات */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {current.options.map((opt, oi) => {
            const picked = pickedId === opt.id;
            let cls = BUBBLE_TONES[oi % BUBBLE_TONES.length];
            if (pickedId) {
              if (optCorrect(opt)) cls = "bg-[#146B5E] border-[#0F4E45] text-[#FFFDF9] scale-[1.02]";
              else if (picked) cls = "bg-[#C93B3B] border-[#9E2B2B] text-[#FFFDF9] animate-shake";
              else cls = "bg-[#FFFDF9]/70 border-[#E4D9C8] text-[#5C6370] opacity-55";
            }
            return (
              <button
                key={opt.id}
                type="button"
                disabled={Boolean(pickedId)}
                onClick={() => handleCatch(opt)}
                dir={opt.isEn ? "ltr" : "rtl"}
                className={`rafiq-question-option rounded-full border-[3px] px-5 py-4 min-h-[60px] font-extrabold text-base sm:text-lg shadow-sm transition-all flex items-center justify-between gap-2 cursor-pointer disabled:cursor-default ${
                  opt.isEn ? "font-english" : ""
                } ${cls}`}
              >
                <span className="inline-flex items-center gap-2">
                  <Sparkles className="w-4 h-4 shrink-0 opacity-75" aria-hidden="true" />
                  <span>{opt.label}</span>
                </span>
                {pickedId && optCorrect(opt) && <CheckCircle2 className="w-5 h-5 shrink-0" />}
                {pickedId && picked && !optCorrect(opt) && <XCircle className="w-5 h-5 shrink-0" />}
              </button>
            );
          })}
        </div>

        {pickedId && (
          <div className="flex items-center justify-between gap-3 pt-1">
            <span className={`text-sm font-extrabold ${pickedCorrect ? "text-[#146B5E]" : "text-[#C93B3B]"}`}>
              {pickedCorrect ? "صيدة ممتازة! 🎉" : `الإجابة الصح: ${gradedPick?.correctAnswer || current.answerLabel}`}
            </span>
            <button
              type="button"
              onClick={handleNext}
              className="tactile-btn tactile-btn-primary px-6 py-3 rounded-2xl font-extrabold inline-flex items-center gap-2 cursor-pointer"
            >
              <span>{index + 1 >= rounds.length ? "عرض النتيجة" : "البالون التالي"}</span>
              <ArrowLeft className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
