"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { useApp } from "./AppProvider";
import { SCHOOL_WORLD_ROUTE } from "@/lib/school-world";

/**
 * Lightweight entry card on the student home screen («العب في عالم المدرسة»).
 * Intentionally contains zero imports of the world scene so the home bundle
 * stays lean and the school world loads lazily only on `/school-world`.
 */
export function SchoolWorldEntryCard() {
  const router = useRouter();
  const { activeChild, gameMode, setGameMode } = useApp();
  const [entering, setEntering] = useState(false);

  if (!activeChild) return null;

  const handleEnter = () => {
    if (entering) return;
    setEntering(true);
    // Persist preference optimistically per student and navigate immediately.
    void setGameMode(true);
    router.push(SCHOOL_WORLD_ROUTE);
  };

  const title = gameMode ? "كمّل في عالم المدرسة" : "العب في عالم المدرسة";

  return (
    <div className="w-full space-y-2">
    <button
      type="button"
      onClick={handleEnter}
      disabled={entering}
      data-testid="school-world-entry-card"
      aria-label={title}
      className="tactile-card tactile-card-interactive w-full rounded-3xl p-3.5 sm:p-4 flex items-center gap-3 text-right cursor-pointer border-2 border-[#146B5E]/35 bg-gradient-to-l from-[#FFFDF9] via-[#FFFDF9] to-[#146B5E]/8 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[var(--focus-ring)] min-h-[68px]"
    >
      {/* Crisp original mini schoolhouse emblem (SVG, no emoji) */}
      <span
        aria-hidden="true"
        className="w-12 h-12 rounded-2xl bg-[#146B5E]/12 border border-[#146B5E]/25 flex items-center justify-center shrink-0"
      >
        <svg viewBox="0 0 48 48" className="w-9 h-9" focusable="false">
          <path d="M24 6 L42 18 H6 Z" fill="var(--accent-terracotta)" />
          <rect x="10" y="18" width="28" height="22" rx="2" fill="var(--bg-surface)" stroke="var(--ink-primary)" strokeWidth="2" />
          <rect x="19" y="27" width="10" height="13" rx="2" fill="var(--accent-teal)" />
          <circle cx="24" cy="13" r="2.2" fill="var(--accent-marigold)" />
          <rect x="13" y="21" width="5" height="5" rx="1" fill="var(--accent-marigold)" />
          <rect x="30" y="21" width="5" height="5" rx="1" fill="var(--accent-marigold)" />
          <line x1="24" y1="6" x2="24" y2="2" stroke="var(--ink-primary)" strokeWidth="2" strokeLinecap="round" />
          <path d="M24 2 L31 4.2 L24 6.5 Z" fill="var(--accent-marigold)" />
        </svg>
      </span>

      <span className="flex-1 min-w-0">
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-extrabold text-[#1F242B] text-sm sm:text-base leading-snug">
            {title}
          </span>
          <span className="px-2 py-0.5 rounded-full bg-[#146B5E]/15 text-[#146B5E] text-[11px] font-extrabold whitespace-nowrap">
            وضع اللعب
          </span>
        </span>
        <span className="block text-xs font-bold text-[#5C6370] mt-0.5 leading-snug">
          اتمشّى في ساحة المدرسة وادخل فصول موادك بنفسك
        </span>
      </span>

      <span className="w-9 h-9 rounded-xl bg-[#146B5E] text-[#FFFDF9] flex items-center justify-center shrink-0">
        <ChevronLeft className="w-5 h-5" aria-hidden="true" />
      </span>
    </button>
    {/* Clear old/new 3D school switch: the golden slice is a trial until the
        children judge it on their own devices; the old school stays as-is. */}
    <div className="grid grid-cols-2 gap-2" data-testid="game3d-version-switch">
      <a
        href="/game3d-golden/"
        data-testid="game3d-golden-entry"
        className="tactile-btn min-h-[52px] rounded-2xl px-3 py-2 flex flex-col items-center justify-center text-center bg-[#146B5E] text-[#FFFDF9] font-extrabold text-sm leading-snug"
      >
        المدرسة الجديدة 3D
        <span className="text-[11px] font-bold opacity-90">الشريحة الذهبية — للتجربة</span>
      </a>
      <a
        href="/game3d/"
        data-testid="game3d-old-entry"
        className="tactile-btn min-h-[52px] rounded-2xl px-3 py-2 flex flex-col items-center justify-center text-center bg-[#FFFDF9] text-[#146B5E] border-2 border-[#146B5E]/40 font-extrabold text-sm leading-snug"
      >
        المدرسة القديمة 3D
        <span className="text-[11px] font-bold opacity-80">زي ما هي من غير تغيير</span>
      </a>
    </div>
    </div>
  );
}
