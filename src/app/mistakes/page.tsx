"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import confetti from "canvas-confetti";
import { BookX, CheckCircle2, Home, RotateCcw, BookOpen, ChevronLeft, Layers, Trophy, Star } from "lucide-react";
import { NewBadge } from "@/components/NewBadge";
import { recoveryFeedback } from "@/lib/points-recovery-core";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AppProvider";
import { ChoiceQuestion } from "@/components/learn/ChoiceQuestion";
import { BattleProvider } from "@/components/learn/BattleArena";
import { playFeedbackSound } from "@/lib/tts";

interface MistakeItem {
  question_id: string;
  folder_id: string;
  lesson_name: string;
  subject_id: string;
  subject_name: string;
  status: "open" | "mastered";
  pending_points?: number;
  wrong_count: number;
  correct_streak: number;
  question: { id: string; question_type: string; prompt: string; options: string[] };
  correct_answer: string;
  explanation_ar: string;
}
interface Notebook {
  recovery?: {
    pendingPoints: number;
    pendingQuestions: number;
    pointsPerMistake: number;
    recoveredToday: number;
  };
  openCount: number;
  masteredCount: number;
  subjects: Array<{ subject_id: string; subject_name: string; open: number; mastered: number }>;
  open: MistakeItem[];
  mastered: MistakeItem[];
  recoveryQueue?: MistakeItem[];
}

/**
 * دفتر أخطائي: كل سؤال غلط فيه الطفل متجمع مصنف بالمادة والدرس.
 * المراجعة المركزة: يجاوب الأسئلة المفتوحة، والسؤال اللي يجاوبه صح
 * مرتين ورا بعض يتعلم كمُتقن ويخرج من القائمة المفتوحة.
 */
