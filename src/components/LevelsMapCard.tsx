"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Check, Lock, Map as MapIcon } from "lucide-react";
import { useApp } from "./AppProvider";
import { RafiqFace } from "./learn/RafiqFace";
import { CardSkeleton, RetryCard } from "./RetryCard";
import { isKgGrade, isTimesTablesGrade } from "@/lib/grades";
import {
  buildLevelStations,
  homeStationWindow,
  levelFromXp,
  levelProgress,
  type LevelStation,
} from "@/lib/levels-map";
import type { GamificationSummary } from "@/lib/gamification";

/**
 * خريطة المستويات (phase 4): a drawn path of stations instead of only a
 * list. Stations unlock in order from the child's real XP (same level
 * formula as the gamification panel); Rafiq stands, bobbing, on the
 * child's current station. Unlocked stations open their real activity;
 * locked ones show how many XP are still missing.
 *
 * variant "home": a window around the current station + link to /levels.
 * variant "full": the whole path (the /levels page).
 */
export function LevelsMapCard({ variant = "home" }: { variant?: "home" | "full" }) {
  const { activeChild } = useApp();
  const [summary, setSummary] = useState<GamificationSummary | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    fetch("/api/gamification", { cache: "no-store" })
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
  }, []);

  useEffect(() => {
    load();
  }, [load, activeChild?.id]);

  if (!summary && failed) {
    return (
      <RetryCard
        title="🗺️ خريطة المستويات"
        className="mb-7"
        onRetry={() => {
          setFailed(false);
          load();
        }}
      />
    );
  }
  if (!summary) return <CardSkeleton className="mb-7" height="h-72" />;

  const xpTotal = summary.xpTotal;
  const level = levelFromXp(xpTotal);
  const { intoLevel, toNextLevel } = levelProgress(xpTotal);
  const allStations = buildLevelStations({
    xpTotal,
    isKg: isKgGrade(activeChild?.grade_level),
    showTimesTables: isTimesTablesGrade(activeChild?.grade_level),
  });
  const stations = variant === "full" ? allStations : homeStationWindow(allStations);

  return (
    <section className="mb-7 tactile-card rounded-3xl p-5 sm:p-6 space-y-4 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg sm:text-xl font-extrabold text-[#1F242B] flex items-center gap-2">
          <MapIcon className="w-5 h-5 text-[#146B5E]" />
          <span>خريطة المستويات</span>
        </h2>
        <div className="text-xs sm:text-sm font-bold text-[#5C6370]">
          المستوى {level} • {xpTotal} نقطة • باقي {toNextLevel} نقطة للمستوى الجاي
        </div>
      </div>

      {/* Progress inside the current level (real XP) */}
      <div className="h-3 rounded-full bg-[#F2EADB] overflow-hidden border border-[#E4D9C8]">
        <div
          className="h-full rounded-full bg-[#E6A817] transition-all duration-500"
          style={{ width: `${intoLevel}%` }}
        />
      </div>

      {/* The path: stations alternate sides of a dashed trail */}
      <ol className="relative space-y-1 py-2">
        <span
          aria-hidden="true"
          className="absolute top-4 bottom-4 right-1/2 translate-x-1/2 border-r-4 border-dashed border-[#E4D9C8]"
        />
        {stations.map((station, idx) => (
          <StationRow key={station.level} station={station} flip={idx % 2 === 1} />
        ))}
      </ol>

      {variant === "home" && (
        <div className="text-center">
          <Link
            href="/levels"
            className="tactile-btn tactile-btn-soft inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-2xl text-sm font-bold"
          >
            <MapIcon className="w-4 h-4 text-[#146B5E]" />
            <span>شوف الخريطة كلها</span>
          </Link>
        </div>
      )}
    </section>
  );
}

function StationRow({ station, flip }: { station: LevelStation; flip: boolean }) {
  const isCurrent = station.state === "current";
  const isDone = station.state === "done";
  const isLocked = station.state === "locked";

  const node = (
    <span
      className={`relative z-10 flex items-center justify-center rounded-full border-4 shrink-0 ${
        isCurrent
          ? "w-20 h-20 bg-[#FFF3D6] border-[#E6A817] shadow-[0_4px_0_0_#E6A817]"
          : isDone
            ? "w-14 h-14 bg-[#146B5E] border-[#0E4E44] text-[#FFFDF9]"
            : "w-14 h-14 bg-[#F2EADB] border-[#E4D9C8] text-[#8B8172]"
      }`}
    >
      {isDone ? (
        <Check className="w-7 h-7" />
      ) : isLocked ? (
        <Lock className="w-6 h-6" />
      ) : (
        <span className="text-3xl" aria-hidden="true">
          {station.emoji}
        </span>
      )}
    </span>
  );

  const label = (
    <span className={`min-w-0 ${flip ? "text-left" : "text-right"}`}>
      <span
        className={`block font-extrabold ${isCurrent ? "text-base sm:text-lg text-[#1F242B]" : "text-sm text-[#1F242B]"}`}
      >
        المستوى {station.level}: {station.activityLabel}
      </span>
      <span className="block text-xs font-bold text-[#5C6370]">
        {isDone
          ? "خلصتها ✓ العبها تاني"
          : isCurrent
            ? "إنت هنا دلوقتي — كمّل من هنا!"
            : `مقفولة — تفتح عند ${station.requiredXp} نقطة (باقي ${station.xpToUnlock})`}
      </span>
    </span>
  );

  const rowClass = `relative flex items-center gap-3 sm:gap-4 py-1.5 ${
    flip ? "flex-row-reverse" : ""
  }`;
  // Keep the node on the centre trail: label takes one half, spacer the other.
  const inner = (
    <>
      <span className={`flex-1 flex ${flip ? "justify-start" : "justify-end"}`}>{label}</span>
      {node}
      <span className="flex-1 flex items-center gap-2">
        {isCurrent && (
          <>
            <RafiqFace mood="happy" feedback={false} className="w-14 sm:w-16 shrink-0 rafiq-bob" />
            <span className="hidden sm:inline-block px-2.5 py-1 rounded-full bg-[#E6A817] text-[#1F242B] text-xs font-extrabold">
              رفيق معاك هنا
            </span>
          </>
        )}
      </span>
    </>
  );

  return (
    <li>
      {isLocked ? (
        <div className={`${rowClass} opacity-75`} aria-label={`المستوى ${station.level} مقفول`}>
          {inner}
        </div>
      ) : (
        <Link
          href={station.href}
          className={`${rowClass} rounded-3xl hover:bg-[#FAF6EE] transition-colors`}
          aria-label={`المستوى ${station.level}: ${station.activityLabel}${isCurrent ? " (المحطة الحالية)" : ""}`}
        >
          {inner}
        </Link>
      )}
    </li>
  );
}
