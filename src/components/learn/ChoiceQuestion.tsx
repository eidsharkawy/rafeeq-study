"use client";

import React, { useEffect, useRef, useState } from "react";
import { CheckCircle2, HelpCircle, XCircle, Check } from "lucide-react";
import { normalizeAnswer, type PublicQuestion } from "@/lib/learn-shared";
import { RafiqFace } from "./RafiqFace";
import { MistakeExplanation } from "./MistakeExplanation";
import { ReadAloudButton } from "./ReadAloudButton";
import { useBattleReporter } from "./BattleArena";

const TYPE_LABEL: Record<string, string> = {
  true_false: "صح أم خطأ",
  fill_blank: "أكمل الفراغ",
  mcq: "اختيار من متعدد",
};

/**
 * One question (mcq / true-false / fill-in). Without `reveal` it just records the choice (exam, challenge);
 * with `reveal` it colours right/wrong like the lesson quiz.
 */
export function ChoiceQuestion({
  question,
  value,
  onChange,
  reveal,
  disabled = false,
  tag,
  mode = "select",
  explainKind = "question",
  explainDirection,
}: {
  question: PublicQuestion;
  value: string;
  onChange: (v: string) => void;
  reveal?: string;
  disabled?: boolean;
  tag?: React.ReactNode;
  /** "select": answers can change until the whole set is submitted. "instant": first answer counts (daily review). */
  mode?: "select" | "instant";
  /** شرح الغلطة source; "none" disables. Only fires after a revealed wrong answer. */
  explainKind?: "question" | "word" | "times" | "none";
  explainDirection?: "en_to_ar" | "ar_to_en";
}) {
  const [draft, setDraft] = useState(value);
  const options = question.question_type === "true_false" ? ["صح", "خطأ"] : question.options;
  const locked = disabled || reveal !== undefined;
  const isFill = question.question_type === "fill_blank" || options.length === 0;
  const correct =
    reveal !== undefined && normalizeAnswer(value) === normalizeAnswer(reveal);
  const mood = reveal === undefined ? "thinking" : correct ? "happy" : "sad";

  // «مطاردة القط والفأر»: بلّغ الشريط مرة واحدة عند ظهور نتيجة الإجابة.
  const battle = useBattleReporter();
  const reportedRef = useRef(false);
  useEffect(() => {
    if (!battle || reveal === undefined || reportedRef.current || !value.trim()) return;
    reportedRef.current = true;
    battle.reportAnswer(correct, question.id);
  }, [battle, reveal, correct, value, question.id]);

  return (
    <div className="rafiq-q-scroll space-y-2 lg:space-y-3">
      <div className="rafiq-question-card tactile-card rounded-3xl p-4 sm:p-5 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#F2EADB] text-[11px] font-bold text-[#5C6370]">
            <HelpCircle className="w-3.5 h-3.5" />
            <span>{TYPE_LABEL[question.question_type] || "سؤال"}</span>
          </span>
          <ReadAloudButton prompt={question.prompt} options={options} questionType={question.question_type} />
          {tag}
        </div>
        <div className="flex items-start gap-3">
          <RafiqFace mood={mood} className="w-10 shrink-0 lg:w-14" />
          <h2 className="rafiq-question-prompt text-[19px] lg:text-2xl font-extrabold text-[#1F242B] leading-[1.65]">{question.prompt}</h2>
        </div>
      </div>

      {isFill ? (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!locked && draft.trim()) onChange(draft.trim());
          }}
        >
          <input
            type="text"
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              if (mode === "select" && !locked) onChange(e.target.value);
            }}
            disabled={locked}
            placeholder="اكتب إجابتك هنا..."
            className="w-full p-3.5 rounded-2xl bg-[#FFFDF9] border-2 border-[#E4D9C8] focus:border-[#2457A7] outline-none text-lg font-bold text-[#1F242B]"
          />
          {mode === "instant" && !locked && (
            <button
              type="submit"
              disabled={!draft.trim()}
              className="tactile-btn tactile-btn-teal min-h-[44px] px-6 py-3 rounded-2xl font-bold disabled:opacity-45 cursor-pointer inline-flex items-center gap-2"
            >
              <Check className="w-5 h-5" aria-hidden="true" /> تأكيد الإجابة
            </button>
          )}
          {reveal !== undefined && (
            <div className={`text-sm font-bold ${normalizeAnswer(value) === normalizeAnswer(reveal) ? "text-[#146B5E]" : "text-[#C93B3B]"}`}>
              الإجابة الصحيحة: {reveal}
            </div>
          )}
        </form>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 lg:gap-2.5">
          {options.map((opt, idx) => {
            const picked = value === opt;
            const right = reveal !== undefined && normalizeAnswer(opt) === normalizeAnswer(reveal);
            let style = picked
              ? "bg-[#2457A7]/10 border-[#2457A7] text-[#2457A7]"
              : "bg-[#FFFDF9] border-[#E4D9C8] text-[#1F242B] hover:border-[#2457A7]";
            if (reveal !== undefined) {
              if (right) style = "bg-[#146B5E]/15 border-[#146B5E] text-[#146B5E]";
              else if (picked) style = "bg-[#C93B3B]/12 border-[#C93B3B] text-[#C93B3B] animate-shake";
              else style = "bg-[#FFFDF9] border-[#E4D9C8] opacity-55";
            }
            return (
              <button
                key={idx}
                type="button"
                disabled={locked}
                onClick={() => onChange(opt)}
                className={`rafiq-question-option min-h-[52px] px-4 py-3 rounded-2xl border-2 font-bold text-base sm:text-lg text-right flex items-center justify-between gap-2 transition-all cursor-pointer disabled:cursor-default ${style}`}
              >
                <span>{opt}</span>
                {reveal !== undefined && right && <CheckCircle2 className="w-5 h-5 shrink-0" />}
                {reveal !== undefined && picked && !right && <XCircle className="w-5 h-5 shrink-0" />}
              </button>
            );
          })}
        </div>
      )}

      {reveal !== undefined && !correct && value.trim() && explainKind !== "none" && (
        <MistakeExplanation
          key={`${question.id}:${value}`}
          kind={explainKind}
          id={explainKind === "times" ? undefined : question.id}
          chosen={value}
          direction={explainDirection}
          a={explainKind === "times" ? Number(question.id.split("x")[0]) : undefined}
          b={explainKind === "times" ? Number(question.id.split("x")[1]) : undefined}
          fallbackCorrect={reveal}
        />
      )}
    </div>
  );
}
