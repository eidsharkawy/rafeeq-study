"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronLeft, Ear } from "lucide-react";
import { useApp } from "./AppProvider";

/**
 * كارت «الإملاء الصوتي» في «النهارده» — عربي وإنجليزي من كلمات الطفل.
 * نقطة الربط المركزية: <DictationCard /> جنب باقي كروت «النهارده».
 */
export function DictationCard() {
  const { activeChild } = useApp();
  const [counts, setCounts] = useState<{ english: number; arabic: number } | null>(null);
  useEffect(() => {
    let alive = true;
    fetch("/api/learn/dictation?peek=1", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => alive && setCounts(j))
      .catch(() => alive && setCounts(null));
    return () => {
      alive = false;
    };
  }, [activeChild?.id]);

  if (!counts || (counts.english === 0 && counts.arabic === 0)) return null;

  return (
    <Link
      href="/dictation"
      data-testid="home-dictation-card"
      className="tactile-card tactile-card-interactive rounded-3xl p-4 flex items-center gap-3"
    >
      <span className="w-11 h-11 rounded-2xl bg-[#7A5A12]/12 text-[#7A5A12] flex items-center justify-center shrink-0">
        <Ear className="w-5 h-5" />
      </span>
      <span className="flex-1 min-w-0">
        <span className="block font-extrabold text-[#1F242B] text-sm sm:text-base">الإملاء الصوتي ✍️</span>
        <span className="block text-xs font-bold text-[#5C6370] mt-0.5">
          اسمع الكلمة واكتبها — عربي ({counts.arabic}) وإنجليزي ({counts.english}) من كلماتك
        </span>
      </span>
      <span className="text-xs font-extrabold text-[#2457A7] shrink-0 inline-flex items-center gap-1">
        العب <ChevronLeft className="w-4 h-4" />
      </span>
    </Link>
  );
}
