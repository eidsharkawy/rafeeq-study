"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Flame, Target, Zap, Medal } from "lucide-react";
import { useApp } from "./AppProvider";
import { RewardsCelebration } from "./RewardsCelebration";
import type { GamificationSummary } from "@/lib/gamification";
import { CardSkeleton, RetryCard } from "./RetryCard";

/** XP / daily-goal / streak / badges summary for the active (or given) child. */
export function useGamificationSummary(childId?: string): {
  summary: GamificationSummary | null;
  failed: boolean;
  reload: () => void;
} {
  const { activeChild } = useApp();
  const [summary, setSummary] = useState<GamificationSummary | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    const q = childId ? `?childId=${encodeURIComponent(childId)}` : "";
    fetch(`/api/gamification${q}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("bad status"))))
      .then((json) => {
        if (json?.summary) {
          setSummary(json.summary);
          setFailed(false);
        } else {
          setFailed(true);
        }
      })
      .catch(() => setFailed(true));
  }, [childId]);

  useEffect(() => {
    load();
  }, [load, activeChild?.id]);

  return { summary, failed, reload: load };
}

/** XP, daily goal, streak and badges. Used on the child home and (read-only) in the parent area. */
export function GamificationPanel({ childId, compact = false, celebrate = true, badgesFolded = false }: { childId?: string; compact?: boolean; celebrate?: boolean; badgesFolded?: boolean }) {
  const { summary, failed, reload: load } = useGamificationSummary(childId);

  const spacing = compact ? "" : "mb-7";
  if (!summary && failed) {
    return (
      <RetryCard
        title="نقاطك وأوسمتك"
        className={spacing}
        onRetry={load}
      />
    );
  }
  if (!summary) return <CardSkeleton className={spacing} height="h-40" />;
  const goalPct = summary.goalPct ?? Math.min(100, Math.round((summary.xpToday / Math.max(1, summary.dailyGoal)) * 100));
  const goalCurrent = summary.goalCurrent ?? summary.xpToday;
  const goalTarget = summary.goalTarget ?? summary.dailyGoal;
  const goalUnit = summary.dailyGoalType === "questions" ? "سؤال" : "XP";
  const earnedCount = summary.badges.filter((b) => b.earned).length;

  return (
    <section className={`${compact ? "" : "mb-7"} tactile-card rounded-3xl p-5 sm:p-6 space-y-4`}>
      {celebrate && <RewardsCelebration onSeen={load} />}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className={`p-4 rounded-2xl border space-y-2 sm:col-span-1 ${summary.goalReachedToday ? "bg-[#E6A817]/15 border-[#E6A817]/50" : "bg-[#146B5E]/8 border-[#146B5E]/25"}`}>
          <div className="flex items-center justify-between">
            <span className="text-sm font-extrabold text-[#146B5E] flex items-center gap-1.5">
              <Target className="w-4 h-4" /> هدف النهارده
            </span>
            <span className="text-xs font-bold text-[#5C6370]">
              {goalCurrent}/{goalTarget} {goalUnit}
            </span>
          </div>
          <div className="h-3 rounded-full bg-[#E4D9C8] overflow-hidden">
            <div
              className="h-full rounded-full bg-[#146B5E] transition-all"
              style={{ width: `${goalPct}%` }}
            />
          </div>
          <div className="text-xs font-bold text-[#5C6370]">
            {summary.goalReachedToday
              ? "🎉 برافو! خلصت هدف النهارده يا بطل"
              : `باقي ${summary.goalRemaining ?? goalTarget - goalCurrent} ${summary.goalUnitLabel || goalUnit} على هدف النهارده`}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-[#C44A20]/8 border border-[#C44A20]/25 flex items-center gap-3">
          <Flame className="w-9 h-9 text-[#C44A20] shrink-0" />
          <div>
            <div className="text-2xl font-extrabold text-[#1F242B]">{summary.streak} يوم</div>
            <div className="text-xs font-bold text-[#5C6370]">
              سلسلة المذاكرة • الأفضل {summary.bestStreak}
              {!summary.activeToday && summary.streak > 0 && " • ذاكر النهارده عشان متقطعش!"}
            </div>
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-[#2457A7]/8 border border-[#2457A7]/25 flex items-center gap-3">
          <Zap className="w-9 h-9 text-[#2457A7] shrink-0" />
          <div className="flex-1">
            <div className="text-2xl font-extrabold text-[#1F242B]">
              {summary.xpTotal} <span className="text-sm">XP</span>
            </div>
            <div className="text-xs font-bold text-[#5C6370]">إجمالي XP من الأول • المستوى {summary.level}</div>
            <div className="h-1.5 rounded-full bg-[#E4D9C8] overflow-hidden mt-1">
              <div className="h-full bg-[#2457A7]" style={{ width: `${summary.levelProgress}%` }} />
            </div>
          </div>
        </div>
      </div>

      {badgesFolded ? (
        <details className="group">
          <summary className="text-sm font-extrabold text-[#1F242B] cursor-pointer list-none flex items-center justify-between gap-2 min-h-[44px]">
            <span className="inline-flex items-center gap-2"><Medal className="w-5 h-5 text-[#9A6B16]" aria-hidden="true" /> الأوسمة ({earnedCount}/{summary.badges.length})</span>
            <span className="text-xs font-bold text-[#2457A7] group-open:hidden">شوف أوسمتك</span>
            <span className="text-xs font-bold text-[#2457A7] hidden group-open:inline">اقفل</span>
          </summary>
          <BadgesList summary={summary} />
        </details>
      ) : (
      <div>
        <div className="text-sm font-extrabold text-[#1F242B] mb-2 flex items-center gap-2">
          <Medal className="w-5 h-5 text-[#9A6B16]" aria-hidden="true" /> الأوسمة ({earnedCount}/{summary.badges.length})
        </div>
        <BadgesList summary={summary} />
      </div>
      )}
    </section>
  );
}

function BadgesList({ summary }: { summary: GamificationSummary }) {
  return (
        <div className="flex flex-wrap gap-2">
          {summary.badges.map((b) => (
            <div
              key={b.code}
              title={b.desc}
              className={`px-3 py-2 rounded-2xl border text-xs font-bold flex items-center gap-1.5 ${
                b.earned
                  ? "bg-[#E6A817]/15 border-[#E6A817]/45 text-[#9A6B16]"
                  : "bg-[#F2EADB] border-[#E4D9C8] text-[#5C6370] opacity-60 grayscale"
              }`}
            >
              <span className="text-base">{b.emoji}</span>
              <span>{b.title}</span>
            </div>
          ))}
        </div>
  );
}
