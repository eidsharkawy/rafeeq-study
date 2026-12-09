"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { BookOpenText, CheckCircle2, ChevronLeft } from "lucide-react";
import { useApp } from "./AppProvider";

interface StoryPeek {
  started: boolean;
  available: number;
  summary: { total: number; answered: number; correct: number; done: boolean };
}

/**
 * كارت «قصة الكلمات الصعبة» في «النهارده» — peek بس (مش بيولّد قصة)،
 * بيختفي لو الكلمات الصعبة أقل من 3.
 * نقطة الربط المركزية: <WordStoryCard /> جنب باقي كروت «النهارده».
 */
export function WordStoryCard() {
  const { activeChild } = useApp();
  const [peek, setPeek] = useState<StoryPeek | null>(null);
  useEffect(() => {
    let alive = true;
    fetch("/api/learn/word-stories", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => alive && setPeek(j))
      .catch(() => alive && setPeek(null));
    return () => {
      alive = false;
    };
  }, [activeChild?.id]);

  if (!peek) return null;
  if (!peek.started && peek.available === 0) return null;
  const { summary } = peek;

  return (
    <Link
      href="/word-stories"
      data-testid="home-word-story-card"
      className="tactile-card tactile-card-interactive rounded-3xl p-4 flex items-center gap-3"
    >
      <span className="w-11 h-11 rounded-2xl bg-[#146B5E]/12 text-[#146B5E] flex items-center justify-center shrink-0">
        {summary.done ? <CheckCircle2 className="w-5 h-5" /> : <BookOpenText className="w-5 h-5" />}
      </span>
      <span className="flex-1 min-w-0">
        <span className="block font-extrabold text-[#1F242B] text-sm sm:text-base">
          قصة الكلمات الصعبة 📖
          {summary.done ? ` — خلصتها (${summary.correct}/${summary.total})` : ""}
        </span>
        <span className="block text-xs font-bold text-[#5C6370] mt-0.5">
          {summary.done
            ? "قرأت قصة النهارده وجاوبت أسئلتها"
            : peek.started
              ? "كمّل أسئلة قصة النهارده"
              : `قصة قصيرة بكلماتك الصعبة (${peek.available}) وبعدها أسئلة فهم`}
        </span>
      </span>
      <span className="text-xs font-extrabold text-[#2457A7] shrink-0 inline-flex items-center gap-1">
        {summary.done ? "شوفها" : "اقرأ"} <ChevronLeft className="w-4 h-4" />
      </span>
    </Link>
  );
}
