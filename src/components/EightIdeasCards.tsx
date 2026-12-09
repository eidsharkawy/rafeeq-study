"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { BookX, ChevronLeft, Gift, Star, Timer } from "lucide-react";
import { useApp } from "./AppProvider";

interface RewardView {
  id: string;
  title: string;
  kind: "stars" | "study_days";
  target: number;
  done: number;
  pct: number;
  achieved: boolean;
  status: string;
}

/** كارت دفتر الأخطاء في «النهارده» — يظهر بس لو فيه أخطاء مفتوحة. */
export function MistakesCard() {
  const { activeChild } = useApp();
  const [open, setOpen] = useState<number | null>(null);
  useEffect(() => {
    let alive = true;
    fetch("/api/learn/mistakes", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => alive && setOpen(j ? Number(j.openCount || 0) : 0))
      .catch(() => alive && setOpen(0));
    return () => {
      alive = false;
    };
  }, [activeChild?.id]);
  if (!open) return null;
  return (
    <Link
      href="/mistakes"
      data-testid="home-mistakes-card"
      className="tactile-card tactile-card-interactive rounded-3xl p-4 flex items-center gap-3"
    >
      <span className="w-11 h-11 rounded-2xl bg-[#C93B3B]/10 text-[#C93B3B] flex items-center justify-center shrink-0">
        <BookX className="w-5 h-5" />
      </span>
      <span className="flex-1 min-w-0">
        <span className="block font-extrabold text-[#1F242B] text-sm sm:text-base">دفتر أخطائي ({open})</span>
        <span className="block text-xs font-bold text-[#5C6370] mt-0.5">
          الأسئلة اللي غلطت فيها متجمعة هنا — جاوب السؤال صح مرتين ورا بعض ويخرج من الدفتر
        </span>
      </span>
      <span className="text-xs font-extrabold text-[#2457A7] shrink-0 inline-flex items-center gap-1">
        راجعها <ChevronLeft className="w-4 h-4" />
      </span>
    </Link>
  );
}

/** كارت مؤقت التركيز. */
export function FocusTimerCard() {
  const { activeChild } = useApp();
  const [stats, setStats] = useState<{ todayCount: number; todayMinutes: number } | null>(null);
  useEffect(() => {
    let alive = true;
    fetch("/api/learn/focus-timer", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => alive && setStats(j))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [activeChild?.id]);
  return (
    <Link
      href="/focus-timer"
      data-testid="home-focus-card"
      className="tactile-card tactile-card-interactive rounded-3xl p-4 flex items-center gap-3"
    >
      <span className="w-11 h-11 rounded-2xl bg-[#146B5E]/12 text-[#146B5E] flex items-center justify-center shrink-0">
        <Timer className="w-5 h-5" />
      </span>
      <span className="flex-1 min-w-0">
        <span className="block font-extrabold text-[#1F242B] text-sm sm:text-base">مؤقت التركيز</span>
        <span className="block text-xs font-bold text-[#5C6370] mt-0.5">
          {stats && stats.todayCount > 0
            ? `النهارده عملت ${stats.todayCount} جلسة تركيز (${stats.todayMinutes} دقيقة) 💪`
            : "ذاكر 15 أو 25 دقيقة مع رفيق وبعدها استراحة قصيرة"}
        </span>
      </span>
      <span className="text-xs font-extrabold text-[#2457A7] shrink-0 inline-flex items-center gap-1">
        ابدأ <ChevronLeft className="w-4 h-4" />
      </span>
    </Link>
  );
}

/** هدية ولي الأمر كما يراها الطفل مع تقدمه نحوها. */
export function ParentRewardCard() {
  const { activeChild } = useApp();
  const [rewards, setRewards] = useState<RewardView[]>([]);
  useEffect(() => {
    let alive = true;
    fetch("/api/learn/parent-rewards", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => alive && setRewards(j?.rewards || []))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [activeChild?.id]);
  const visible = rewards.filter((r) => r.status !== "delivered");
  if (visible.length === 0) return null;
  return (
    <section className="space-y-3" data-testid="home-parent-reward">
      {visible.map((r) => (
        <div key={r.id} className="tactile-card rounded-3xl p-4 space-y-2.5">
          <div className="flex items-center gap-3">
            <span className="w-11 h-11 rounded-2xl bg-[#E6A817]/15 text-[#9A6B16] flex items-center justify-center shrink-0">
              <Gift className="w-5 h-5" />
            </span>
            <div className="flex-1 min-w-0">
              <div className="font-extrabold text-[#1F242B] text-sm sm:text-base truncate">
                {r.achieved ? `🎉 كسبت الهدية: ${r.title}` : `هديتك الجاية: ${r.title}`}
              </div>
              <div className="text-xs font-bold text-[#5C6370] mt-0.5 inline-flex items-center gap-1">
                {r.kind === "stars" ? (
                  <>
                    <Star className="w-3.5 h-3.5 fill-[#E6A817] text-[#E6A817]" />
                    جمعت {r.done} من {r.target} نجمة
                  </>
                ) : (
                  <>التزمت {r.done} من {r.target} يوم مذاكرة</>
                )}
                {r.achieved ? " — اطلبها من بابا/ماما" : ` — فاضل ${r.target - r.done}`}
              </div>
            </div>
            <span className="text-sm font-extrabold text-[#9A6B16] shrink-0">{r.pct}%</span>
          </div>
          <div
            className="h-2.5 rounded-full bg-[#F2EADB] overflow-hidden border border-[#E4D9C8]"
            role="progressbar"
            aria-valuenow={r.pct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`تقدمك نحو ${r.title}`}
          >
            <div className="h-full rounded-full bg-[#E6A817] transition-all" style={{ width: `${r.pct}%` }} />
          </div>
        </div>
      ))}
    </section>
  );
}
