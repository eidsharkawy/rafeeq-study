"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Award,
  CalendarDays,
  ClipboardList,
  Dumbbell,
  ScrollText,
  Sparkles,
  Star,
  Swords,
  Trophy,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AppProvider";
import { NewBadge } from "@/components/NewBadge";
import { RetryCard } from "@/components/RetryCard";
import type {
  StudentHistory,
  StudentHistoryCategory,
  StudentHistoryEntry,
} from "@/lib/student-history";

type Filter = "all" | StudentHistoryCategory;

const FILTERS: Array<{ key: Filter; label: string; icon: typeof ScrollText }> = [
  { key: "all", label: "الكل", icon: ScrollText },
  { key: "exam", label: "امتحانات", icon: ClipboardList },
  { key: "challenge", label: "تحديات", icon: Swords },
  { key: "training", label: "تدريب", icon: Dumbbell },
];

const CATEGORY_META: Record<
  StudentHistoryCategory,
  { label: string; icon: typeof ScrollText; chip: string; iconBox: string }
> = {
  exam: {
    label: "امتحان",
    icon: ClipboardList,
    chip: "bg-[#7A4FB5]/12 text-[#633E96]",
    iconBox: "bg-[#7A4FB5]/12 text-[#633E96]",
  },
  challenge: {
    label: "تحدي",
    icon: Swords,
    chip: "bg-[#E6A817]/18 text-[#7A5200]",
    iconBox: "bg-[#E6A817]/18 text-[#7A5200]",
  },
  training: {
    label: "تدريب",
    icon: Dumbbell,
    chip: "bg-[#146B5E]/12 text-[#0E554A]",
    iconBox: "bg-[#146B5E]/12 text-[#0E554A]",
  },
};

function formatWhen(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("ar-EG", {
    timeZone: "Asia/Riyadh",
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "numeric",
    minute: "2-digit",
  }).format(d);
}

