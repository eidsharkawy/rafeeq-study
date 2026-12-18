"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, Star, NotebookPen, Rainbow } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AppProvider";
import { KgStars } from "@/components/kg/KgStars";
import { kgArithmeticHref, type KgTrack } from "@/lib/kg-engine";
import "../mobile-screens.css";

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

/* `title` is the full section name; `short` is the one-word label on the
   swipeable filter card (full name stays in aria-label/title). */
const TRACK_SECTIONS: Array<{ track: KgTrack; title: string; short: string; emoji: string }> = [
  { track: "ar_book", title: "كتاب العربي (صور وحروف)", short: "عربي", emoji: "📗" },
  { track: "math_book", title: "رياضيات: عدّ وجمع وطرح بالصور", short: "رياضيات", emoji: "🧮" },
  { track: "en_book", title: "كتاب الإنجليزي (صور واختيارات)", short: "إنجليزي", emoji: "📘" },
  { track: "ar_letters", title: "الحروف العربية", short: "حروف عربي", emoji: "🌙" },
  { track: "en_letters", title: "الحروف الإنجليزية", short: "حروف إنجليزي", emoji: "🔤" },
  { track: "numbers", title: "الأرقام والعدّ", short: "أرقام", emoji: "🔢" },
  { track: "ar_words", title: "كلمات عربية", short: "كلمات عربي", emoji: "🐱" },
  { track: "en_words", title: "كلمات إنجليزية", short: "كلمات إنجليزي", emoji: "✨" },
  { track: "colors", title: "الألوان", short: "ألوان", emoji: "🎨" },
  { track: "shapes", title: "الأشكال", short: "أشكال", emoji: "🔺" },
];

/**
 * «عالم رياض الأطفال» for a small child on a phone: giant coloured
 * picture buttons, a swipeable row of filter cards instead of a long
 * wrapped text list, and units as a two-column picture grid. Text is
 * kept to the minimum a KG child (or the parent beside them) needs.
 */
function KgMapInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { authLoaded } = useApp();
  const requestedLib = searchParams.get("library") || "";

  const [data, setData] = useState<KgMapResponse | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "notfound" | "error">("loading");
  const [selectedTrack, setSelectedTrack] = useState<KgTrack | "all">("all");

  const [prevLibKey, setPrevLibKey] = useState(requestedLib);
  if (prevLibKey !== requestedLib) {
    setPrevLibKey(requestedLib);
    setStatus("loading");
  }

  useEffect(() => {
    if (!authLoaded) return;
    let alive = true;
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
      <div className="tactile-card rounded-3xl p-8 text-center text-base font-extrabold text-[var(--ink-muted)]">
        جاري فتح خريطة رياض الأطفال... 🦉
      </div>
    );
  }

  if (status === "notfound" || status === "error" || !data) {
    return (
      <div className="tactile-card rounded-3xl p-8 text-center space-y-4">
        <div className="text-5xl">🦉</div>
        <h1 className="text-xl font-extrabold text-[var(--ink-primary)]">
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
    <div className="ms-page space-y-4 pb-4">
      {/* Header: owl + name + stars, then the filter cards */}
      <div className="tactile-card ms-kg-head">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-4xl leading-none shrink-0" aria-hidden="true">🦉</span>
            <div className="min-w-0">
              <h1 className="ms-head-title ms-clamp2">عالم رياض الأطفال</h1>
              <p className="ms-head-sub">{data.grade} — يلا نلعب! 🎈</p>
            </div>
          </div>

          {data.isPreview ? (
            <div className="ms-kg-switch" role="group" aria-label="اختيار المستوى">
              <button
                type="button"
                onClick={() => router.push("/kg?library=lib:kg1")}
                aria-pressed={data.library_id === "lib:kg1"}
              >
                KG1
              </button>
              <button
                type="button"
                onClick={() => router.push("/kg?library=lib:kg2")}
                aria-pressed={data.library_id === "lib:kg2"}
              >
                KG2
              </button>
            </div>
          ) : (
            <div className="ms-kg-chip" aria-label={`نجومك ${data.total_stars} من ${data.max_stars}`}>
              <Star className="w-5 h-5 fill-[#E6A817] text-[#E6A817]" aria-hidden="true" />
              <span>
                {data.total_stars} / {data.max_stars}
              </span>
            </div>
          )}
        </div>

        {data.isPreview && (
          <div className="mt-3 rounded-2xl px-4 py-2 bg-[color-mix(in_srgb,var(--accent-cobalt)_12%,var(--bg-surface))] border border-[color-mix(in_srgb,var(--accent-cobalt)_35%,transparent)] text-xs font-extrabold text-[var(--accent-cobalt)] text-center">
            معاينة — لا يتم تسجيل التقدم
          </div>
        )}

        {/* Track filter cards: one swipeable row of picture cards */}
        <div className="ms-kg-filters mt-2" role="group" aria-label="تصفية الوحدات">
          <button
            type="button"
            onClick={() => setSelectedTrack("all")}
            aria-pressed={selectedTrack === "all"}
            className="ms-kg-filter"
          >
            <span className="ms-kg-filter-emoji" aria-hidden="true">
              <Rainbow className="w-6 h-6 mx-auto" />
            </span>
            <span className="ms-kg-filter-label">الكل</span>
          </button>
          {TRACK_SECTIONS.map((s) => (
            <button
              key={s.track}
              type="button"
              onClick={() => setSelectedTrack(s.track)}
              aria-pressed={selectedTrack === s.track}
              aria-label={s.title}
              title={s.title}
              className="ms-kg-filter"
            >
              <span className="ms-kg-filter-emoji" aria-hidden="true">{s.emoji}</span>
              <span className="ms-kg-filter-label">{s.short}</span>
            </button>
          ))}
        </div>
      </div>

      {/* The two big play doors */}
      <div className="ms-kg-doors">
        <Link
          href={kgArithmeticHref(data.library_id)}
          aria-label="تدريب الجمع والطرح بالصور"
          className="ms-kg-door"
          style={{ "--door": "#2457A7" } as React.CSSProperties}
        >
          <span className="ms-kg-door-icon" aria-hidden="true">➕➖</span>
          <span className="ms-kg-door-label ms-clamp2">جمع وطرح بالصور</span>
        </Link>
        <Link
          href={data.isPreview ? `/kg/write?library=${data.library_id}` : "/kg/write"}
          aria-label="سبورة تعلّم الكتابة بخط اليد"
          className="ms-kg-door"
          style={{ "--door": "#146B5E" } as React.CSSProperties}
        >
          <span className="ms-kg-door-icon" aria-hidden="true">
            <NotebookPen className="w-8 h-8" />
          </span>
          <span className="ms-kg-door-label ms-clamp2">سبورة الكتابة ✏️</span>
        </Link>
      </div>

      {data.units.length === 0 ? (
        <div className="tactile-card rounded-3xl p-8 text-center text-sm font-bold text-[var(--ink-muted)]">
          لم يتم استيراد وحدات رياض الأطفال بعد.
        </div>
      ) : (
        <div className="space-y-5">
          {visibleSections.map((sec) => {
            const units = data.units.filter((u) => u.track === sec.track);
            if (units.length === 0) return null;

            return (
              <section key={sec.track} className="space-y-2.5">
                <h2 className="ms-section-head" style={{ fontSize: 16 }}>
                  <span className="text-[22px] leading-none shrink-0" aria-hidden="true">{sec.emoji}</span>
                  <span className="truncate">{sec.title}</span>
                  <span className="ms-count">{units.length}</span>
                </h2>

                <div className="ms-kg-units">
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
                        data-state={u.progress.completed ? "done" : isNext ? "next" : undefined}
                        aria-label={`${u.title} — ${u.subtitle}`}
                        title={u.subtitle}
                        className="ms-kg-unit"
                      >
                        {isNext && <span className="ms-kg-next-chip">التالي ▶</span>}
                        <span
                          className={`ms-kg-unit-icon ${isNext ? "motion-safe:animate-bounce" : ""}`}
                          style={{ backgroundColor: `${u.color}26` }}
                          aria-hidden="true"
                        >
                          {u.icon}
                        </span>
                        <span className="ms-kg-unit-title ms-clamp2">{u.title}</span>
                        <span className="ms-kg-unit-progress">
                          <KgStars stars={avgStars} size="sm" />
                          <span>
                            {u.progress.done} / {u.progress.total}
                          </span>
                        </span>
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
          <div className="tactile-card rounded-3xl p-8 text-center text-base font-extrabold text-[var(--ink-muted)]">
            جاري التحميل... 🦉
          </div>
        }
      >
        <KgMapInner />
      </Suspense>
    </AppShell>
  );
}
