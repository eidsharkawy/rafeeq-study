"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ClipboardCheck, Clock } from "lucide-react";
import { useApp } from "./AppProvider";

export interface ChildQuizItem {
  assignment_id: string;
  title: string;
  subject_name: string;
  status: string;
  total: number;
  time_limit_sec: number | null;
  due_at: string | null;
  overdue: boolean;
  finished_at: string | null;
  score: number;
  pct: number;
  late: boolean;
  attempts_count?: number;
}
export interface ChildQuizzes {
  pending: ChildQuizItem[];
  done: ChildQuizItem[];
  pendingCount: number;
}

export const quizDue = (iso: string) => new Date(iso).toLocaleDateString("ar-EG", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Riyadh" });

/** The signed-in child's parent quizzes (null while loading / for parents). */
export function useParentQuizzes(): ChildQuizzes | null {
  const { activeChild, studentAuthenticated, authenticated } = useApp();
  const [data, setData] = useState<ChildQuizzes | null>(null);

  useEffect(() => {
    if (!studentAuthenticated || authenticated) return;
    let active = true;
    fetch("/api/quizzes/mine", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => active && setData(j))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [activeChild?.id, studentAuthenticated, authenticated]);
  return data;
}

/** "اختبارات من ولي الأمر" on the child home. Renders nothing when the child has no quizzes. */
export function ParentQuizzesCard() {
  const data = useParentQuizzes();

  if (!data || (data.pending.length === 0 && data.done.length === 0)) return null;
  if (data.pending.length === 0) {
    return (
      <section className="mb-7" data-testid="parent-quizzes-card">
        <Link href="/quizzes" className="tactile-card rounded-3xl p-4 flex items-center justify-between gap-3 border-2 border-[#7A4FB5]/15">
          <span className="flex items-center gap-2 font-extrabold text-[#1F242B]"><ClipboardCheck className="w-5 h-5 text-[#7A4FB5]" /> اختبارات من ولي الأمر</span>
          <span className="text-xs font-bold text-[#146B5E]">خلّصت كل اختباراتك ✓</span>
        </Link>
      </section>
    );
  }
  return (
    <section className="mb-7 space-y-3" data-testid="parent-quizzes-card">
      <div className="tactile-card rounded-3xl p-5 sm:p-6 space-y-4 border-2 border-[#7A4FB5]/25">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="relative w-12 h-12 rounded-2xl bg-[#7A4FB5] text-[#FFFDF9] flex items-center justify-center shrink-0">
              <ClipboardCheck className="w-6 h-6" />
              <span data-testid="quiz-badge" className="absolute -top-1.5 -left-1.5 min-w-[22px] h-[22px] px-1 rounded-full bg-[#C44A20] text-[#FFFDF9] text-xs font-extrabold flex items-center justify-center border-2 border-[#FFFDF9]">
                {data.pendingCount}
              </span>
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-[#1F242B]">اختبارات من ولي الأمر</h2>
              <p className="text-xs sm:text-sm text-[#5C6370]">{data.pendingCount === 1 ? "عندك اختبار مستني" : `عندك ${data.pendingCount} اختبارات مستنياك`}</p>
            </div>
          </div>
          <Link href="/quizzes" className="text-xs font-bold text-[#2457A7] hover:underline inline-flex items-center gap-1 min-h-[36px] shrink-0">كل الاختبارات <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" /></Link>
        </div>
        <div className="space-y-2">
          {data.pending.slice(0, 3).map((q) => (
            <Link key={q.assignment_id} href={`/quizzes/${q.assignment_id}`} className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] hover:border-[#7A4FB5]">
              <div className="min-w-0">
                <div className="font-bold text-[#1F242B] truncate">{q.title}</div>
                <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-[#5C6370]">
                  <span>{q.subject_name}</span>
                  <span>• {q.total} سؤال</span>
                  {q.time_limit_sec ? <span className="inline-flex items-center gap-1"><Clock className="w-3 h-3" />{Math.round(q.time_limit_sec / 60)} دقيقة</span> : null}
                  {q.due_at && <span className={q.overdue ? "text-[#C93B3B]" : ""}>• {q.overdue ? "فات الموعد" : `لحد ${quizDue(q.due_at)}`}</span>}
                </div>
              </div>
              <span className="tactile-btn tactile-btn-primary px-4 py-2 rounded-xl text-sm font-bold inline-flex items-center gap-1 shrink-0">
                {q.status === "started" ? "كمّل" : "ابدأ"} <ChevronLeft className="w-4 h-4" />
              </span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
