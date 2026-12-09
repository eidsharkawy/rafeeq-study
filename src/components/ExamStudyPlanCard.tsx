"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { CalendarCheck, CheckCircle2, ClipboardList } from "lucide-react";
import type { TodayExamStudyPlan } from "@/lib/exam-study-plan";
import { useApp } from "./AppProvider";

/**
 * خطة النهارده من خطط الامتحانات — جاهزة للتكامل في «النهارده»:
 * حط <ExamStudyPlanCard /> في MyStudyHome (أو استخدم useTodayExamStudyPlan
 * وحطها في قائمة مهام اليوم). بترجع null الجمعة / مفيش خطة / النهارده
 * مش يوم مراجعة، فمش هتزحم الصفحة على الفاضي.
 */
export function useTodayExamStudyPlan(): TodayExamStudyPlan | null {
  const { studentAuthenticated, authenticated, activeChild } = useApp();
  const [today, setToday] = useState<TodayExamStudyPlan | null>(null);

  useEffect(() => {
    if (!studentAuthenticated || authenticated) return;
    let active = true;
    fetch("/api/exam-study-plan?today=1", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => active && setToday((j?.today as TodayExamStudyPlan | null) ?? null))
      .catch(() => active && setToday(null));
    return () => {
      active = false;
    };
  }, [studentAuthenticated, authenticated, activeChild?.id]);
  return studentAuthenticated && !authenticated ? today : null;
}

export function ExamStudyPlanCard() {
  const today = useTodayExamStudyPlan();
  if (!today || today.items.length === 0) return null;
  return (
    <section className="mb-6 space-y-3" data-testid="exam-study-plan-card">
      {today.items.map((item) => {
        const done = item.status === "done";
        return (
          <div
            key={item.planId}
            className="tactile-card rounded-3xl p-4 flex items-center justify-between gap-3 border-2 border-[#7A4FB5]/20"
          >
            <span className="flex items-center gap-2 font-extrabold text-[#1F242B] min-w-0">
              <ClipboardList className="w-5 h-5 text-[#7A4FB5] shrink-0" />
              <span className="truncate">
                خطة الامتحان — {item.subjectName}: {item.focusLabel}
                <span className="block text-xs font-bold text-[#5C6370]">
                  {item.countdownLabel} • {item.setSize} أسئلة قصيرة
                  {item.studyDaysLeft > 0 ? ` • فاضل ${item.studyDaysLeft} أيام مراجعة` : ""}
                </span>
              </span>
            </span>
            {done ? (
              <span className="inline-flex items-center gap-1 text-sm font-bold text-[#146B5E] shrink-0">
                <CheckCircle2 className="w-4 h-4" /> خلصت النهارده
              </span>
            ) : (
              <Link
                href={item.href}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#7A4FB5] text-white text-sm font-bold px-4 py-2 shrink-0"
              >
                <CalendarCheck className="w-4 h-4" /> ابدأ
              </Link>
            )}
          </div>
        );
      })}
    </section>
  );
}