function MistakesInner() {
  const { activeChild, soundMuted } = useApp();
  const [data, setData] = useState<Notebook | null>(null);
  const [subjectFilter, setSubjectFilter] = useState<string>("");
  const [queue, setQueue] = useState<MistakeItem[] | null>(null);
  const [index, setIndex] = useState(0);
  const [answer, setAnswer] = useState("");
  const [reveal, setReveal] = useState<string | undefined>(undefined);
  const [lastResult, setLastResult] = useState<{ correct: boolean; status: string; recoveredPoints: number; pendingPoints: number } | null>(null);
  const [recoveredTotal, setRecoveredTotal] = useState(0);
  const [doneCount, setDoneCount] = useState(0);

  const fetchNotebook = useCallback(async (): Promise<Notebook> => {
    const res = await fetch("/api/learn/mistakes", { cache: "no-store" }).catch(() => null);
    if (res?.ok) return (await res.json()) as Notebook;
    return { openCount: 0, masteredCount: 0, subjects: [], open: [], mastered: [] };
  }, []);

  const load = useCallback(async () => {
    setData(await fetchNotebook());
  }, [fetchNotebook]);

  const childKey = activeChild?.id ?? "";
  const [prevChildKey, setPrevChildKey] = useState(childKey);
  if (prevChildKey !== childKey) {
    setPrevChildKey(childKey);
    setData(null);
    setQueue(null);
  }

  useEffect(() => {
    let cancelled = false;
    fetchNotebook().then((notebook) => {
      if (!cancelled) setData(notebook);
    });
    return () => {
      cancelled = true;
    };
  }, [activeChild?.id, fetchNotebook]);

  const visibleOpen = useMemo(
    () => (data?.open || []).filter((i) => !subjectFilter || i.subject_id === subjectFilter || i.subject_name === subjectFilter),
    [data, subjectFilter]
  );

  // Recovery test queue: open questions plus any question still
  // carrying pending points (even if already mastered), so promised
  // points are always reachable from the button below.
  const reviewQueue = useMemo(() => {
    const byId = new Map<string, MistakeItem>();
    for (const i of visibleOpen) byId.set(i.question_id, i);
    for (const i of data?.recoveryQueue || []) {
      if (subjectFilter && i.subject_id !== subjectFilter && i.subject_name !== subjectFilter) continue;
      if (!byId.has(i.question_id)) byId.set(i.question_id, i);
    }
    return [...byId.values()];
  }, [data, visibleOpen, subjectFilter]);

  const startReview = () => {
    setQueue(reviewQueue);
    setIndex(0);
    setAnswer("");
    setReveal(undefined);
    setLastResult(null);
    setDoneCount(0);
    setRecoveredTotal(0);
  };

  const current = queue?.[index];

  const submit = async (value: string) => {
    if (!current || reveal !== undefined) return;
    setAnswer(value);
    const res = await fetch("/api/learn/mistakes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ questionId: current.question_id, answer: value }),
    }).catch(() => null);
    const j = res?.ok ? await res.json() : null;
    const correct = j ? Boolean(j.correct) : value === current.correct_answer;
    setReveal(j?.correctAnswer || current.correct_answer);
    const recoveredPoints = Number(j?.recoveredPoints || 0);
    setLastResult({
      correct,
      status: j?.status || "open",
      recoveredPoints,
      pendingPoints: Number(j?.pendingPoints ?? current.pending_points ?? 0),
    });
    if (recoveredPoints > 0) setRecoveredTotal((t) => t + recoveredPoints);
    playFeedbackSound(correct ? "correct" : "wrong", !soundMuted);
    if (j?.status === "mastered" || recoveredPoints > 0)
      confetti({ particleCount: 60, spread: 60, origin: { y: 0.65 } });
  };

  const next = async () => {
    if (!queue) return;
    setDoneCount((c) => c + 1);
    if (index + 1 >= queue.length) {
      setQueue(null);
      await load();
      return;
    }
    setIndex(index + 1);
    setAnswer("");
    setReveal(undefined);
    setLastResult(null);
  };

  if (!data) return <div className="h-64 rounded-3xl bg-[#F2EADB] animate-pulse" />;

  if (queue && current) {
    return (
      <div className="rafiq-qfit max-w-2xl mx-auto" data-testid="mistakes-review">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-base sm:text-lg font-extrabold text-[#1F242B] inline-flex items-center gap-2">
            <BookX className="w-5 h-5 text-[#C93B3B]" /> مراجعة دفتر الأخطاء
          </h1>
          <span className="text-xs font-extrabold text-[#5C6370]">
            {index + 1} / {queue.length} — {current.subject_name} · {current.lesson_name}
          </span>
        </div>
        <BattleProvider
          total={queue.length}
          setKey={"mistakes:" + queue.map((q) => q.question_id).join(",")}
          lastResult={reveal !== undefined && lastResult ? { key: current.question_id, correct: lastResult.correct } : null}
        />
        <ChoiceQuestion
          key={current.question_id}
          question={current.question}
          value={answer}
          onChange={(v) => {
            if (current.question.question_type === "fill_blank" || current.question.options.length === 0) {
              void submit(v);
            } else {
              void submit(v);
            }
          }}
          reveal={reveal}
          mode="instant"
        />
        {reveal !== undefined && lastResult && (
          <div className="rafiq-next-bar tactile-card rounded-3xl p-3.5 space-y-2" role="status">
            <p className={`font-extrabold ${lastResult.correct ? "text-[#146B5E]" : "text-[#C93B3B]"}`}>
              {lastResult.correct && lastResult.status === "mastered"
                ? `🎉 برافو! جاوبته صح مرتين ورا بعض — خرج من دفتر الأخطاء وبقى مُتقن${lastResult.recoveredPoints > 0 ? ` ورجعتلك ${lastResult.recoveredPoints} نقط ⭐` : ""}`
                : recoveryFeedback(lastResult.correct, lastResult.recoveredPoints, lastResult.pendingPoints)}
            </p>
            {current.explanation_ar && <p className="text-sm font-bold text-[#5C6370]">{current.explanation_ar}</p>}
            <button
              type="button"
              onClick={next}
              className="tactile-btn tactile-btn-primary min-h-[48px] px-6 rounded-2xl font-extrabold cursor-pointer"
            >
              <span className="inline-flex items-center gap-2">
                {index + 1 >= queue.length ? <><CheckCircle2 className="w-5 h-5" aria-hidden="true" /> خلصت المراجعة</> : <>السؤال اللي بعده <ChevronLeft className="w-5 h-5" aria-hidden="true" /></>}
              </span>
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto space-y-5" data-testid="mistakes-page">
      <div>
        <h1 className="text-2xl font-extrabold text-[#1F242B] inline-flex items-center gap-2">
          <BookX className="w-6 h-6 text-[#C93B3B]" /> دفتر أخطائي <NewBadge featureId="points-recovery" />
        </h1>
        <p className="text-sm font-bold text-[#5C6370] mt-1">
          كل سؤال غلطت فيه بيتجمع هنا، وكل غلطة عليها نقط مستنياك ترجعها. صلّح السؤال وارجع نقطك، والسؤال اللي تجاوبه صح مرتين ورا بعض يخرج من الدفتر كمُتقن.
        </p>
      </div>

      {(data.recovery?.pendingPoints || 0) > 0 && (
        <div
          className="rounded-3xl bg-[#E6A817]/15 border border-[#E6A817]/40 p-4 flex items-center gap-3"
          role="status"
          data-testid="recovery-banner"
        >
          <Star className="w-8 h-8 text-[#9A6B16] shrink-0" aria-hidden="true" />
          <div className="font-extrabold text-[#1F242B] leading-relaxed">
            عندك {data.recovery!.pendingPoints} نقطة تقدر ترجعها ⭐
            <span className="block text-sm font-bold text-[#5C6370]">
              دوس «ابدأ اختبار الاسترجاع» وصلّح كل سؤال يرجعلك {data.recovery!.pointsPerMistake} نقط، ولو غلطت ما بتخسرش حاجة زيادة.
            </span>
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <div className="tactile-card rounded-3xl p-4 text-center">
          <BookX className="w-6 h-6 mx-auto text-[#C93B3B]" aria-hidden="true" />
          <div className="text-3xl font-extrabold text-[#C93B3B] mt-1">{data.openCount}</div>
          <div className="text-xs font-extrabold text-[#5C6370] mt-1">لسه محتاجة مراجعة</div>
        </div>
        <div className="tactile-card rounded-3xl p-4 text-center">
          <Trophy className="w-6 h-6 mx-auto text-[#146B5E]" aria-hidden="true" />
          <div className="text-3xl font-extrabold text-[#146B5E] mt-1">{data.masteredCount}</div>
          <div className="text-xs font-extrabold text-[#5C6370] mt-1">أتقنتها وخرجت من الدفتر</div>
        </div>
      </div>

      {doneCount > 0 && (
        <div className="rounded-3xl bg-[#146B5E]/10 border border-[#146B5E]/30 p-4 font-extrabold text-[#146B5E]" role="status">
          خلصت مراجعة {doneCount} سؤال — برافو عليك 💪
          {recoveredTotal > 0 && <> ورجعت {recoveredTotal} نقطة ⭐</>}
        </div>
      )}

      {data.openCount === 0 && reviewQueue.length === 0 ? (
        <div className="tactile-card rounded-3xl p-8 text-center space-y-3">
          <CheckCircle2 className="w-12 h-12 text-[#146B5E] mx-auto" />
          <div className="font-extrabold text-xl text-[#1F242B]">الدفتر فاضي 🎉</div>
          <p className="text-sm font-bold text-[#5C6370]">مفيش أخطاء مستنية مراجعة. كمّل حل أسئلة في دروسك.</p>
          <Link href="/" className="tactile-btn tactile-btn-primary inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold">
            <Home className="w-4 h-4" /> مذاكرتي
          </Link>
        </div>
      ) : (
        <>
          {data.openCount > 0 && data.subjects.length > 1 && (
            <div className="flex flex-wrap gap-2" role="group" aria-label="تصفية بالمادة">
              <button
                type="button"
                onClick={() => setSubjectFilter("")}
                aria-pressed={!subjectFilter}
                className={`px-3.5 py-2 rounded-full text-xs sm:text-sm font-extrabold min-h-[40px] cursor-pointer inline-flex items-center gap-1.5 ${
                  !subjectFilter ? "bg-[#1F242B] text-[#FFFDF9]" : "bg-[#FAF6EE] border border-[#E4D9C8] text-[#1F242B]"
                }`}
              >
                <Layers className="w-4 h-4 shrink-0" aria-hidden="true" /> كل المواد ({data.openCount})
              </button>
              {data.subjects
                .filter((s) => s.open > 0)
                .map((s) => {
                  const key = s.subject_id || s.subject_name;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setSubjectFilter(key)}
                      aria-pressed={subjectFilter === key}
                      className={`px-3.5 py-2 rounded-full text-xs sm:text-sm font-extrabold min-h-[40px] cursor-pointer inline-flex items-center gap-1.5 ${
                        subjectFilter === key ? "bg-[#1F242B] text-[#FFFDF9]" : "bg-[#FAF6EE] border border-[#E4D9C8] text-[#1F242B]"
                      }`}
                    >
                      <BookOpen className="w-4 h-4 shrink-0" aria-hidden="true" /> {s.subject_name} ({s.open})
                    </button>
                  );
                })}
            </div>
          )}

          <button
            type="button"
            onClick={startReview}
            data-testid="mistakes-start"
            className="tactile-btn tactile-btn-primary w-full rounded-3xl py-4 px-6 text-lg font-extrabold inline-flex items-center justify-center gap-2.5 cursor-pointer"
          >
            <RotateCcw className="w-6 h-6" />
            ابدأ اختبار الاسترجاع ({reviewQueue.length} سؤال)
          </button>

          <div className="space-y-3">
            {reviewQueue.map((i) => (
              <div key={i.question_id} className="tactile-card rounded-3xl p-4 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-extrabold">
                  <span className="px-2 py-0.5 rounded-full bg-[#C93B3B]/10 text-[#C93B3B]">{i.subject_name}</span>
                  <span className="px-2 py-0.5 rounded-full bg-[#F2EADB] text-[#5C6370]">{i.lesson_name}</span>
                  <span className="text-[#5C6370]">غلطت فيه {i.wrong_count} مرة</span>
                  {(i.pending_points || 0) > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-[#E6A817]/20 text-[#9A6B16]">
                      ⭐ {i.pending_points} نقط لو صلحته
                    </span>
                  )}
                  {i.correct_streak === 1 && <span className="text-[#146B5E]">صح مرة — فاضل مرة ويخرج</span>}
                </div>
                <p className="font-extrabold text-[#1F242B] leading-relaxed">{i.question.prompt}</p>
                <Link href={`/folder/${i.folder_id}`} className="text-xs font-extrabold text-[#2457A7] hover:underline inline-flex items-center gap-1 min-h-[36px]">
                  <BookOpen className="w-3.5 h-3.5" aria-hidden="true" /> افتح الدرس وذاكره <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                </Link>
              </div>
            ))}
          </div>
        </>
      )}

      {data.mastered.length > 0 && (
        <details className="group">
          <summary className="tactile-card rounded-3xl p-4 cursor-pointer list-none font-extrabold text-[#146B5E] min-h-[56px] flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5" /> أسئلة أتقنتها ({data.masteredCount})
          </summary>
          <div className="space-y-2 mt-3">
            {data.mastered.map((i) => (
              <div key={i.question_id} className="rounded-2xl bg-[#146B5E]/8 border border-[#146B5E]/20 p-3 text-sm font-bold text-[#1F242B]">
                <span className="text-[#146B5E] font-extrabold">{i.subject_name} · </span>
                {i.question.prompt}
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}

export default function MistakesPage() {
  return (
    <AppShell>
      <MistakesInner />
    </AppShell>
  );
}
