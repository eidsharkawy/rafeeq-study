"use client";

import React, { useMemo, useRef, useState } from "react";
import { ArrowLeft, CheckCircle2, Flag, Volume2, XCircle } from "lucide-react";
import { playFeedbackSound, speakWordAuto } from "@/lib/tts";
import { shuffleDeterministic } from "@/lib/game-characters";
import type { QuizQuestion, VocabWord } from "@/lib/types";
import { useApp } from "../AppProvider";
import { GameCompleteScreen } from "./GameCompleteScreen";
import { BattleProvider } from "../learn/BattleArena";
import { useBattleTheme } from "../learn/useBattleTheme";

interface RaceStep {
  key: string;
  wordId?: string;
  questionId?: string;
  prompt: string;
  speakText?: string;
  answer: string;
  options: string[];
  optionsEn: boolean;
}

function buildRaceSteps(words: VocabWord[], questions: QuizQuestion[], seed: number): RaceStep[] {
  if (words.length >= 2) {
    return shuffleDeterministic(words, `sh-w:${seed}`)
      .slice(0, 10)
      .map((w, idx) => {
        const distractors = shuffleDeterministic(
          words.filter((o) => o.id !== w.id),
          `sh-d:${seed}:${w.id}`
        ).slice(0, 3);
        const askMeaning = idx % 2 === 0;
        const options = shuffleDeterministic(
          [w, ...distractors].map((x) => (askMeaning ? x.meaning_ar : x.word)),
          `sh-opt:${seed}:${w.id}`
        );
        return {
          key: w.id,
          wordId: w.id,
          prompt: askMeaning ? `ما معنى كلمة: ${w.word} ؟` : `اختار الكلمة الإنجليزية لـ: ${w.meaning_ar}`,
          speakText: w.word,
          answer: askMeaning ? w.meaning_ar : w.word,
          options,
          optionsEn: !askMeaning,
        };
      });
  }

  return shuffleDeterministic(
    questions.filter((q) => Array.isArray(q.options) && q.options.length >= 2),
    `sh-q:${seed}`
  )
    .slice(0, 10)
    .map((q) => ({
      key: q.id,
      questionId: q.id,
      prompt: q.prompt,
      answer: q.correct_answer,
      options: shuffleDeterministic(q.options, `sh-qo:${seed}:${q.id}`),
      optionsEn: q.options.every((o) => /[a-zA-Z]/.test(o) && !/[\u0600-\u06FF]/.test(o)),
    }));
}

/**
 * «سباق البطل»: سباق حقيقي بين شخصية الطفل المختارة والمنافس — كل إجابة صح تسبق البطل خطوة لخط النهاية.
 */
