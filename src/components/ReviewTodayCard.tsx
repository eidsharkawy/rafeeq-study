"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { CalendarCheck, ChevronLeft, ClipboardList, PartyPopper, Swords } from "lucide-react";
import { useApp } from "./AppProvider";
import { CardSkeleton, RetryCard } from "./RetryCard";

export interface DailySummary {
  count: number;
  words: number;
  cards: number;
  questions: number;
  times?: number;
  wrong: number;
  dueToday?: number;
  dueTomorrow?: number;
  dueThisWeek?: number;
  reviewedToday: number;
  correctToday: number;
  finishedToday: boolean;
  minutes: number;
}

/** Today's spaced-repetition summary for the active child. */
export function useDailySummary(): { data: DailySummary | null; failed: boolean; retry: () => void } {
  const { activeChild } = useApp();
  const [data, setData] = useState<DailySummary | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    fetch("/api/learn/daily?summary=1", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("bad status"))))
      .then((json) => {
        if (!active) return;
        setData(json.summary);
        setFailed(false);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [activeChild?.id, attempt]);

  return { data, failed, retry: () => { setFailed(false); setAttempt((n) => n + 1); } };
}

/** "مراجعة اليوم" on the child home (spaced repetition over words, cards and questions) + exam / challenge shortcuts. */
export function ReviewTodayCard() {
  const { data, failed, retry } = useDailySummary();

  if (failed) return <RetryCard title="مراجعة اليوم" onRetry={retry} />;
  if (!data) return <CardSkeleton />;

  const chips = [
    data.questions > 0 && { label: `${data.questions} سؤال`, cls: "bg-[#C44A20]/10 text-[#C44A20] border-[#C44A20]/25" },
    data.words > 0 && { label: `${data.words} كلمة`, cls: "bg-[#2457A7]/10 text-[#2457A7] border-[#2457A7]/25" },
    data.cards > 0 && { label: `${data.cards} بطاقة`, cls: "bg-[#146B5E]/10 text-[#146B5E] border-[#146B5E]/25" },
    (data.times || 0) > 0 && { label: `${data.times} عملية ضرب`, cls: "bg-[#7A4FB5]/10 text-[#7A4FB5] border-[#7A4FB5]/25" },
    typeof data.dueToday === "number" && { label: `مستحق النهاردة: ${data.dueToday}`, cls: "bg-[#2457A7]/10 text-[#2457A7] border-[#2457A7]/25" },
    data.wrong > 0 && { label: `${data.wrong} غلطت فيهم قبل كده`, cls: "bg-[#C93B3B]/8 text-[#C93B3B] border-[#C93B3B]/25" },
  ].filter(Boolean) as Array<{ label: string; cls: string }>;

  return (
    <section className="mb-7 space-y-3" data-testid="daily-review-card">
      <div className="tactile-card rounded-3xl p-5 sm:p-6 space-y-4 border-2 border-[#2457A7]/20">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="relative w-12 h-12 rounded-2xl bg-[#2457A7] text-[#FFFDF9] flex items-center justify-center shrink-0">
              <CalendarCheck className="w-6 h-6" />
              {data.count > 0 && (
                <span className="absolute -top-2 -left-2 min-w-[24px] h-6 px-1.5 rounded-full bg-[#C44A20] text-[#FFFDF9] text-xs font-extrabold flex items-center justify-center border-2 border-[#FFFDF9]">
                  {data.count}
                </span>
              )}
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-extrabold text-[#1F242B]">مراجعة اليوم</h2>
              <p className="text-xs sm:text-sm text-[#5C6370]">
                {data.count > 0
                  ? `${data.count} حاجة محتاجة مراجعة النهارده، حوالي ${data.minutes} دقايق`
                  : data.finishedToday
                    ? "خلصت مراجعة النهارده 🎉"
                    : "مفيش حاجة مستنية مراجعة دلوقتي"}
                {data.reviewedToday > 0 && ` • راجعت ${data.reviewedToday} النهارده`}
              </p>
            </div>
          </div>
          {data.count > 0 && (
            <Link
              href="/daily-review"
              className="tactile-btn tactile-btn-primary min-h-[44px] px-5 py-2.5 rounded-2xl text-sm font-bold inline-flex items-center gap-1.5"
            >
              <span>{data.finishedToday ? "راجع تاني" : "ابدأ المراجعة"}</span>
              <ChevronLeft className="w-4 h-4" />
            </Link>
          )}
        </div>
        {data.count > 0 ? (
          <div className="flex flex-wrap gap-2">
            {chips.map((c) => (
              <span key={c.label} className={`px-3 py-1.5 rounded-xl border text-xs font-bold ${c.cls}`}>
                {c.label}
              </span>
            ))}
          </div>
        ) : (
          <div className="flex items-center gap-2 text-sm font-bold text-[#146B5E]">
            <PartyPopper className="w-5 h-5" />
            <span>كل ما تحل أسئلة وتغلط في حاجة، هترجعلك هنا في الوقت المناسب.</span>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Link href="/exam" className="tactile-card tactile-card-interactive rounded-2xl p-4 flex items-center gap-3" data-testid="exam-tile">
          <div className="w-11 h-11 rounded-xl bg-[#7A4FB5] text-[#FFFDF9] flex items-center justify-center shrink-0">
            <ClipboardList className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="font-extrabold text-[#1F242B]">امتحان تجريبي</div>
            <div className="text-xs text-[#5C6370]">اختار المادة والوحدات وامتحن نفسك بالوقت</div>
          </div>
          <ChevronLeft className="w-4 h-4 text-[#5C6370]" />
        </Link>
        <Link href="/challenges" className="tactile-card tactile-card-interactive rounded-2xl p-4 flex items-center gap-3" data-testid="challenge-tile">
          <div className="w-11 h-11 rounded-xl bg-[#9A6B16] text-[#FFFDF9] flex items-center justify-center shrink-0">
            <Swords className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="font-extrabold text-[#1F242B]">تحدي اليوم</div>
            <div className="text-xs text-[#5C6370]">تحدي جديد كل يوم من السبت للخميس، نافس إخواتك واكسب أوسمة</div>
          </div>
          <ChevronLeft className="w-4 h-4 text-[#5C6370]" />
        </Link>
      </div>
    </section>
  );
}
