"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { BookOpenCheck, Check, Gamepad2, RefreshCcw, Sparkles, Volume2 } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { RafiqFace } from "@/components/learn/RafiqFace";
import { speakEnglish } from "@/lib/tts";

interface WordOfDay {
  id: string;
  word: string;
  meaning_ar: string;
  phonetic_ar: string;
  example_en: string;
  example_ar: string;
  emoji: string;
  unit_id: string;
  unit_name: string;
  source: "new" | "recycled";
  learned: boolean;
}

interface WordsOfDay {
  today: string;
  is_friday: boolean;
  unit: { id: string; name: string; source: string } | null;
  words: WordOfDay[];
  total: number;
  learned_count: number;
  recycled_count: number;
}

/**
 * كلمات اليوم: five new English words from the child's current school
 * unit every study day (Sat–Thu). Friday is a rest day with no words and
 * no practice. Assigned words join the spaced-repetition daily review.
 */
export interface WordsOfDayState {
  data: WordsOfDay | null;
  failed: boolean;
  busyId: string | null;
  markLearned: (wordId: string) => Promise<void>;
}

/** Words-of-the-day payload + «اتعلمتها» action for the active child. */
export function useWordsOfDay(): WordsOfDayState {
  const { activeChild } = useApp();
  const [loaded, setLoaded] = useState<{ childId: string | undefined; data: WordsOfDay } | null>(null);
  const [failedFor, setFailedFor] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const data = loaded && loaded.childId === activeChild?.id ? loaded.data : null;
  const failed = failedFor !== null && failedFor === (activeChild?.id ?? "");
  const setData = (next: WordsOfDay) => setLoaded({ childId: activeChild?.id, data: next });

  useEffect(() => {
    let alive = true;
    const childId = activeChild?.id;
    fetch("/api/learn/words-of-the-day", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((j) => alive && setLoaded({ childId, data: j }))
      .catch(() => alive && setFailedFor(childId ?? ""));
    return () => {
      alive = false;
    };
  }, [activeChild?.id]);

  async function markLearned(wordId: string) {
    setBusyId(wordId);
    try {
      const r = await fetch("/api/learn/words-of-the-day/learned", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ wordId }),
      });
      if (r.ok) setData(await r.json());
    } finally {
      setBusyId(null);
    }
  }

  return { data, failed, busyId, markLearned };
}

