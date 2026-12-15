"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, Star, NotebookPen, Rainbow } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AppProvider";
import { KgStars } from "@/components/kg/KgStars";
import { kgArithmeticHref, type KgTrack } from "@/lib/kg-engine";

interface KgMapUnit {
  id: string;
  track: KgTrack;
  title: string;
  subtitle: string;
  icon: string;
  color: string;
  sort_order: number;
  activities: string[];
  item_count: number;
  progress: {
    done: number;
    total: number;
    stars: number;
    maxStars: number;
    completed: boolean;
  };
}

interface KgMapResponse {
  library_id: "lib:kg1" | "lib:kg2";
  grade: "KG1" | "KG2";
  total_stars: number;
  max_stars: number;
  completed_units: number;
  total_units: number;
  units: KgMapUnit[];
  isPreview: boolean;
}

const TRACK_SECTIONS: Array<{ track: KgTrack; title: string; emoji: string }> = [
  { track: "ar_book", title: "كتاب العربي (صور وحروف)", emoji: "📗" },
  { track: "math_book", title: "رياضيات: عدّ وجمع وطرح بالصور", emoji: "🧮" },
  { track: "en_book", title: "كتاب الإنجليزي (صور واختيارات)", emoji: "📘" },
  { track: "ar_letters", title: "الحروف العربية", emoji: "🌙" },
  { track: "en_letters", title: "الحروف الإنجليزية", emoji: "🔤" },
  { track: "numbers", title: "الأرقام والعدّ", emoji: "🔢" },
  { track: "ar_words", title: "كلمات عربية", emoji: "🐱" },
  { track: "en_words", title: "كلمات إنجليزية", emoji: "✨" },
  { track: "colors", title: "الألوان", emoji: "🎨" },
  { track: "shapes", title: "الأشكال", emoji: "🔺" },
];

function KgMapInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { authLoaded } = useApp();
  const requestedLib = searchParams.get("library") || "";

  const [data, setData] = useState<KgMapResponse | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "notfound" | "error">("loading");
  const [selectedTrack, setSelectedTrack] = useState<KgTrack | "all">("all");

  useEffect(() => {
    if (!authLoaded) return;
    let alive = true;
    setStatus("loading");
    const qs =
      requestedLib === "lib:kg1" || requestedLib === "lib:kg2"
        ? `?library=${encodeURIComponent(requestedLib)}`
        : "";
    fetch(`/api/kg${qs}`, { cache: "no-store" })
      .then(async (r) => {
        if (r.status === 404) {
          if (alive) setStatus("notfound");
          return null;
        }
        if (!r.ok) {
          if (alive) setStatus("error");
          return null;
        }
        return (await r.json()) as KgMapResponse;
      })
      .then((json) => {
        if (!alive || !json) return;
        setData(json);
        setStatus("ready");
      })
      .catch(() => {
        if (alive) setStatus("error");
      });
    return () => {
      alive = false;
    };
  }, [authLoaded, requestedLib]);

  if (status === "loading") {
    return (
      <div className="tactile-card rounded-3xl p-8 text-center text-base font-extrabold text-[#5C6370]">
        جاري فتح خريطة رياض الأطفال... 🦉
      </div>
    );
  }

  if (status === "notfound" || status === "error" || !data) {
    return (
      <div className="tactile-card rounded-3xl p-8 text-center space-y-4">
        <div className="text-5xl">🦉</div>
        <h1 className="text-xl font-extrabold text-[#1F242B]">
          {status === "notfound" ? "غير موجود" : "تعذر تحميل المحتوى"}
        </h1>
        <Link
          href="/"
          className="tactile-btn tactile-btn-soft inline-flex items-center gap-2 px-5 py-3 rounded-2xl text-sm font-extrabold"
        >
          <ArrowRight className="w-4 h-4" />
          <span>رجوع للرئيسية</span>
        </Link>
      </div>
    );
  }

  const nextUnfinishedId = data.units.find((u) => !u.progress.completed)?.id ?? null;

  const visibleSections = TRACK_SECTIONS.filter(
    (s) => selectedTrack === "all" || s.track === selectedTrack
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="tactile-card rounded-3xl p-5 sm:p-6 bg-gradient-to-l from-[#FFFDF9] to-[#FAF1DC] border-2 border-[#E6A817]/35 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="text-3xl sm:text-4xl leading-none shrink-0">🦉</span>
              <div className="min-w-0">
                <h1 className="text-lg sm:text-2xl font-extrabold text-[#1F242B] leading-snug">
                  عالم رياض الأطفال — {data.grade}
                </h1>
                <p className="text-xs sm:text-sm font-bold text-[#5C6370]">
                  اختار وحدة واضغط عشان نبدأ اللعب فوراً!
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {data.isPreview ? (
              <div className="inline-flex rounded-2xl bg-[#F2EADB] p-1 border border-[#E4D9C8]">
                <button
                  type="button"
                  onClick={() => router.push("/kg?library=lib:kg1")}
                  className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-extrabold cursor-pointer ${
                    data.library_id === "lib:kg1"
                      ? "bg-[#C44A20] text-[#FFFDF9]"
                      : "text-[#5C6370]"
                  }`}
                >
                  KG1
                </button>
                <button
                  type="button"
                  onClick={() => router.push("/kg?library=lib:kg2")}
                  className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-extrabold cursor-pointer ${
                    data.library_id === "lib:kg2"
                      ? "bg-[#146B5E] text-[#FFFDF9]"
                      : "text-[#5C6370]"
                  }`}
                >
                  KG2
                </button>
              </div>
            ) : (
              <div className="px-4 py-2 rounded-2xl bg-[#FFFDF9] border border-[#E4D9C8] flex items-center gap-2 text-sm font-extrabold text-[#1F242B]">
                <Star className="w-5 h-5 fill-[#E6A817] text-[#E6A817]" />
                <span>
                  {data.total_stars} / {data.max_stars}
                </span>
              </div>
            )}
          </div>
        </div>

        {data.isPreview && (
          <div className="rounded-2xl px-4 py-2 bg-[#2457A7]/10 border border-[#2457A7]/25 text-xs font-extrabold text-[#2457A7] text-center">
            معاينة — لا يتم تسجيل التقدم
          </div>
        )}

        {/* Track filter pills */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedTrack("all")}
            aria-pressed={selectedTrack === "all"}
            className={`min-h-[44px] px-4 py-2 rounded-2xl text-xs sm:text-sm font-extrabold cursor-pointer transition-colors inline-flex items-center gap-1.5 ${
              selectedTrack === "all"
                ? "bg-[#1F242B] text-[#FFFDF9]"
                : "bg-[#FFFDF9] border border-[#E4D9C8] text-[#5C6370]"
            }`}
          >
            <Rainbow className="w-4 h-4 shrink-0" aria-hidden="true" /> الكل
          </button>
          {TRACK_SECTIONS.map((s) => (
            <button
              key={s.track}
              type="button"
              onClick={() => setSelectedTrack(s.track)}
              className={`min-h-[44px] px-3.5 py-2 rounded-2xl text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                selectedTrack === s.track
                  ? "bg-[#146B5E] text-[#FFFDF9]"
                  : "bg-[#FFFDF9] border border-[#E4D9C8] text-[#1F242B]"
              }`}
            >
              <span>{s.emoji}</span>
              <span>{s.title}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Picture addition/subtraction: one tap from the KG map */}
      <Link
        href={kgArithmeticHref(data.library_id)}
        className="tactile-card tactile-card-interactive rounded-3xl p-4 sm:p-5 bg-gradient-to-l from-[#2457A7]/12 to-[#FFFDF9] border-2 border-[#2457A7]/40 flex flex-wrap items-center justify-between gap-3"
      >
        <div className="flex items-center gap-3 min-w-0">
          <span className="w-14 h-14 rounded-2xl bg-[#2457A7]/15 text-3xl flex items-center justify-center shrink-0" aria-hidden="true">
            ➕➖
          </span>
          <div className="min-w-0">
            <div className="text-base sm:text-lg font-extrabold text-[#1F242B]">
              تدريب الجمع والطرح بالصور
            </div>
            <div className="text-xs sm:text-sm font-bold text-[#5C6370]">
              مسائل كثيرة متدرجة: عدّ الصور واختر الإجابة — اضغط وابدأ فوراً
            </div>
          </div>
        </div>
        <span className="tactile-btn min-h-[48px] px-5 py-2.5 rounded-2xl text-sm font-extrabold shrink-0 inline-flex items-center gap-2 bg-[#2457A7] text-[#FFFDF9]">
          ابدأ الجمع والطرح ▶
        </span>
      </Link>

      {/* Dedicated Handwriting Studio Banner */}
      <Link
        href={data.isPreview ? `/kg/write?library=${data.library_id}` : "/kg/write"}
        className="tactile-card tactile-card-interactive rounded-3xl p-4 sm:p-5 bg-gradient-to-l from-[#146B5E]/10 to-[#FFFDF9] border-2 border-[#146B5E]/30 flex flex-wrap items-center justify-between gap-3"
      >
        <div className="flex items-center gap-3 min-w-0">
          <span className="w-14 h-14 rounded-2xl bg-[#146B5E]/15 text-[#146B5E] flex items-center justify-center shrink-0">
            <NotebookPen className="w-7 h-7" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="text-base sm:text-lg font-extrabold text-[#1F242B]">
              سبورة تعلّم الكتابة بخط اليد
            </div>
            <div className="text-xs sm:text-sm font-bold text-[#5C6370]">
              ارسم واكتب الحروف والأرقام والكلمات بإصبعك على الشاشة أو بالماوس
            </div>
          </div>
        </div>
        <span className="tactile-btn tactile-btn-teal min-h-[48px] px-5 py-2.5 rounded-2xl text-sm font-extrabold shrink-0 inline-flex items-center gap-2">
          <NotebookPen className="w-4 h-4" aria-hidden="true" /> افتح السبورة
        </span>
      </Link>

      {data.units.length === 0 ? (
        <div className="tactile-card rounded-3xl p-8 text-center text-sm font-bold text-[#5C6370]">
          لم يتم استيراد وحدات رياض الأطفال بعد.
        </div>
      ) : (
        <div className="space-y-6">
          {visibleSections.map((sec) => {
            const units = data.units.filter((u) => u.track === sec.track);
            if (units.length === 0) return null;

            return (
              <section key={sec.track} className="space-y-3">
                <h2 className="text-lg sm:text-xl font-extrabold text-[#1F242B] flex items-center gap-2 px-1">
                  <span className="text-2xl leading-none">{sec.emoji}</span>
                  <span>{sec.title}</span>
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {units.map((u) => {
                    const isNext = u.id === nextUnfinishedId;
                    const avgStars =
                      u.progress.total > 0
                        ? Math.round((u.progress.stars / u.progress.maxStars) * 3)
                        : 0;

                    return (
                      <Link
                        key={u.id}
                        href={`/kg/${encodeURIComponent(u.id)}`}
                        className={`tactile-card tactile-card-interactive min-h-[104px] rounded-3xl p-4 flex items-center gap-3.5 bg-[#FFFDF9] border-2 ${
                          u.progress.completed
                            ? "border-[#146B5E]/40"
                            : isNext
                              ? "border-[#C44A20]"
                              : "border-[#E4D9C8]"
                        }`}
                      >
                        <div
                          className={`w-16 h-16 rounded-2xl flex items-center justify-center text-3xl shrink-0 border border-[#E4D9C8] ${
                            isNext ? "motion-safe:animate-bounce" : ""
                          }`}
                          style={{ backgroundColor: `${u.color}1A` }}
                        >
                          {u.icon}
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="font-extrabold text-base text-[#1F242B] truncate">
                            {u.title}
                          </div>
                          <div className="text-xs font-bold text-[#5C6370] truncate">
                            {u.subtitle}
                          </div>
                          <div className="flex items-center justify-between gap-2 pt-0.5">
                            <KgStars stars={avgStars} size="sm" />
                            <span className="text-[11px] font-extrabold text-[#5C6370]">
                              {u.progress.done} / {u.progress.total}
                            </span>
                          </div>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function KgMapPage() {
  return (
    <AppShell>
      <Suspense
        fallback={
          <div className="tactile-card rounded-3xl p-8 text-center text-base font-extrabold text-[#5C6370]">
            جاري التحميل... 🦉
          </div>
        }
      >
        <KgMapInner />
      </Suspense>
    </AppShell>
  );
}
