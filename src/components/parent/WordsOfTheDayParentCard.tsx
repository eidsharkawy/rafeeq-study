"use client";

import React, { useEffect, useState } from "react";
import { BookOpenCheck, Check, RefreshCcw } from "lucide-react";

interface WordOfDay {
  id: string;
  word: string;
  meaning_ar: string;
  emoji: string;
  source: "new" | "recycled";
  learned: boolean;
}

interface ChildWords {
  child: { id: string; name: string; avatar: string; color: string; grade_level: string };
  words_of_day: {
    is_friday: boolean;
    unit: { id: string; name: string } | null;
    words: WordOfDay[];
    total: number;
    learned_count: number;
  };
}

interface ParentWordsOfDay {
  today: string;
  is_friday: boolean;
  children: ChildWords[];
}

/** كلمات اليوم عند ولي الأمر: كلمات كل طفل النهارده وحالة تعلمها. */
export function WordsOfTheDayParentCard() {
  const [data, setData] = useState<ParentWordsOfDay | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch("/api/parent/words-of-the-day", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((j) => alive && setData(j))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, []);

  if (failed) return null;
  if (!data) return <div className="h-40 rounded-3xl bg-[#F2EADB] animate-pulse" data-testid="words-of-the-day-parent-loading" />;

  const visible = data.children.filter((c) => c.words_of_day.total > 0);
  if (!data.is_friday && visible.length === 0) return null;

  return (
    <section className="tactile-card rounded-3xl p-5 sm:p-6 space-y-4" data-testid="words-of-the-day-parent">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-extrabold text-[#1F242B] flex items-center gap-2">
          <BookOpenCheck className="w-5 h-5 text-[#146B5E]" /> كلمات اليوم
        </h2>
        <span className="px-3 py-1.5 rounded-xl bg-[#F2EADB] text-xs font-bold text-[#5C6370]">
          {data.is_friday ? "الجمعة إجازة — مفيش كلمات جديدة" : "٥ كلمات جديدة كل يوم مذاكرة (السبت للخميس)"}
        </span>
      </div>

      {data.is_friday ? (
        <p className="text-sm font-bold text-[#5C6370]">
          النهارده الجمعة إجازة، الكلمات الجديدة تبدأ بكره السبت.
        </p>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {visible.map(({ child, words_of_day: wod }) => (
            <div key={child.id} className="p-3.5 rounded-2xl border border-[#E4D9C8] bg-[#FAF6EE] space-y-2.5">
              <div className="flex items-center gap-2.5">
                <span
                  className="w-10 h-10 rounded-2xl flex items-center justify-center text-xl shrink-0"
                  style={{ background: `${child.color}22` }}
                >
                  {child.avatar}
                </span>
                <div className="flex-1 min-w-0">
                  <div className="font-extrabold text-[#1F242B] truncate">{child.name}</div>
                  <div className="text-[11px] font-bold text-[#5C6370]">
                    {child.grade_level}
                    {wod.unit ? ` • ${wod.unit.name}` : ""}
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] text-xs font-extrabold text-[#1F242B] shrink-0">
                  اتعلم {wod.learned_count} من {wod.total}
                </span>
              </div>
              <ul className="space-y-1.5">
                {wod.words.map((w) => (
                  <li key={w.id} className="flex items-center gap-2 text-sm">
                    <span aria-hidden>{w.emoji || "📝"}</span>
                    <span className="font-extrabold text-[#1F242B]" dir="ltr" lang="en">
                      {w.word}
                    </span>
                    <span className="font-semibold text-[#5C6370] truncate">{w.meaning_ar}</span>
                    {w.source === "recycled" && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-[#9A6B16]/10 text-[#9A6B16] text-[10px] font-extrabold shrink-0">
                        <RefreshCcw className="w-3 h-3" /> مراجعة
                      </span>
                    )}
                    <span
                      className={`mr-auto inline-flex items-center gap-1 text-[11px] font-extrabold shrink-0 ${
                        w.learned ? "text-[#146B5E]" : "text-[#8B8172]"
                      }`}
                    >
                      {w.learned ? (
                        <>
                          <Check className="w-3.5 h-3.5" /> اتعلمها
                        </>
                      ) : (
                        "لسه"
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
      <p className="text-[11px] leading-relaxed text-[#5C6370]">
        الكلمات من وحدة الطفل الحالية في المدرسة، وبتدخل المراجعة اليومية تلقائياً على مواعيد التكرار المتباعد.
      </p>
    </section>
  );
}
