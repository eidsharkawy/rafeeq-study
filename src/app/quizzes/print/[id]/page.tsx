"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowRight, Printer } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AppProvider";

interface PrintQuestion {
  id: string;
  question_type: string;
  prompt: string;
  options: string[];
  correct_answer: string;
  explanation_ar: string;
  unit_name: string;
}
interface PrintQuiz {
  id: string;
  title: string;
  subject_name: string;
  time_limit_sec: number | null;
  children: string[];
  questions: PrintQuestion[];
}

const LETTERS = ["أ", "ب", "ج", "د", "هـ", "و"];

/**
 * Paper version of a parent quiz (phase 5): clean print layout, browser
 * print / save-as-PDF, and the answer key on its own page for the parent.
 * Same shown questions as the on-screen quiz (corrupt ones excluded).
 */
export default function QuizPrintPage() {
  const { id } = useParams<{ id: string }>();
  const { authenticated } = useApp();
  const [quiz, setQuiz] = useState<PrintQuiz | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [answerKey, setAnswerKey] = useState(true);

  const loadKey = `${id}|${authenticated}`;
  const [prevLoadKey, setPrevLoadKey] = useState(loadKey);
  if (prevLoadKey !== loadKey) {
    setPrevLoadKey(loadKey);
    setLoading(true);
  }

  useEffect(() => {
    if (!authenticated) return;
    fetch(`/api/parent-quizzes/${encodeURIComponent(id)}/print`, { cache: "no-store" })
      .then(async (r) => {
        const json = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(json.error || "تعذر تحميل الاختبار");
        return json;
      })
      .then((json) => setQuiz(json.quiz))
      .catch((err) => setError(err instanceof Error ? err.message : "تعذر التحميل"))
      .finally(() => setLoading(false));
  }, [id, authenticated]);

  return (
    <AppShell>
      {!authenticated ? (
        <div className="max-w-xl mx-auto tactile-card rounded-3xl p-8 text-center space-y-4">
          <div className="font-bold text-lg text-[#1F242B]">طباعة الاختبار لولي الأمر فقط</div>
          <Link href="/parent" className="tactile-btn tactile-btn-primary px-5 py-2.5 rounded-xl text-sm font-bold inline-block">
            دخول ولي الأمر
          </Link>
        </div>
      ) : loading ? (
        <div className="h-64 rounded-3xl bg-[#F2EADB] animate-pulse" />
      ) : error || !quiz ? (
        <div className="tactile-card rounded-3xl p-8 text-center font-bold text-[#C93B3B]">{error || "الاختبار غير موجود"}</div>
      ) : (
        <div className="space-y-5">
          <div className="no-print tactile-card rounded-3xl p-5 flex flex-wrap items-center justify-between gap-3">
            <Link href="/parent?tab=quizzes" className="tactile-btn tactile-btn-soft px-3.5 py-2 rounded-xl text-sm font-bold inline-flex items-center gap-1.5">
              <ArrowRight className="w-4 h-4" />
              <span>رجوع لاختبارات الأولاد</span>
            </Link>
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-sm font-bold text-[#1F242B]">
                <input type="checkbox" checked={answerKey} onChange={(e) => setAnswerKey(e.target.checked)} />
                صفحة الإجابات (لولي الأمر)
              </label>
              <button
                type="button"
                onClick={() => window.print()}
                disabled={quiz.questions.length === 0}
                className="tactile-btn tactile-btn-primary min-h-[48px] px-5 rounded-2xl text-sm font-extrabold inline-flex items-center gap-2 disabled:opacity-45 cursor-pointer"
                data-testid="quiz-print-button"
              >
                <Printer className="w-4 h-4" />
                <span>اطبع / احفظ PDF</span>
              </button>
            </div>
            <p className="w-full text-xs font-bold text-[#5C6370]">
              من نافذة الطباعة اختار الطابعة أو «حفظ بتنسيق PDF». صفحة الإجابات بتتطبع في صفحة لوحدها في الآخر — شيل العلامة لو مش عايزها.
            </p>
          </div>

          <div className="worksheet bg-[#FFFDF9] rounded-3xl border border-[#E4D9C8] p-6 sm:p-8 space-y-6" data-testid="quiz-print-sheet">
            <div className="flex justify-between items-end gap-4 border-b-2 border-[#1F242B] pb-3">
              <div>
                <div className="text-xl font-extrabold text-[#1F242B]">{quiz.title}</div>
                <div className="text-sm text-[#5C6370]">
                  {quiz.subject_name} • {quiz.questions.length} سؤال
                  {quiz.time_limit_sec ? ` • الوقت: ${Math.round(quiz.time_limit_sec / 60)} دقيقة` : ""}
                </div>
              </div>
              <div className="text-sm font-bold text-[#1F242B] space-y-1 text-left">
                <div>الاسم: {quiz.children.length === 1 ? quiz.children[0] : "................"}</div>
                <div>التاريخ: ................</div>
                <div>الدرجة: ...... / {quiz.questions.length}</div>
              </div>
            </div>

            {quiz.questions.length === 0 ? (
              <div className="text-center font-bold text-[#5C6370]">لا توجد أسئلة صالحة للطباعة في هذا الاختبار</div>
            ) : (
              <ol className="space-y-5 list-none">
                {quiz.questions.map((q, i) => (
                  <li key={q.id} className="break-inside-avoid space-y-2">
                    <div className="flex items-start gap-2">
                      <span className="font-extrabold text-[#5C6370] w-7 shrink-0">{i + 1}.</span>
                      <div className="flex-1">
                        {q.unit_name && <div className="text-[11px] font-bold text-[#8B8172]">{q.unit_name}</div>}
                        <div className="font-bold text-[#1F242B] leading-relaxed whitespace-pre-wrap">{q.prompt}</div>
                      </div>
                    </div>
                    {q.options.length > 0 ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-1.5 pr-9">
                        {q.options.map((opt, oi) => (
                          <div key={oi} className="flex items-center gap-2 text-[#1F242B]">
                            <span className="w-5 h-5 rounded-full border-2 border-[#8B8172] inline-flex items-center justify-center text-[11px] font-extrabold text-[#5C6370] shrink-0">
                              {LETTERS[oi] || oi + 1}
                            </span>
                            <span className="font-bold">{opt}</span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="pr-9 space-y-4 pt-2">
                        <div className="border-b-2 border-dotted border-[#8B8172] h-6" />
                        <div className="border-b-2 border-dotted border-[#8B8172] h-6" />
                      </div>
                    )}
                  </li>
                ))}
              </ol>
            )}

            {answerKey && quiz.questions.length > 0 && (
              <div className="answer-key pt-5 border-t-2 border-dashed border-[#D1C3AE] space-y-3">
                <div className="font-extrabold text-lg text-[#1F242B]">الإجابات — لولي الأمر فقط 🔑</div>
                <div className="text-sm text-[#5C6370] font-bold">{quiz.title} • {quiz.subject_name}</div>
                <ol className="space-y-2 list-none">
                  {quiz.questions.map((q, i) => {
                    const optIndex = q.options.findIndex((o) => o.trim() === q.correct_answer.trim());
                    return (
                      <li key={q.id} className="break-inside-avoid text-sm">
                        <span className="font-extrabold text-[#5C6370]">{i + 1}. </span>
                        <span className="font-bold text-[#146B5E]">
                          {optIndex >= 0 ? `${LETTERS[optIndex] || optIndex + 1}) ` : ""}
                          {q.correct_answer}
                        </span>
                        {q.explanation_ar && <span className="text-[#5C6370] font-bold"> — {q.explanation_ar}</span>}
                      </li>
                    );
                  })}
                </ol>
              </div>
            )}
          </div>
        </div>
      )}
    </AppShell>
  );
}
