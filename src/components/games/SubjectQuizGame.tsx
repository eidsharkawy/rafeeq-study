"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, CheckCircle2, HelpCircle, XCircle } from "lucide-react";
import { ensureChoiceQuestion, isCorruptChoiceQuestion } from "@/lib/quiz-choice-helper";
import { RafiqFace } from "../learn/RafiqFace";
import { BattleProvider } from "../learn/BattleArena";
import { MistakeExplanation } from "../learn/MistakeExplanation";
import { playFeedbackSound } from "@/lib/tts";
import type { QuizQuestion } from "@/lib/types";
import { useApp } from "../AppProvider";
import { GameCompleteScreen } from "./GameCompleteScreen";
import { ReportButton } from "@/components/ReportButton";

/** ثواني منقضية منذ لحظة بدء المحاولة — تُحسب وقت الإرسال فقط، لا أثناء الـrender. */
function elapsedSecondsSince(startMs: number): number {
  return Math.round((Date.now() - startMs) / 1000);
}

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
  const [activeQs, setActiveQs] = useState<QuizQuestion[]>(() =>
    questions.filter(
      (q) =>
        !isCorruptChoiceQuestion(q) &&
        // Public (student) questions carry no correct_answer: a question is
        // playable when it is true/false or has at least 2 stored options.
        // Legacy full rows (parent preview) stay playable as before.
        (q.correct_answer !== "" ||
          q.question_type === "true_false" ||
          (Array.isArray(q.options) && q.options.length >= 2))
    )
  );
  const [attemptSeed, setAttemptSeed] = useState(1);
  const [index, setIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState<string>("");
  const [submitted, setSubmitted] = useState(false);
  const [isCorrect, setIsCorrect] = useState(false);
  const [score, setScore] = useState(0);
  const [wrongQs, setWrongQs] = useState<QuizQuestion[]>([]);
  const [finished, setFinished] = useState(false);
  const [starsEarned, setStarsEarned] = useState(0);
  const [startedAt] = useState(() => Date.now());
  const scrollRef = useRef<HTMLDivElement>(null);
  // Server grading (audit A3): the correct answer + explanation for the
  // current question arrive only in the /api/learn/answer response.
  const [gradedCorrect, setGradedCorrect] = useState("");
  const [gradedExplanation, setGradedExplanation] = useState("");
  const [grading, setGrading] = useState(false);
  const answersRef = useRef<Array<{ id: string; answer: string }>>([]);

  // Feedback/explanation appear inside the internal scroll area only:
  // scroll it to the feedback so it never pushes «التالي» off screen
  // (the next bar itself is sticky above the bottom nav in globals.css).
  useEffect(() => {
    if (submitted) {
      scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
    }
  }, [submitted]);

  const distractorPool = useMemo(() => {
    const pool: string[] = [];
    for (const q of questions) {
      if (q.correct_answer) pool.push(q.correct_answer);
      if (Array.isArray(q.options)) {
        for (const o of q.options) {
          if (o) pool.push(o);
        }
      }
    }
    return pool;
  }, [questions]);

  const current = activeQs[index];

  const handlePickOption = async (opt: string) => {
    if (submitted || grading || !current) return;
    setSelectedOption(opt);
    setGrading(true);
    // Server grades the chosen answer; the response reveals the correct
    // answer + explanation. Local grading is only a fallback for legacy
    // full rows (parent preview) when the request itself fails.
    let right: boolean | null = null;
    let revealed = current.correct_answer || "";
    let explanation = current.explanation_ar || "";
    try {
      const res = await fetch("/api/learn/answer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: current.id, answer: opt }),
      });
      if (res.ok) {
        const data = await res.json();
        right = Boolean(data.correct);
        revealed = String(data.correct_answer || revealed);
        explanation = String(data.explanation_ar || explanation);
      }
    } catch {
      right = null;
    }
    if (right === null) {
      right = current.correct_answer
        ? normalizeAnswer(opt) === normalizeAnswer(current.correct_answer)
        : false;
    }
    answersRef.current.push({ id: current.id, answer: opt });
    setGradedCorrect(revealed);
    setGradedExplanation(explanation);
    setIsCorrect(right);
    setSubmitted(true);
    setGrading(false);
    playFeedbackSound(right ? "correct" : "wrong", !soundMuted);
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
          answers: answersRef.current,
          answers_complete: true,
          set_key: activeQs.map((q) => q.id).join(","),
          duration_sec: elapsedSecondsSince(startedAt),
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setStarsEarned(Number(data.stars_earned || 5));
        refreshState();
      }
    } else {
      setSelectedOption("");
      setSubmitted(false);
      setIsCorrect(false);
      setGradedCorrect("");
      setGradedExplanation("");
      setIndex((i) => i + 1);
    }
  };

  const restart = (list: QuizQuestion[]) => {
    setActiveQs(list.filter((q) => !isCorruptChoiceQuestion(q)));
    setAttemptSeed((n) => n + 1);
    setIndex(0);
    setSelectedOption("");
    setSubmitted(false);
    setIsCorrect(false);
    setGradedCorrect("");
    setGradedExplanation("");
    answersRef.current = [];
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

  const choice = ensureChoiceQuestion(
    {
      id: current.id,
      question_type: current.question_type,
      prompt: current.prompt,
      options: current.options,
      correct_answer: current.correct_answer,
    },
    distractorPool,
    `${folderId || "quiz"}:${current.id}:${attemptSeed}`
  );

  // Corrupt questions are filtered out of activeQs; guard anyway so a
  // skipped question never crashes the session.
  if (!choice) return null;

  const mood = !submitted ? "thinking" : isCorrect ? "happy" : "sad";

  const typeLabel = choice.question_type === "true_false" ? "صح أم خطأ" : "اختيار من متعدد";
  const options = choice.options;

  return (
    <div className="rafiq-qfit max-w-2xl mx-auto">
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

      <BattleProvider
        total={activeQs.length}
        setKey={"subject-quiz:" + (folderId || "quiz") + ":" + activeQs.map((q) => q.id).join(",")}
        lastResult={submitted ? { key: current.id + ":" + attemptSeed, correct: isCorrect } : null}
      />

      <div ref={scrollRef} className="rafiq-q-scroll space-y-3">
      {/* Question Prompt */}
      <div className="tactile-card rounded-3xl p-4 sm:p-5 space-y-2">
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F2EADB] text-xs font-bold text-[#5C6370]">
          <HelpCircle className="w-3.5 h-3.5" />
          <span>{typeLabel}</span>
        </span>

        <div className="flex items-start gap-3">
          <RafiqFace mood={mood} className="w-12 shrink-0 sm:w-14" />
          <h2 className="rafiq-question-prompt text-[19px] lg:text-2xl font-extrabold text-[#1F242B] leading-[1.65]">
            {current.prompt}
          </h2>
        </div>
      </div>

      {/* Choice Options */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {options.map((opt, idx) => {
          const picked = selectedOption === opt;
          const right =
            normalizeAnswer(opt) ===
            normalizeAnswer(gradedCorrect || current.correct_answer);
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
              disabled={submitted || grading}
              onClick={() => handlePickOption(opt)}
              className={`rafiq-question-option min-h-[52px] px-4 py-3 rounded-2xl border-2 font-bold text-base sm:text-lg text-right flex items-center justify-between gap-2 transition-all cursor-pointer disabled:cursor-default ${style}`}
            >
              <span>{opt}</span>
              {submitted && right && <CheckCircle2 className="w-5 h-5 text-[#146B5E] shrink-0" />}
              {submitted && picked && !right && <XCircle className="w-5 h-5 text-[#C93B3B] shrink-0" />}
            </button>
          );
        })}
      </div>

      {/* Explanation Feedback */}
      {submitted && (
        <div
          className={`rounded-2xl p-3.5 border-2 space-y-1.5 ${
            isCorrect
              ? "bg-[#146B5E]/10 border-[#146B5E]/40 text-[#146B5E]"
              : "bg-[#C93B3B]/10 border-[#C93B3B]/40 text-[#9B2222]"
          }`}
        >
          <div className="font-extrabold text-base">
            {isCorrect
              ? "أحسنت! إجابة صحيحة"
              : `الإجابة الصحيحة هي: ${gradedCorrect || current.correct_answer}`}
          </div>
          {isCorrect && (gradedExplanation || current.explanation_ar) && (
            <p className="text-sm text-[#1F242B] leading-relaxed">{gradedExplanation || current.explanation_ar}</p>
          )}
        </div>
      )}

      {submitted && !isCorrect && selectedOption && (
        <MistakeExplanation
          key={`${current.id}:${selectedOption}`}
          kind="question"
          id={current.id}
          chosen={selectedOption}
          fallbackCorrect={gradedCorrect || current.correct_answer}
        />
      )}

      </div>
      {submitted && (
        <div className="rafiq-next-bar flex justify-end">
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
