"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Sparkles, Star, Backpack, Gamepad2, NotebookPen, Palette, Rocket, Settings } from "lucide-react";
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

export function KgHomeCard() {
  const { authLoaded, authenticated, studentAuthenticated, activeChild } = useApp();
  const [data, setData] = useState<KgHomeSummary | null>(null);

  // KG card is for KG students only. A parent previewing a non-KG child
  // (e.g. Hazem, 2nd preparatory) must not see KG arithmetic on his home.
  const kgVisible = isKgGrade(activeChild?.grade_level);

  useEffect(() => {
    if (!authLoaded || !kgVisible || (!authenticated && !studentAuthenticated)) {
      setData(null);
      return;
    }
    let alive = true;
    fetch("/api/kg", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!alive) return;
        if (json && typeof json.total_units === "number") {
          setData(json as KgHomeSummary);
        } else {
          setData(null);
        }
      })
      .catch(() => {
        if (alive) setData(null);
      });
    return () => {
      alive = false;
    };
  }, [authLoaded, authenticated, studentAuthenticated, activeChild?.id, kgVisible]);

  if (!kgVisible || !data) return null;
  if (!data.isPreview && data.total_units === 0) return null;

  const pct =
    data.max_stars > 0 ? Math.min(100, Math.round((data.total_stars / data.max_stars) * 100)) : 0;

  return (
    <section className="mb-7" data-testid="kg-home-card">
      <div className="tactile-card rounded-3xl p-5 sm:p-6 border-2 border-[#E6A817]/40 bg-gradient-to-l from-[#FFFDF9] via-[#FFF9EC] to-[#FAF1DC]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-16 h-16 rounded-3xl bg-[#E6A817]/20 border-2 border-[#E6A817]/40 flex items-center justify-center text-4xl shrink-0">
              🦉
            </div>
            <div className="min-w-0 space-y-1">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#146B5E]/12 text-[#146B5E] text-xs font-extrabold">
                <Sparkles className="w-3.5 h-3.5" />
                <span>{data.isPreview ? "معاينة رياض الأطفال" : data.grade}</span>
              </div>
              <h2 className="text-xl sm:text-2xl font-extrabold text-[#1F242B] flex items-center gap-2">
                <Backpack className="w-6 h-6 text-[#C44A20] shrink-0" aria-hidden="true" /> ألعاب رياض الأطفال
              </h2>
              <p className="text-xs sm:text-sm font-bold text-[#5C6370]">
                حروف وأرقام وكلمات وألوان وجمع وطرح بالصور — اكتب والعب واجمع النجوم!
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {data.isPreview ? (
              <>
                <Link
                  href="/kg?library=lib:kg1"
                  className="tactile-btn tactile-btn-primary min-h-[52px] px-5 py-3 rounded-2xl text-sm sm:text-base font-extrabold inline-flex items-center gap-2"
                >
                  <Palette className="w-5 h-5" aria-hidden="true" /><span>KG1</span>
                </Link>
                <Link
                  href="/kg?library=lib:kg2"
                  className="tactile-btn tactile-btn-teal min-h-[52px] px-5 py-3 rounded-2xl text-sm sm:text-base font-extrabold inline-flex items-center gap-2"
                >
                  <Rocket className="w-5 h-5" aria-hidden="true" /><span>KG2</span>
                </Link>
                <Link
                  href={kgArithmeticHref(data.library_id)}
                  className="tactile-btn min-h-[52px] px-5 py-3 rounded-2xl text-sm sm:text-base font-extrabold inline-flex items-center gap-2 bg-[#2457A7] text-[#FFFDF9]"
                >
                  <span aria-hidden="true">➕➖</span><span>جمع وطرح بالصور</span>
                </Link>
                <Link
                  href={`/kg/write?library=${data.library_id}`}
                  className="tactile-btn tactile-btn-soft min-h-[52px] px-5 py-3 rounded-2xl text-sm sm:text-base font-extrabold inline-flex items-center gap-2"
                >
                  <NotebookPen className="w-5 h-5" aria-hidden="true" /><span>سبورة الكتابة</span>
                </Link>
              </>
            ) : (
              <>
                <Link
                  href={kgArithmeticHref(data.library_id)}
                  className="tactile-btn min-h-[56px] px-5 py-3 rounded-2xl text-base sm:text-lg font-extrabold inline-flex items-center gap-2 bg-[#2457A7] text-[#FFFDF9]"
                >
                  <span aria-hidden="true">➕➖</span><span>جمع وطرح بالصور</span>
                </Link>
                <Link
                  href="/kg"
                  className="tactile-btn tactile-btn-primary min-h-[56px] px-6 py-3 rounded-2xl text-base sm:text-lg font-extrabold inline-flex items-center gap-2"
                >
                  <Gamepad2 className="w-5 h-5" aria-hidden="true" /><span>يلا نلعب!</span>
                </Link>
                <Link
                  href="/kg/write"
                  className="tactile-btn tactile-btn-teal min-h-[56px] px-5 py-3 rounded-2xl text-base sm:text-lg font-extrabold inline-flex items-center gap-2"
                >
                  <NotebookPen className="w-5 h-5" aria-hidden="true" /><span>سبورة الكتابة</span>
                </Link>
                <Link
                  href="/levels#student-settings"
                  data-testid="student-settings-link-kg"
                  className="tactile-btn tactile-btn-soft min-h-[56px] px-5 py-3 rounded-2xl text-base sm:text-lg font-extrabold inline-flex items-center gap-2"
                >
                  <Settings className="w-5 h-5" aria-hidden="true" /><span>إعداداتي ومظهر رفيق</span>
                </Link>
              </>
            )}
          </div>
        </div>

        {!data.isPreview && data.total_units > 0 && (
          <div className="mt-4 pt-3 border-t border-[#E4D9C8]/70 flex flex-wrap items-center justify-between gap-3">
            <div className="flex-1 min-w-[180px] h-3 rounded-full bg-[#F2EADB] overflow-hidden border border-[#E4D9C8]">
              <div
                className="h-full rounded-full bg-[#E6A817] transition-all duration-500"
                style={{ width: `${pct}%` }}
              />
            </div>
            <div className="flex items-center gap-3 text-xs sm:text-sm font-extrabold text-[#1F242B]">
              <span className="inline-flex items-center gap-1 text-[#B87D00]">
                <Star className="w-4 h-4 fill-[#E6A817] text-[#E6A817]" />
                <span>{data.total_stars} نجمة</span>
              </span>
              <span className="text-[#5C6370]">
                {data.completed_units} / {data.total_units} وحدة
              </span>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
