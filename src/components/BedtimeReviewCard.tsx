"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, ChevronLeft, MoonStar } from "lucide-react";
import { useApp } from "./AppProvider";

interface BedtimePeek {
  started: boolean;
  available: number;
  summary: { total: number; answered: number; correct: number; done: boolean; message: string };
}

/**
 * كارت «راجع قبل ما تنام» في «النهارده» — peek بس (مش بيبني المجموعة)،
 * بيختفي لو مفيش حاجة تتراجع، وبيبان كـ«خلصت» بعد الإكمال.
 * نقطة الربط المركزية: <BedtimeReviewCard /> جنب MistakesCard/FocusTimerCard.
 */
export function BedtimeReviewCard() {
  const { activeChild } = useApp();
  const [peek, setPeek] = useState<BedtimePeek | null>(null);
  useEffect(() => {
    let alive = true;
    fetch("/api/learn/bedtime-review", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => alive && setPeek(j))
      .catch(() => alive && setPeek(null));
    return () => {
      alive = false;
    };
  }, [activeChild?.id]);

  if (!peek) return null;
  const { summary } = peek;
  if (!peek.started && peek.available === 0) return null;

  return (
    <Link
      href="/bedtime-review"
      data-testid="home-bedtime-card"
      className="tactile-card tactile-card-interactive rounded-3xl p-4 flex items-center gap-3"
    >
      <span className="w-11 h-11 rounded-2xl bg-[#3B3F8F]/12 text-[#3B3F8F] flex items-center justify-center shrink-0">
        {summary.done ? <CheckCircle2 className="w-5 h-5" /> : <MoonStar className="w-5 h-5" />}
      </span>
      <span className="flex-1 min-w-0">
        <span className="block font-extrabold text-[#1F242B] text-sm sm:text-base">
          راجع قبل ما تنام 🌙
          {summary.done
            ? ` — خلصتها (${summary.correct}/${summary.total})`
            : peek.started
              ? ` — فاضل ${summary.total - summary.answered}`
              : ` — ${peek.available} أسئلة خفيفة`}
        </span>
        <span className="block text-xs font-bold text-[#5C6370] mt-0.5">
          {summary.done
            ? "برافو، تصبح على خير"
            : "من أخطاء النهارده وكلماته، خمس دقايق وتخلص"}
        </span>
      </span>
      <span className="text-xs font-extrabold text-[#2457A7] shrink-0 inline-flex items-center gap-1">
        {summary.done ? "شوفها" : "ابدأ"} <ChevronLeft className="w-4 h-4" />
      </span>
    </Link>
  );
}
