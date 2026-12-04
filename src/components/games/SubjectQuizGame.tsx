"use client";

import React, { useState } from "react";
import { ArrowLeft, CheckCircle2, HelpCircle, XCircle } from "lucide-react";
import { playFeedbackSound } from "@/lib/tts";
import type { QuizQuestion } from "@/lib/types";
import { useApp } from "../AppProvider";
import { GameCompleteScreen } from "./GameCompleteScreen";
import { ReportButton } from "@/components/ReportButton";

function normalizeAnswer(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, "") // remove Arabic harakat
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/\s+/g, " ");
}

export function SubjectQuizGame({
  questions,
  folderId,
  backHref,
}: {
  questions: QuizQuestion[];
  folderId: string | null;
  backHref: string;
}) {
  const { soundMuted, refreshState } = useApp();
  const [activeQs, setActiveQs] = useState<QuizQuestion[]>(questions);
  const [index, setIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState<string>("");
  const [fillInput, setFillInput] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [isCorrect, setIsCorrect] = useState(false);
  const [score, setScore] = useState(0);
  const [wrongQs, setWrongQs] = useState<QuizQuestion[]>([]);
  const [finished, setFinished] = useState(false);
  const [starsEarned, setStarsEarned] = useState(0);
  const [startedAt] = useState(() => Date.now());

  const current = activeQs[index];

  const logAnswer = (questionId: string, right: boolean) => {
    // Feeds "مراجعة اليوم": wrong answers come back in the daily spaced review.
    fetch("/api/learn/answer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: questionId, correct: right }),
    }).catch(() => {});
  };

  const handlePickOption = (opt: string) => {
    if (submitted || !current) return;
    setSelectedOption(opt);
    const right = normalizeAnswer(opt) === normalizeAnswer(current.correct_answer);
    setIsCorrect(right);
    setSubmitted(true);
    playFeedbackSound(right ? "correct" : "wrong", !soundMuted);
    logAnswer(current.id, right);
    if (right) setScore((s) => s + 1);
    else setWrongQs((prev) => [...prev, current]);
  };

  const handleSubmitFill = (e: React.FormEvent) => {
    e.preventDefault();
    if (submitted || !current || !fillInput.trim()) return;
    const right = normalizeAnswer(fillInput) === normalizeAnswer(current.correct_answer);
    setIsCorrect(right);
    setSubmitted(true);
    playFeedbackSound(right ? "correct" : "wrong", !soundMuted);
    logAnswer(current.id, right);
    if (right) setScore((s) => s + 1);
    else setWrongQs((prev) => [...prev, current]);
  };

  const handleNext = async () => {
    if (index + 1 >= activeQs.length) {
      setFinished(true);
      playFeedbackSound("complete", !soundMuted);
      const res = await fetch("/api/practice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          folder_id: folderId,
          mode: "subject-quiz",
          score,
          total: activeQs.length,
          duration_sec: Math.round((Date.now() - startedAt) / 1000),
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setStarsEarned(Number(data.stars_earned || 5));
        refreshState();
      }
    } else {
      setSelectedOption("");
      setFillInput("");
      setSubmitted(false);
      setIsCorrect(false);
      setIndex((i) => i + 1);
    }
  };

  const restart = (list: QuizQuestion[]) => {
    setActiveQs(list);
    setIndex(0);
    setSelectedOption("");
    setFillInput("");
    setSubmitted(false);
    setIsCorrect(false);
    setScore(0);
    setWrongQs([]);
    setFinished(false);
  };

  if (finished) {
    return (
      <GameCompleteScreen
        score={score}
        total={activeQs.length}
        starsEarned={starsEarned}
        backHref={backHref}
        wrongCount={wrongQs.length}
        onRetryWrong={() => restart(wrongQs)}
        onRetryAll={() => restart(questions)}
      />
    );
  }

  if (!current) return null;

  const typeLabel =
    current.question_type === "true_false"
      ? "صح أم خطأ"
      : current.question_type === "fill_blank"
        ? "أكمل الفراغ"
        : "اختيار من متعدد";

  const options =
    current.question_type === "true_false"
      ? ["صح", "خطأ"]
      : current.options;

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <div className="flex items-center justify-between text-xs font-bold text-[#5C6370]">
        <span>السؤال {index + 1} من {activeQs.length}</span>
        <span className="inline-flex items-center gap-2"><span>الدرجة: {score}</span><ReportButton itemType="question" itemId={current.id} /></span>
      </div>
      <div className="h-2.5 rounded-full bg-[#F2EADB] border border-[#E4D9C8] overflow-hidden">
        <div
          className="h-full bg-[#C44A20] transition-all duration-300"
          style={{ width: `${Math.round(((index + 1) / activeQs.length) * 100)}%` }}
        />
      </div>

      {/* Question Prompt */}
      <div className="tactile-card rounded-3xl p-6 sm:p-8 space-y-3">
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F2EADB] text-xs font-bold text-[#5C6370]">
          <HelpCircle className="w-3.5 h-3.5" />
          <span>{typeLabel}</span>
        </span>

        <h2 className="text-xl sm:text-2xl font-extrabold text-[#1F242B] leading-relaxed">
          {current.prompt}
        </h2>
      </div>

      {/* Options or Fill-in-Blank */}
      {current.question_type === "fill_blank" ? (
        <form onSubmit={handleSubmitFill} className="space-y-3">
          <input
            type="text"
            value={fillInput}
            onChange={(e) => setFillInput(e.target.value)}
            disabled={submitted}
            placeholder="اكتب إجابتك هنا..."
            className="w-full p-4 rounded-2xl bg-[#FFFDF9] border-2 border-[#E4D9C8] focus:border-[#2457A7] outline-none text-lg font-bold text-[#1F242B]"
          />
          {!submitted && (
            <button
              type="submit"
              disabled={!fillInput.trim()}
              className="tactile-btn tactile-btn-teal px-6 py-3 rounded-2xl font-bold disabled:opacity-45 cursor-pointer"
            >
              تأكيد الإجابة
            </button>
          )}
        </form>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {options.map((opt, idx) => {
            const picked = selectedOption === opt;
            const right = normalizeAnswer(opt) === normalizeAnswer(current.correct_answer);
            let style = "bg-[#FFFDF9] border-[#E4D9C8] text-[#1F242B] hover:border-[#2457A7]";

            if (submitted) {
              if (right) style = "bg-[#146B5E]/15 border-[#146B5E] text-[#146B5E]";
              else if (picked) style = "bg-[#C93B3B]/12 border-[#C93B3B] text-[#C93B3B] animate-shake";
              else style = "bg-[#FFFDF9] border-[#E4D9C8] opacity-55";
            }

            return (
              <button
                key={idx}
                type="button"
                disabled={submitted}
                onClick={() => handlePickOption(opt)}
                className={`p-4 sm:p-5 rounded-2xl border-2 font-bold text-base sm:text-lg text-right flex items-center justify-between gap-2 transition-all cursor-pointer disabled:cursor-default ${style}`}
              >
                <span>{opt}</span>
                {submitted && right && <CheckCircle2 className="w-5 h-5 text-[#146B5E] shrink-0" />}
                {submitted && picked && !right && <XCircle className="w-5 h-5 text-[#C93B3B] shrink-0" />}
              </button>
            );
          })}
        </div>
      )}

      {/* Explanation Feedback */}
      {submitted && (
        <div
          className={`rounded-2xl p-4 sm:p-5 border-2 space-y-1.5 ${
            isCorrect
              ? "bg-[#146B5E]/10 border-[#146B5E]/40 text-[#146B5E]"
              : "bg-[#C93B3B]/10 border-[#C93B3B]/40 text-[#9B2222]"
          }`}
        >
          <div className="font-extrabold text-base">
            {isCorrect
              ? "أحسنت! إجابة صحيحة"
              : `الإجابة الصحيحة هي: ${current.correct_answer}`}
          </div>
          {current.explanation_ar && (
            <p className="text-sm text-[#1F242B] leading-relaxed">{current.explanation_ar}</p>
          )}
        </div>
      )}

      {submitted && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={handleNext}
            className="tactile-btn tactile-btn-primary px-6 py-3 rounded-2xl font-bold inline-flex items-center gap-2 cursor-pointer"
          >
            <span>{index + 1 >= activeQs.length ? "عرض النتيجة" : "السؤال التالي"}</span>
            <ArrowLeft className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
