"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, CalendarCheck, CheckCircle2, Ear, Keyboard, Layers, Mic, PenLine, ChevronLeft, Gamepad2, Sparkles } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AppProvider";
import { WordCard } from "@/components/WordCard";
import type { VocabWord } from "@/lib/types";

type MistakeWord = VocabWord & { recent_wrong: number; recent_attempts: number };

interface ReviewPayload {
  due: VocabWord[];
  summary: { dueCount: number; newCount: number; reviewedToday: number; attemptsToday: number; correctToday: number };
  recentMistakes?: MistakeWord[];
}

const REVIEW_GAMES = [
  { mode: "flashcards", title: "بطاقات النطق", icon: Layers, color: "bg-[#2457A7]", min: 1 },
  { mode: "vocab-mcq", title: "اختيار من متعدد", icon: CheckCircle2, color: "bg-[#146B5E]", min: 2 },
  { mode: "listen-pick", title: "اسمع واختار", icon: Ear, color: "bg-[#C44A20]", min: 2 },
  { mode: "spell-builder", title: "رتّب الحروف", icon: Keyboard, color: "bg-[#B85C38]", min: 1 },
  { mode: "dictation", title: "الإملاء", icon: PenLine, color: "bg-[#9A6B16]", min: 1 },
  { mode: "pronounce", title: "انطق الكلمة", icon: Mic, color: "bg-[#7A4FB5]", min: 1 },
];

export default function ReviewPage() {
  const { activeChild } = useApp();
  const [data, setData] = useState<ReviewPayload | null>(null);
  const [loading, setLoading] = useState(true);

  const loadKey = activeChild?.id ?? "";
  const [prevLoadKey, setPrevLoadKey] = useState(loadKey);
  if (prevLoadKey !== loadKey) {
    setPrevLoadKey(loadKey);
    setLoading(true);
  }

  useEffect(() => {
    fetch("/api/review?limit=30&mistakes=1", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => setData(json))
      .finally(() => setLoading(false));
  }, [activeChild?.id]);

  const due = data?.due || [];
  const mistakes = data?.recentMistakes || [];

  return (
    <AppShell>
      <section className="tactile-card rounded-3xl p-6 sm:p-8 mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#2457A7]/10 text-[#2457A7] text-xs font-bold">
            <CalendarCheck className="w-3.5 h-3.5" />
            <span>المراجعة الذكية</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1F242B]">راجع النهارده</h1>
          <p className="text-sm text-[#5C6370] leading-relaxed">
            كل كلمة بترجع لك في الوقت المناسب: الكلمة اللي تعرفها تتأجل أيام أكتر، واللي تغلط فيها ترجع لك النهارده.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2 shrink-0">
          <div className="px-4 py-3 rounded-2xl bg-[#F2EADB] border border-[#E4D9C8] text-center">
            <div className="text-2xl font-extrabold text-[#2457A7]">{due.length}</div>
            <div className="text-xs font-bold text-[#5C6370]">للمراجعة</div>
          </div>
          <div className="px-4 py-3 rounded-2xl bg-[#F2EADB] border border-[#E4D9C8] text-center">
            <div className="text-2xl font-extrabold text-[#146B5E]">{data?.summary.reviewedToday || 0}</div>
            <div className="text-xs font-bold text-[#5C6370]">راجعتها اليوم</div>
          </div>
        </div>
      </section>

      {loading ? (
        <div className="h-40 rounded-3xl bg-[#F2EADB] animate-pulse" />
      ) : due.length === 0 ? (
        <div className="tactile-card rounded-3xl p-8 text-center space-y-3 mb-6">
          <CheckCircle2 className="w-12 h-12 text-[#146B5E] mx-auto" />
          <div className="font-extrabold text-xl text-[#1F242B]">مفيش كلمات للمراجعة دلوقتي 🎉</div>
          <p className="text-sm text-[#5C6370]">ارجع بكره، أو العب في الكلمات الصعبة.</p>
          <Link href="/weak-words" className="tactile-btn tactile-btn-teal inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold">
            <Sparkles className="w-4 h-4" aria-hidden="true" /> الكلمات الصعبة
          </Link>
        </div>
      ) : (
        <>
          <section className="mb-7">
            <h2 className="text-base font-extrabold text-[#1F242B] mb-3 flex items-center gap-2"><Gamepad2 className="w-5 h-5 text-[#2457A7]" aria-hidden="true" /> اختار طريقة المراجعة:</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {REVIEW_GAMES.filter((g) => due.length >= g.min).map((g) => {
                const Icon = g.icon;
                return (
                  <Link
                    key={g.mode}
                    href={`/play/review/${g.mode}`}
                    className="tactile-card tactile-card-interactive rounded-2xl p-3.5 flex items-center gap-3"
                  >
                    <div className={`w-10 h-10 rounded-xl ${g.color} text-[#FFFDF9] flex items-center justify-center shrink-0`}>
                      <Icon className="w-5 h-5" />
                    </div>
                    <span className="font-bold text-sm text-[#1F242B]">{g.title}</span>
                  </Link>
                );
              })}
            </div>
          </section>

          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-8">
            {due.map((w) => (
              <WordCard key={w.id} word={w} />
            ))}
          </section>
        </>
      )}

      {mistakes.length > 0 && (
        <section className="tactile-card rounded-3xl p-5 sm:p-6 space-y-3">
          <h2 className="text-base sm:text-lg font-extrabold text-[#1F242B] flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-[#C93B3B]" />
            <span>كلمات غلطت فيها آخر أسبوعين</span>
          </h2>
          <div className="flex flex-wrap gap-2">
            {mistakes.map((w) => (
              <span
                key={w.id}
                className="px-3 py-1.5 rounded-xl bg-[#C93B3B]/8 border border-[#C93B3B]/25 text-sm font-bold text-[#1F242B] inline-flex items-center gap-1.5"
              >
                <span className="font-english" dir="ltr">{w.word}</span>
                <span className="text-xs text-[#5C6370]">({w.meaning_ar})</span>
                <span className="text-[10px] font-extrabold text-[#C93B3B]">✗{w.recent_wrong}</span>
              </span>
            ))}
          </div>
          <Link href="/weak-words" className="inline-flex items-center gap-1 text-xs font-bold text-[#2457A7] hover:underline min-h-[36px]">
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" /> كل الكلمات الصعبة <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
        </section>
      )}
    </AppShell>
  );
}