export function WordsOfTheDayCard({
  compact = false,
  external,
}: {
  /** Compact = one summary row that expands to the full card («مذاكرتي» today list). */
  compact?: boolean;
  /** Shared state from the parent so the task list and the card stay in sync. */
  external?: WordsOfDayState;
} = {}) {
  const own = useWordsOfDay();
  const { data, failed, busyId, markLearned } = external ?? own;

  if (failed) return null;
  if (!data) {
    return compact ? null : (
      <div className="h-48 rounded-3xl bg-[#F2EADB] animate-pulse mb-6" data-testid="words-of-the-day-loading" />
    );
  }
  if (!data.is_friday && data.total === 0) return null;

  const allLearned = data.total > 0 && data.learned_count >= data.total;

  const body = (
    <>
      {!compact && (
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-extrabold text-[#1F242B] flex items-center gap-2">
          <BookOpenCheck className="w-5 h-5 text-[#146B5E]" /> كلمات اليوم
          {data.unit && !data.is_friday && (
            <span className="text-sm font-bold text-[#5C6370]" dir="auto">
              {data.unit.name}
            </span>
          )}
        </h2>
        <span className="px-3 py-1.5 rounded-xl bg-[#F2EADB] text-xs font-bold text-[#5C6370]">
          {data.is_friday
            ? "الجمعة إجازة"
            : `اتعلمت ${data.learned_count} من ${data.total} كلمات`}
        </span>
      </div>
      )}

      <div className="flex items-start gap-3">
        <RafiqFace
          mood={data.is_friday || allLearned ? "happy" : "thinking"}
          feedback={false}
          showChild={false}
          className="w-14 shrink-0"
        />
        <p className="text-sm font-bold text-[#1F242B] leading-relaxed pt-1">
          {data.is_friday
            ? "النهارده الجمعة إجازة 🎉 مفيش كلمات جديدة النهارده، كلمات جديدة تستناك بكره السبت."
            : allLearned
              ? "برافو عليك يا بطل 🎉 اتعلمت كلمات النهارده كلها! هتقابلك تاني في المراجعة اليومية عشان تثبت."
              : data.recycled_count > 0 && data.recycled_count >= data.total
                ? "خلصت الكلمات الجديدة كلها يا بطل! كلمات النهارده مراجعة لأضعف كلماتك عشان تقويها 💪"
                : "دي خمس كلمات جديدة من وحدتك في المدرسة. اسمع نطق كل كلمة، اقرا المثال، ولما تحفظها دوس «اتعلمتها»."}
        </p>
      </div>

      {!data.is_friday && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {data.words.map((w) => (
              <div
                key={w.id}
                className={`p-3.5 rounded-2xl border space-y-2 ${
                  w.learned ? "border-[#146B5E]/40 bg-[#146B5E]/5" : "border-[#E4D9C8] bg-[#FAF6EE]"
                }`}
                data-testid={`word-of-day-${w.id}`}
              >
                <div className="flex items-center gap-2">
                  <span className="text-2xl" aria-hidden>
                    {w.emoji || "📝"}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="font-extrabold text-[#1F242B] truncate" dir="ltr" lang="en">
                      {w.word}
                    </div>
                    {w.phonetic_ar && (
                      <div className="text-[11px] font-bold text-[#5C6370]">{w.phonetic_ar}</div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => speakEnglish(w.word)}
                    className="w-9 h-9 rounded-xl bg-[#2457A7]/10 text-[#2457A7] flex items-center justify-center shrink-0 cursor-pointer"
                    aria-label={`اسمع نطق ${w.word}`}
                  >
                    <Volume2 className="w-4 h-4" />
                  </button>
                </div>
                <div className="text-sm font-bold text-[#1F242B]">{w.meaning_ar}</div>
                {w.source === "recycled" && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#9A6B16]/10 text-[#9A6B16] text-[11px] font-extrabold">
                    <RefreshCcw className="w-3 h-3" /> مراجعة — كلمة قديمة بنقويها
                  </span>
                )}
                {w.example_en && (
                  <button
                    type="button"
                    onClick={() => speakEnglish(w.example_en)}
                    className="block w-full text-right cursor-pointer"
                    aria-label="اسمع المثال"
                  >
                    <span className="block text-xs font-semibold text-[#5C6370] leading-relaxed" dir="ltr" lang="en">
                      {w.example_en}
                    </span>
                    {w.example_ar && (
                      <span className="block text-xs font-semibold text-[#8B8172] leading-relaxed">
                        {w.example_ar}
                      </span>
                    )}
                  </button>
                )}
                {w.learned ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#146B5E] text-[#FFFDF9] text-xs font-extrabold">
                    <Check className="w-3.5 h-3.5" /> اتعلمتها
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={busyId === w.id}
                    onClick={() => markLearned(w.id)}
                    className="tactile-btn tactile-btn-teal inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer disabled:opacity-60"
                  >
                    <Sparkles className="w-3.5 h-3.5" /> اتعلمتها
                  </button>
                )}
              </div>
            ))}
          </div>

          {data.unit && (
            <div className="flex flex-wrap gap-2">
              <Link
                href={`/play/${data.unit.id}/vocab-mcq`}
                className="tactile-btn tactile-btn-primary inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold"
              >
                <Gamepad2 className="w-4 h-4" /> اتدرب على كلمات الوحدة
              </Link>
              <Link
                href={`/play/${data.unit.id}/flashcards`}
                className="tactile-btn tactile-btn-soft inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold"
              >
                بطاقات النطق
              </Link>
            </div>
          )}
          <p className="text-[11px] leading-relaxed text-[#5C6370]">
            الكلمات دي دخلت المراجعة اليومية تلقائياً، وهتظهر لك على مواعيدها عشان ما تنساهاش.
          </p>
        </>
      )}
    </>
  );

  if (!compact) {
    return (
      <section className="tactile-card rounded-3xl p-5 sm:p-6 mb-6 space-y-4" data-testid="words-of-the-day">
        {body}
      </section>
    );
  }

  return (
    <details
      id="words-of-the-day"
      className="group tactile-card rounded-3xl scroll-mt-40"
      data-testid="words-of-the-day"
    >
      <summary className="flex items-center justify-between gap-3 p-4 cursor-pointer list-none min-h-[56px]">
        <span className="flex items-center gap-2.5 min-w-0">
          <span className="w-10 h-10 rounded-2xl bg-[#146B5E]/12 text-[#146B5E] flex items-center justify-center shrink-0">
            <BookOpenCheck className="w-5 h-5" />
          </span>
          <span className="min-w-0">
            <span className="block font-extrabold text-[#1F242B]">كلمات اليوم</span>
            <span className="block text-xs font-bold text-[#5C6370] truncate">
              {data.is_friday
                ? "النهارده الجمعة إجازة — مفيش كلمات جديدة"
                : `${data.unit ? `${data.unit.name} • ` : ""}اتعلمت ${data.learned_count} من ${data.total}`}
            </span>
          </span>
        </span>
        <span className="flex items-center gap-2 shrink-0">
          {!data.is_friday && (
            <span className="px-2.5 py-1 rounded-lg bg-[#146B5E]/10 text-xs font-extrabold text-[#146B5E]">
              {data.total} كلمات
            </span>
          )}
          {allLearned || data.is_friday ? (
            <Check className="w-6 h-6 text-[#146B5E]" aria-label="خلصت" />
          ) : (
            <span className="tactile-btn tactile-btn-teal px-4 py-2 rounded-xl text-sm font-extrabold group-open:hidden">
              اتعلمها
            </span>
          )}
          <span className="text-xs font-bold text-[#2457A7] hidden group-open:inline">اقفل</span>
        </span>
      </summary>
      <div className="px-4 pb-4 sm:px-5 sm:pb-5 space-y-4">{body}</div>
    </details>
  );
}