export function SentenceHeroGame({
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
  const steps = useMemo(() => buildRaceSteps(words, questions, seed), [words, questions, seed]);

  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [score, setScore] = useState(0);
  const [foeSteps, setFoeSteps] = useState(0);
  const [finished, setFinished] = useState(false);
  const [starsEarned, setStarsEarned] = useState(0);
  const startedAtRef = useRef<number>(0);

  if (startedAtRef.current === 0 && typeof window !== "undefined") {
    startedAtRef.current = Date.now();
  }

  const current = steps[index];
  // Question steps arrive without the answer (server grading, audit A3):
  // the correct answer is revealed by /api/learn/answer after picking.
  const [revealedAnswer, setRevealedAnswer] = useState("");
  const [grading, setGrading] = useState(false);
  const effectiveAnswer = current ? current.answer || revealedAnswer : "";
  const isRight = picked !== null && current && effectiveAnswer
    ? picked.trim().toLowerCase() === effectiveAnswer.trim().toLowerCase()
    : false;

  const choose = async (opt: string) => {
    if (picked !== null || grading || !current) return;
    setPicked(opt);
    let ok: boolean;
    if (current.questionId && !current.answer) {
      setGrading(true);
      try {
        const res = await fetch("/api/learn/answer", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: current.questionId, answer: opt }),
        });
        if (res.ok) {
          const data = await res.json();
          ok = Boolean(data.correct);
          setRevealedAnswer(String(data.correct_answer || ""));
        } else {
          ok = false;
        }
      } catch {
        ok = false;
      }
      setGrading(false);
    } else {
      ok = opt.trim().toLowerCase() === current.answer.trim().toLowerCase();
    }
    playFeedbackSound(ok ? "correct" : "wrong", !soundMuted);
    if (current.speakText) speakWordAuto(current.speakText, { accent: settings.ttsAccent });
    if (ok) setScore((s) => s + 1);
    else setFoeSteps((f) => f + 1);

    if (current.wordId) {
      fetch(`/api/words/${current.wordId}/progress`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answer: opt, mode: "sentence-hero" }),
      }).catch(() => {});
    }
  };

  const next = async () => {
    if (index + 1 >= steps.length) {
      setFinished(true);
      playFeedbackSound("complete", !soundMuted);
      const res = await fetch("/api/practice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          folder_id: folderId,
          mode: "sentence-hero",
          score,
          total: steps.length,
          set_key: steps.map((x) => x.key).join(","),
          duration_sec: Math.max(1, Math.round((Date.now() - (startedAtRef.current || Date.now())) / 1000)),
        }),
      }).catch(() => null);
      if (res?.ok) {
        const j = await res.json();
        setStarsEarned(Number(j.stars_earned || 5));
        refreshState();
      }
      return;
    }
    setPicked(null);
    setRevealedAnswer("");
    setIndex((i) => i + 1);
  };

  const restart = () => {
    setSeed((s) => s + 1);
    setIndex(0);
    setPicked(null);
    setRevealedAnswer("");
    setScore(0);
    setFoeSteps(0);
    setFinished(false);
    startedAtRef.current = Date.now();
  };

  if (finished) {
    return (
      <GameCompleteScreen
        score={score}
        total={steps.length}
        starsEarned={starsEarned}
        backHref={backHref}
        onRetryAll={restart}
      />
    );
  }

  if (!current) {
    return (
      <div className="max-w-xl mx-auto tactile-card rounded-3xl p-8 text-center font-bold text-[#5C6370]">
        لا يوجد محتوى كافٍ لبدء سباق البطل حالياً.
      </div>
    );
  }

  const totalLen = Math.max(1, steps.length);
  const heroPct = Math.min(92, Math.round((score / totalLen) * 90));
  const foePct = Math.min(92, Math.round((foeSteps / totalLen) * 90));

  return (
    <div className="rafiq-qfit max-w-2xl mx-auto w-full">
      <div className="flex items-center justify-between text-xs font-extrabold text-[#5C6370]">
        <span>محطة {index + 1} من {steps.length}</span>
        <span>تقدّم {theme.heroEmoji}: {score} خطوة</span>
      </div>

      <BattleProvider
        key={seed}
        total={steps.length}
        setKey={`sentence-hero:${folderId || "v"}:${seed}`}
        lastResult={picked !== null ? { key: `sh:${seed}:${index}:${current.key}`, correct: isRight } : null}
      />

      {/* مضمار السباق البصري */}
      <section
        className="rounded-3xl border-2 border-[#E4D9C8] p-3.5 space-y-2"
        style={{ background: `linear-gradient(180deg, ${theme.skyFrom} 0%, ${theme.skyTo} 100%)` }}
        aria-label="مضمار سباق البطل"
      >
        <div className="relative h-8 rounded-full bg-[#FFFDF9]/90 border border-[#E4D9C8] px-3 flex items-center">
          <span
            className="absolute transition-all duration-500 text-lg leading-none"
            style={{ right: `${heroPct}%` }}
            aria-hidden="true"
          >
            {theme.heroEmoji}
          </span>
          <Flag className="w-4 h-4 text-[#146B5E] mr-auto" aria-hidden="true" />
        </div>
        <div className="relative h-8 rounded-full bg-[#FFFDF9]/80 border border-[#E4D9C8] px-3 flex items-center">
          <span
            className="absolute transition-all duration-500 text-lg leading-none"
            style={{ right: `${foePct}%` }}
            aria-hidden="true"
          >
            {theme.villainEmoji}
          </span>
          <Flag className="w-4 h-4 text-[#C93B3B] mr-auto" aria-hidden="true" />
        </div>
      </section>

      {/* بطاقة السؤال */}
      <div className="rafiq-q-scroll tactile-card rounded-3xl p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg sm:text-xl font-extrabold text-[#1F242B] leading-snug">{current.prompt}</h2>
          {current.speakText && (
            <button
              type="button"
              onClick={() => speakWordAuto(current.speakText!, { accent: settings.ttsAccent })}
              className="w-10 h-10 rounded-xl bg-[#2457A7]/12 text-[#2457A7] inline-flex items-center justify-center shrink-0 cursor-pointer"
              aria-label="نطق"
            >
              <Volume2 className="w-5 h-5" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {current.options.map((opt) => {
            const isChoice = picked === opt;
            const rightOpt = effectiveAnswer
              ? opt.trim().toLowerCase() === effectiveAnswer.trim().toLowerCase()
              : false;
            let style = "bg-[#FFFDF9] border-[#E4D9C8] text-[#1F242B] hover:border-[#2457A7]";
            if (picked !== null) {
              if (rightOpt) style = "bg-[#146B5E]/15 border-[#146B5E] text-[#146B5E]";
              else if (isChoice) style = "bg-[#C93B3B]/12 border-[#C93B3B] text-[#C93B3B] animate-shake";
              else style = "bg-[#FFFDF9] border-[#E4D9C8] opacity-55";
            }
            return (
              <button
                key={opt}
                type="button"
                disabled={picked !== null}
                onClick={() => choose(opt)}
                dir={current.optionsEn ? "ltr" : "rtl"}
                className={`rafiq-question-option min-h-[52px] px-4 py-3 rounded-2xl border-2 font-extrabold text-base flex items-center justify-between gap-2 transition-all cursor-pointer disabled:cursor-default ${
                  current.optionsEn ? "font-english" : ""
                } ${style}`}
              >
                <span>{opt}</span>
                {picked !== null && rightOpt && <CheckCircle2 className="w-5 h-5 text-[#146B5E] shrink-0" />}
                {picked !== null && isChoice && !rightOpt && <XCircle className="w-5 h-5 text-[#C93B3B] shrink-0" />}
              </button>
            );
          })}
        </div>

        {picked !== null && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={next}
              className="tactile-btn tactile-btn-primary px-6 py-3 rounded-2xl font-extrabold inline-flex items-center gap-2 cursor-pointer"
            >
              <span>{index + 1 >= steps.length ? "خط النهاية 🏁" : "الخطوة التالية"}</span>
              <ArrowLeft className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