function dayLabel(iso: string): string {
  const d = new Date(iso);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh" }).format(new Date());
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh" }).format(d);
  const yesterday = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh" }).format(
    new Date(Date.now() - 86_400_000)
  );
  if (day === today) return "النهارده";
  if (day === yesterday) return "إمبارح";
  return new Intl.DateTimeFormat("ar-EG", {
    timeZone: "Asia/Riyadh",
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(d);
}

function HistoryCard({ entry }: { entry: StudentHistoryEntry }) {
  const meta = CATEGORY_META[entry.category];
  const Icon = meta.icon;
  const pct =
    entry.score !== null && entry.total !== null && entry.total > 0
      ? Math.round((entry.score / entry.total) * 100)
      : null;

  return (
    <article
      className="tactile-card rounded-3xl p-4 sm:p-5 min-w-0"
      data-testid="history-entry"
      data-category={entry.category}
    >
      <div className="flex items-start gap-3 min-w-0">
        <span
          className={`w-11 h-11 sm:w-12 sm:h-12 rounded-2xl flex items-center justify-center shrink-0 ${meta.iconBox}`}
          aria-hidden="true"
        >
          <Icon className="w-6 h-6" />
        </span>
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-extrabold text-[#1F242B] text-base sm:text-lg leading-snug break-words">
              {entry.title}
            </h3>
            <span className={`rounded-full px-2.5 py-1 text-xs font-extrabold ${meta.chip}`}>
              {meta.label}
            </span>
          </div>
          <p className="mt-1 text-sm font-bold text-[#5C6370] break-words">
            {entry.subject}
            {entry.detail ? ` · ${entry.detail}` : ""}
          </p>
          <p className="mt-1 text-xs sm:text-sm font-bold text-[#5C6370] inline-flex items-center gap-1.5">
            <CalendarDays className="w-4 h-4 shrink-0" aria-hidden="true" />
            {formatWhen(entry.occurredAt)}
          </p>
        </div>
        {entry.score !== null && entry.total !== null && entry.total > 0 && (
          <div className="shrink-0 rounded-2xl bg-[#F2EADB] border border-[#E4D9C8] px-3 py-2 text-center min-w-[72px]">
            <div className="text-lg sm:text-xl font-black text-[#1F242B] leading-none" dir="ltr">
              {entry.score}/{entry.total}
            </div>
            {pct !== null && <div className="mt-1 text-xs font-extrabold text-[#146B5E]">{pct}%</div>}
          </div>
        )}
      </div>

      {(entry.points !== null || entry.xp !== null || (entry.stars !== null && entry.stars > 0)) && (
        <div className="mt-3 flex flex-wrap gap-2">
          {entry.points !== null && (
            <span className="rounded-full bg-[#E6A817]/18 text-[#7A5200] px-3 py-1.5 text-sm font-extrabold inline-flex items-center gap-1">
              <Award className="w-4 h-4 shrink-0" aria-hidden="true" /> {entry.points} نقطة
            </span>
          )}
          {entry.xp !== null && (
            <span className="rounded-full bg-[#146B5E]/12 text-[#0E554A] px-3 py-1.5 text-sm font-extrabold inline-flex items-center gap-1">
              <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" /> +{entry.xp} XP
            </span>
          )}
          {entry.stars !== null && entry.stars > 0 && (
            <span className="rounded-full bg-[#2457A7]/10 text-[#2457A7] px-3 py-1.5 text-sm font-extrabold inline-flex items-center gap-1">
              <Star className="w-4 h-4 fill-current" aria-hidden="true" /> {entry.stars} نجمة
            </span>
          )}
        </div>
      )}
    </article>
  );
}

function MyHistoryInner() {
  const { activeChild } = useApp();
  const [data, setData] = useState<StudentHistory | null>(null);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [visible, setVisible] = useState(40);

  const fetchHistory = useCallback(async (): Promise<StudentHistory | null> => {
    const res = await fetch("/api/student-history", { cache: "no-store" }).catch(() => null);
    if (!res?.ok) return null;
    return (await res.json()) as StudentHistory;
  }, []);

  const applyHistory = useCallback((history: StudentHistory | null) => {
    if (history === null) {
      setFailed(true);
      return;
    }
    setData(history);
  }, []);

  const load = useCallback(async () => {
    applyHistory(await fetchHistory());
  }, [fetchHistory, applyHistory]);

  useEffect(() => {
    let cancelled = false;
    fetchHistory().then((history) => {
      if (!cancelled) applyHistory(history);
    });
    return () => {
      cancelled = true;
    };
  }, [fetchHistory, applyHistory]);

  const filtered = useMemo(
    () => (data?.entries || []).filter((e) => filter === "all" || e.category === filter),
    [data, filter]
  );
  const shown = filtered.slice(0, visible);
  const groups = useMemo(() => {
    const out: Array<{ label: string; entries: StudentHistoryEntry[] }> = [];
    for (const entry of shown) {
      const label = dayLabel(entry.occurredAt);
      const last = out[out.length - 1];
      if (last?.label === label) last.entries.push(entry);
      else out.push({ label, entries: [entry] });
    }
    return out;
  }, [shown]);

  if (failed) {
    return <RetryCard title="سجلي" onRetry={() => { setFailed(false); void load(); }} />;
  }
  if (!data) {
    return (
      <div className="space-y-4" aria-label="جاري تحميل سجلي">
        <div className="h-28 rounded-3xl bg-[#F2EADB] animate-pulse" />
        <div className="h-40 rounded-3xl bg-[#F2EADB] animate-pulse" />
        <div className="h-40 rounded-3xl bg-[#F2EADB] animate-pulse" />
      </div>
    );
  }

  const s = data.summary;
  return (
    <div className="max-w-4xl mx-auto space-y-5 min-w-0" data-testid="student-history-page">
      <header>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1F242B] flex flex-wrap items-center gap-2.5">
          <span className="w-11 h-11 rounded-2xl bg-[#2457A7]/12 text-[#2457A7] flex items-center justify-center shrink-0">
            <ScrollText className="w-6 h-6" aria-hidden="true" />
          </span>
          سجلي <NewBadge featureId="student-history" />
        </h1>
        <p className="text-sm sm:text-base font-bold text-[#5C6370] mt-2 leading-relaxed">
          ده سجل {data.child?.name || activeChild?.name || "البطل"} نفسه: كل امتحان وتحدي وتدريب
          خلّصه، درجته كام من كام، وخد كام نقطة وXP. من الأحدث للأقدم.
        </p>
      </header>

      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3" aria-label="ملخص سجلي">
        <div className="tactile-card rounded-3xl p-4 min-w-0">
          <Trophy className="w-6 h-6 text-[#9A6B16]" aria-hidden="true" />
          <div className="mt-2 text-2xl font-black text-[#1F242B]">{s.totalXp.toLocaleString("en-US")}</div>
          <div className="text-sm font-extrabold text-[#5C6370]">إجمالي XP من الأول</div>
        </div>
        <div className="tactile-card rounded-3xl p-4 min-w-0">
          <CalendarDays className="w-6 h-6 text-[#146B5E]" aria-hidden="true" />
          <div className="mt-2 text-2xl font-black text-[#1F242B]">{s.todayActivities}</div>
          <div className="text-sm font-extrabold text-[#5C6370]">نشاط النهارده · XP النهارده +{s.todayXp}</div>
        </div>
        <div className="tactile-card rounded-3xl p-4 min-w-0">
          <Swords className="w-6 h-6 text-[#C44A20]" aria-hidden="true" />
          <div className="mt-2 text-2xl font-black text-[#1F242B]">{s.weekActivities}</div>
          <div className="text-sm font-extrabold text-[#5C6370]">نشاط الأسبوع · XP الأسبوع +{s.weekXp}</div>
        </div>
        <div className="tactile-card rounded-3xl p-4 min-w-0">
          <Star className="w-6 h-6 text-[#E6A817] fill-[#E6A817]" aria-hidden="true" />
          <div className="mt-2 text-2xl font-black text-[#1F242B]">{s.recoveredPoints}</div>
          <div className="text-sm font-extrabold text-[#5C6370]">
            نقطة رجعتها من دفتر الأخطاء
            {s.pendingRecoveryPoints > 0 ? ` · لسه ${s.pendingRecoveryPoints} مستنياك` : ""}
          </div>
        </div>
      </section>

      <nav className="grid grid-cols-4 gap-2" aria-label="فلترة السجل">
        {FILTERS.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => {
              setFilter(key);
              setVisible(40);
            }}
            aria-pressed={filter === key}
            className={`min-h-[52px] rounded-2xl px-2 py-2 font-extrabold text-sm sm:text-base inline-flex items-center justify-center gap-1.5 cursor-pointer border ${
              filter === key
                ? "bg-[#2457A7] text-white border-[#2457A7] shadow-[0_3px_0_0_#173A6B]"
                : "bg-[#FFFDF9] text-[#1F242B] border-[#E4D9C8] hover:border-[#2457A7]"
            }`}
          >
            <Icon className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      {shown.length === 0 ? (
        <section className="tactile-card rounded-3xl p-8 text-center">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[#146B5E]/12 text-[#146B5E] flex items-center justify-center" aria-hidden="true">
            <ScrollText className="w-7 h-7" />
          </div>
          <h2 className="mt-3 text-xl font-extrabold text-[#1F242B]">لسه مفيش حاجة هنا</h2>
          <p className="mt-1 font-bold text-[#5C6370]">
            أول ما تخلّص {filter === "exam" ? "امتحان" : filter === "challenge" ? "تحدي" : filter === "training" ? "تدريب" : "نشاط"} هيظهر هنا بدرجته ونقطه.
          </p>
        </section>
      ) : (
        <div className="space-y-6">
          {groups.map((group) => (
            <section key={`${group.label}-${group.entries[0]?.id}`} className="space-y-3">
              <h2 className="text-base sm:text-lg font-black text-[#1F242B] flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-[#E6A817] shrink-0" aria-hidden="true" />
                {group.label}
              </h2>
              {group.entries.map((entry) => (
                <HistoryCard key={entry.id} entry={entry} />
              ))}
            </section>
          ))}
        </div>
      )}

      {visible < filtered.length && (
        <button
          type="button"
          onClick={() => setVisible((v) => v + 40)}
          className="tactile-btn tactile-btn-primary w-full min-h-[54px] rounded-2xl font-extrabold cursor-pointer"
        >
          شوف الأقدم كمان ({filtered.length - visible} نشاط)
        </button>
      )}
    </div>
  );
}

export default function MyHistoryPage() {
  const { activeChild } = useApp();
  return (
    <AppShell>
      {/* Remount per student so one child's history never flashes for another. */}
      <MyHistoryInner key={activeChild?.id || "student"} />
    </AppShell>
  );
}
