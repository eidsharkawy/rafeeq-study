"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { CalendarCheck, ChevronLeft, PartyPopper } from "lucide-react";
import { useApp } from "./AppProvider";
import type { VocabWord } from "@/lib/types";
import { CardSkeleton, RetryCard } from "./RetryCard";

interface ReviewPayload {
  due: VocabWord[];
  summary: { dueCount: number; newCount: number; reviewedToday: number };
}

/** "راجع النهارده" card on the child home: today's spaced-repetition list. */
export function ReviewTodayCard() {
  const { activeChild } = useApp();
  const [data, setData] = useState<ReviewPayload | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    fetch("/api/review?limit=20", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("bad status"))))
      .then((json) => {
        if (!active) return;
        setData(json);
        setFailed(false);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [activeChild?.id, attempt]);

  const retry = () => {
    setFailed(false);
    setAttempt((n) => n + 1);
  };

  if (failed) return <RetryCard title="راجع النهارده" onRetry={retry} />;
  if (!data) return <CardSkeleton />;

  const { due, summary } = data;
  if (due.length === 0 && summary.reviewedToday === 0) return null;

  return (
    <section className="mb-7 tactile-card rounded-3xl p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#2457A7] text-[#FFFDF9] flex items-center justify-center shrink-0">
            <CalendarCheck className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-lg sm:text-xl font-extrabold text-[#1F242B]">راجع النهارده</h2>
            <p className="text-xs text-[#5C6370]">
              {due.length > 0
                ? `${due.length} كلمة جاهزة للمراجعة اليوم حتى لا تنساها`
                : "خلصت مراجعة اليوم! 🎉"}
              {summary.reviewedToday > 0 && ` • راجعت ${summary.reviewedToday} كلمة اليوم`}
            </p>
          </div>
        </div>
        {due.length > 0 && (
          <Link
            href="/review"
            className="tactile-btn tactile-btn-primary px-5 py-2.5 rounded-2xl text-sm font-bold inline-flex items-center gap-1.5"
          >
            <span>ابدأ المراجعة</span>
            <ChevronLeft className="w-4 h-4" />
          </Link>
        )}
      </div>

      {due.length > 0 ? (
        <div className="flex flex-wrap gap-2" dir="ltr">
          {due.slice(0, 10).map((w) => (
            <span
              key={w.id}
              className="px-3 py-1.5 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] text-sm font-english font-bold text-[#1F242B]"
            >
              {w.emoji || "📝"} {w.word}
            </span>
          ))}
          {due.length > 10 && (
            <span className="px-3 py-1.5 rounded-xl bg-[#F2EADB] text-xs font-bold text-[#5C6370]">
              +{due.length - 10}
            </span>
          )}
        </div>
      ) : (
        <div className="flex items-center gap-2 text-sm font-bold text-[#146B5E]">
          <PartyPopper className="w-5 h-5" />
          <span>أحسنت! ارجع بكره للمراجعة الجديدة.</span>
        </div>
      )}
    </section>
  );
}
