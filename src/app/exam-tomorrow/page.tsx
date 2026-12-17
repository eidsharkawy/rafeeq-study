"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AlarmClock, BookOpenCheck, ChevronLeft, Coffee, MoonStar, NotebookPen, Sparkles, Timer } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { NewBadge } from "@/components/NewBadge";

interface Step {
  title: string;
  detail: string;
  minutes: number;
  href: string;
  kind: string;
}
interface Payload {
  exam: { subjectName: string; examDate: string; daysLeft: number } | null;
  steps: Step[];
  totalMinutes: number;
}

const KIND_ICONS: Record<string, typeof NotebookPen> = {
  mistake: NotebookPen,
  word: Sparkles,
  unit: BookOpenCheck,
  rest: Coffee,
  mock: Timer,
};

/** وضع امتحان الغد: خطة الليلة المركزة من أضعف النقاط بس. */
export default function ExamTomorrowPage() {
  const [data, setData] = useState<Payload | null>(null);
  const [done, setDone] = useState<Set<number>>(new Set());

  useEffect(() => {
    fetch("/api/learn/exam-tomorrow", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then(setData)
      .catch(() => setData(null));
  }, []);

  return (
    <AppShell>
      <div className="max-w-2xl mx-auto space-y-4 pb-8">
        <h1 className="text-2xl font-extrabold text-[#1F242B] flex items-center gap-2.5">
          <span className="w-11 h-11 rounded-2xl bg-[#7A4FB5]/12 text-[#7A4FB5] flex items-center justify-center shrink-0">
            <MoonStar className="w-6 h-6" aria-hidden="true" />
          </span>
          وضع امتحان الغد
          <NewBadge featureId="exam-tomorrow" />
        </h1>
        <p className="text-sm font-bold text-[#5C6370]">
          {data?.exam
            ? data.exam.daysLeft <= 1
              ? `امتحان ${data.exam.subjectName} ${data.exam.daysLeft === 0 ? "النهارده" : "بكره"} — دي خطة الليلة من أضعف نقاطك بس، من غير زحمة.`
              : `أقرب امتحان: ${data.exam.subjectName} بعد ${data.exam.daysLeft} أيام — دي خطة مركزة من أضعف نقاطك.`
            : "خطة مركزة من أضعف نقاطك بس — أخطاءك وكلماتك الضعيفة وأضعف وحداتك."}
        </p>

        {!data ? (
          <div className="space-y-3">{[1, 2, 3].map((n) => <div key={n} className="h-20 rounded-3xl bg-[#F2EADB]/70 animate-pulse" />)}</div>
        ) : (
          <>
            <div className="tactile-card rounded-3xl p-4 flex items-center gap-3">
              <AlarmClock className="w-6 h-6 text-[#B45F06] shrink-0" aria-hidden="true" />
              <p className="font-extrabold text-[#1F242B] text-sm sm:text-base">
                الخطة كلها {data.totalMinutes} دقيقة — وبعدها نام بدري، النوم جزء من المذاكرة.
              </p>
            </div>
            <ol className="space-y-3">
              {data.steps.map((step, i) => {
                const Icon = KIND_ICONS[step.kind] || BookOpenCheck;
                const isDone = done.has(i);
                return (
                  <li key={i} className={`tactile-card rounded-3xl p-4 flex flex-wrap items-center gap-3 ${isDone ? "opacity-60" : ""}`}>
                    <span className="w-11 h-11 rounded-2xl bg-[#2457A7]/10 text-[#2457A7] flex items-center justify-center shrink-0">
                      <Icon className="w-5 h-5" aria-hidden="true" />
                    </span>
                    <div className="flex-1 min-w-[180px]">
                      <p className={`font-extrabold text-[#1F242B] ${isDone ? "line-through" : ""}`}>{step.title}</p>
                      <p className="text-xs font-bold text-[#5C6370]">{step.detail} · {step.minutes} دقيقة</p>
                    </div>
                    {step.kind !== "rest" && (
                      <Link href={step.href} className="shrink-0 inline-flex items-center gap-1 rounded-2xl bg-[#146B5E] text-[#FFFDF9] px-3 py-2 text-sm font-extrabold min-h-[44px]">
                        ابدأ <ChevronLeft className="w-4 h-4" />
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={() => setDone((prev) => { const next = new Set(prev); if (next.has(i)) next.delete(i); else next.add(i); return next; })}
                      className="shrink-0 rounded-2xl border border-[#E4D9C8] bg-[#FFFDF9] px-3 py-2 text-sm font-extrabold text-[#1F242B] min-h-[44px] cursor-pointer"
                    >
                      {isDone ? "تمام ✓" : "خلصت"}
                    </button>
                  </li>
                );
              })}
            </ol>
            <p className="text-xs font-bold text-[#5C6370]">
              عايز خطة الأيام اللي قبل الامتحان كلها؟ <Link href="/exam-plan" className="text-[#2457A7] underline">خطة المذاكرة الذكية</Link>
            </p>
          </>
        )}
      </div>
    </AppShell>
  );
}
