"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Ear, Keyboard, Layers, Mic, PenLine, Puzzle, Sparkles, Gamepad2, Home } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AppProvider";
import { WordCard } from "@/components/WordCard";
import type { VocabWord } from "@/lib/types";

export default function WeakWordsPage() {
  const { activeChild } = useApp();
  const [words, setWords] = useState<VocabWord[]>([]);
  const [loading, setLoading] = useState(true);

  const loadKey = activeChild?.id ?? "";
  const [prevLoadKey, setPrevLoadKey] = useState(loadKey);
  if (prevLoadKey !== loadKey) {
    setPrevLoadKey(loadKey);
    setLoading(true);
  }

  useEffect(() => {
    const query = activeChild?.id ? `&childId=${encodeURIComponent(activeChild.id)}` : "";
    fetch(`/api/words?weakOnly=true${query}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((data) => setWords(data.words || []))
      .finally(() => setLoading(false));
  }, [activeChild?.id]);

  const games = [
    { mode: "word-catch", title: "صياد الكلمات", icon: Sparkles, color: "bg-[#C44A20]" },
    { mode: "memory-flip", title: "لعبة الذاكرة", icon: Layers, color: "bg-[#7A4FB5]" },
    { mode: "sentence-hero", title: "سباق البطل", icon: Gamepad2, color: "bg-[#146B5E]" },
    { mode: "flashcards", title: "بطاقات النطق", icon: Layers, color: "bg-[#2457A7]" },
    { mode: "vocab-mcq", title: "اختيار من متعدد", icon: CheckCircle2, color: "bg-[#146B5E]" },
    { mode: "listen-pick", title: "اسمع واختار", icon: Ear, color: "bg-[#C44A20]" },
    { mode: "match-pairs", title: "لعبة التوصيل", icon: Puzzle, color: "bg-[#9A6B16]" },
    { mode: "spell-builder", title: "رتّب الحروف", icon: Keyboard, color: "bg-[#B85C38]" },
    { mode: "dictation", title: "الإملاء", icon: PenLine, color: "bg-[#7A5A12]" },
    { mode: "pronounce", title: "انطق الكلمة", icon: Mic, color: "bg-[#7A4FB5]" },
  ];

  return (
    <AppShell>
      <section className="tactile-card rounded-3xl p-6 sm:p-8 mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#C44A20]/10 text-[#C44A20] text-xs font-bold">
            <Sparkles className="w-3.5 h-3.5" />
            <span>خطة تقوية الكلمات</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1F242B]">
            الكلمات التي تحتاج مراجعة
          </h1>
          <p className="text-sm text-[#5C6370]">
            يجمع هذا القسم تلقائياً كل الكلمات التي أخطأت فيها أو لم تصل بعد لمستوى الحفظ الكامل.
          </p>
        </div>

        <div className="px-4 py-3 rounded-2xl bg-[#F2EADB] border border-[#E4D9C8] text-center shrink-0">
          <div className="text-2xl font-extrabold text-[#C44A20]">{words.length}</div>
          <div className="text-xs font-bold text-[#5C6370]">كلمة للمراجعة</div>
        </div>
      </section>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-32 rounded-2xl bg-[#F2EADB] animate-pulse" />
          ))}
        </div>
      ) : words.length === 0 ? (
        <div className="tactile-card rounded-3xl p-8 text-center space-y-3">
          <CheckCircle2 className="w-12 h-12 text-[#146B5E] mx-auto" />
          <div className="font-extrabold text-xl text-[#1F242B]">ممتاز! لا توجد كلمات ضعيفة الآن</div>
          <p className="text-sm text-[#5C6370]">
            أنت تتقن كل الكلمات الموجودة حالياً. استمر في المذاكرة أو أضف كلمات جديدة.
          </p>
          <Link
            href="/"
            className="tactile-btn tactile-btn-teal inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold"
          >
            <Home className="w-4 h-4" aria-hidden="true" />
            <span>العودة للمواد</span>
          </Link>
        </div>
      ) : (
        <>
          <section className="mb-7">
            <h2 className="text-base font-extrabold text-[#1F242B] mb-3 flex items-center gap-2"><Gamepad2 className="w-5 h-5 text-[#C44A20]" aria-hidden="true" /> ابدأ المراجعة بلعبة:</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-3">
              {games.map((g) => {
                const Icon = g.icon;
                const disabled = words.length < 2 && g.mode !== "flashcards" && g.mode !== "spell-builder";
                if (disabled) return null;
                return (
                  <Link
                    key={g.mode}
                    href={`/play/weak/${g.mode}`}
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

          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {words.map((w) => (
              <WordCard key={w.id} word={w} />
            ))}
          </section>
        </>
      )}
    </AppShell>
  );
}
