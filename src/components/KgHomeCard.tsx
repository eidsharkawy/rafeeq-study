"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Sparkles, Star, Gamepad2, NotebookPen, Palette, Rocket, Settings } from "lucide-react";
import { useApp } from "./AppProvider";
import { kgArithmeticHref } from "@/lib/kg-engine";
import { isKgGrade } from "@/lib/grades";

interface KgHomeSummary {
  library_id: "lib:kg1" | "lib:kg2";
  grade: "KG1" | "KG2";
  total_stars: number;
  max_stars: number;
  completed_units: number;
  total_units: number;
  isPreview: boolean;
}

/**
 * KG home doors as a phone app grid: four giant coloured picture
 * buttons (2 columns), almost no text — a KG child taps pictures, not
 * paragraphs. Tailwind-only on purpose: this card lives on the home
 * page, which does not import mobile-screens.css (part B scope), and
 * theme variables keep light/dark + student themes working.
 */
export function KgHomeCard() {
  const { authLoaded, authenticated, studentAuthenticated, activeChild } = useApp();

  // KG card is for KG students only. A parent previewing a non-KG child
  // (e.g. Hazem, 2nd preparatory) must not see KG arithmetic on his home.
  const kgVisible = isKgGrade(activeChild?.grade_level);

  // Fetch state is tagged with its key: when the key changes the derived
  // data falls back to null during render instead of an effect clearing it.
  const fetchKey =
    authLoaded && kgVisible && (authenticated || studentAuthenticated)
      ? `child:${activeChild?.id || ""}`
      : null;
  const [loaded, setLoaded] = useState<{ key: string; data: KgHomeSummary | null } | null>(null);
  const data = loaded && loaded.key === fetchKey ? loaded.data : null;

  useEffect(() => {
    if (fetchKey === null) return;
    let alive = true;
    fetch("/api/kg", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!alive) return;
        setLoaded({
          key: fetchKey,
          data: json && typeof json.total_units === "number" ? (json as KgHomeSummary) : null,
        });
      })
      .catch(() => {
        if (alive) setLoaded({ key: fetchKey, data: null });
      });
    return () => {
      alive = false;
    };
  }, [fetchKey]);

  if (!kgVisible || !data) return null;
  // Doors stay even before units import: games/write/settings still work.

  const pct =
    data.max_stars > 0 ? Math.min(100, Math.round((data.total_stars / data.max_stars) * 100)) : 0;

  const door =
    "flex min-w-0 flex-col items-center justify-center gap-2 rounded-3xl border-2 px-2 py-4 text-center min-h-[118px] transition-transform active:scale-[0.97]";
  const doorIcon =
    "flex h-[58px] w-[58px] shrink-0 items-center justify-center rounded-[20px] text-[28px] leading-none text-[#FFFDF9]";
  const doorLabel = "max-w-full text-[16px] font-extrabold leading-snug text-[var(--ink-primary)]";

  return (
    <section className="mb-5" data-testid="kg-home-card">
      <div className="tactile-card rounded-3xl p-4 sm:p-5 border-2 border-[#E6A817]/40 bg-gradient-to-l from-[var(--bg-surface)] to-[color-mix(in_srgb,var(--accent-marigold)_14%,var(--bg-surface))]">
        <div className="flex items-center justify-between gap-3 min-w-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-4xl leading-none shrink-0" aria-hidden="true">🦉</span>
            <div className="min-w-0">
              <h2 className="text-[19px] sm:text-[21px] font-extrabold leading-snug text-[var(--ink-primary)] truncate">
                ألعاب رياض الأطفال
              </h2>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[color-mix(in_srgb,var(--accent-teal)_14%,var(--bg-surface))] px-2.5 py-0.5 text-xs font-extrabold text-[var(--accent-teal)]">
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{data.isPreview ? "معاينة رياض الأطفال" : data.grade}</span>
              </span>
            </div>
          </div>
          {!data.isPreview && (
            <span
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full border-[1.5px] border-[var(--border-warm)] bg-[var(--bg-surface)] px-3 py-1.5 text-sm font-extrabold text-[var(--ink-primary)]"
              aria-label={`نجومك ${data.total_stars} من ${data.max_stars}`}
            >
              <Star className="w-5 h-5 fill-[#E6A817] text-[#E6A817]" aria-hidden="true" />
              {data.total_stars}
            </span>
          )}
        </div>

        <div className="mt-3.5 grid grid-cols-2 gap-2.5 sm:gap-3">
          {data.isPreview ? (
            <>
              <Link
                href="/kg?library=lib:kg1"
                className={`${door} border-[#C44A20]/50 bg-[#C44A20]/10`}
              >
                <span className={`${doorIcon} bg-[#C44A20]`} aria-hidden="true">
                  <Palette className="w-8 h-8" />
                </span>
                <span className={doorLabel}>KG1</span>
              </Link>
              <Link
                href="/kg?library=lib:kg2"
                className={`${door} border-[#146B5E]/50 bg-[#146B5E]/10`}
              >
                <span className={`${doorIcon} bg-[#146B5E]`} aria-hidden="true">
                  <Rocket className="w-8 h-8" />
                </span>
                <span className={doorLabel}>KG2</span>
              </Link>
              <Link
                href={kgArithmeticHref(data.library_id)}
                aria-label="جمع وطرح بالصور"
                className={`${door} border-[#2457A7]/50 bg-[#2457A7]/10`}
              >
                <span className={`${doorIcon} bg-[#2457A7]`} aria-hidden="true">➕➖</span>
                <span className={doorLabel}>جمع وطرح بالصور</span>
              </Link>
              <Link
                href={`/kg/write?library=${data.library_id}`}
                aria-label="سبورة الكتابة"
                className={`${door} border-[#6D28D9]/50 bg-[#6D28D9]/10`}
              >
                <span className={`${doorIcon} bg-[#6D28D9]`} aria-hidden="true">
                  <NotebookPen className="w-8 h-8" />
                </span>
                <span className={doorLabel}>سبورة الكتابة ✏️</span>
              </Link>
            </>
          ) : (
            <>
              <Link
                href="/kg"
                aria-label="يلا نلعب — عالم رياض الأطفال"
                className={`${door} border-[#C44A20]/60 bg-[#C44A20]/12`}
              >
                <span className={`${doorIcon} bg-[#C44A20]`} aria-hidden="true">
                  <Gamepad2 className="w-8 h-8" />
                </span>
                <span className={doorLabel}>يلا نلعب! 🎈</span>
              </Link>
              <Link
                href={kgArithmeticHref(data.library_id)}
                aria-label="جمع وطرح بالصور"
                className={`${door} border-[#2457A7]/50 bg-[#2457A7]/10`}
              >
                <span className={`${doorIcon} bg-[#2457A7]`} aria-hidden="true">➕➖</span>
                <span className={doorLabel}>جمع وطرح بالصور</span>
              </Link>
              <Link
                href="/kg/write"
                aria-label="سبورة الكتابة"
                className={`${door} border-[#146B5E]/50 bg-[#146B5E]/10`}
              >
                <span className={`${doorIcon} bg-[#146B5E]`} aria-hidden="true">
                  <NotebookPen className="w-8 h-8" />
                </span>
                <span className={doorLabel}>سبورة الكتابة ✏️</span>
              </Link>
              <Link
                href="/levels#student-settings"
                data-testid="student-settings-link-kg"
                aria-label="إعداداتي ومظهر رفيق"
                className={`${door} border-[#6D28D9]/50 bg-[#6D28D9]/10`}
              >
                <span className={`${doorIcon} bg-[#6D28D9]`} aria-hidden="true">
                  <Settings className="w-8 h-8" />
                </span>
                <span className={doorLabel}>إعداداتي 🎨</span>
              </Link>
            </>
          )}
        </div>

        {!data.isPreview && data.total_units > 0 && (
          <div className="mt-3.5 flex items-center gap-3">
            <div
              className="h-3.5 flex-1 min-w-0 overflow-hidden rounded-full border border-[var(--border-warm)] bg-[var(--bg-recessed)]"
              role="progressbar"
              aria-valuenow={pct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="تقدمك في الوحدات"
            >
              <div
                className="h-full rounded-full bg-[#E6A817] transition-all duration-500"
                style={{ width: `${pct}%` }}
              />
            </div>
            <span className="shrink-0 text-xs sm:text-sm font-extrabold text-[var(--ink-muted)]">
              {data.completed_units} / {data.total_units} وحدة
            </span>
          </div>
        )}
      </div>
    </section>
  );
}
