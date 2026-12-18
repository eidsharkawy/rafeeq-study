"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Ear, Home, CaseUpper, Moon, RefreshCw, Shuffle } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AppProvider";
import { DictationGame } from "@/components/games/DictationGame";
import type { DictationItem, DictationLang } from "@/lib/dictation-core";

const LANGS: Array<{ id: DictationLang; label: string; hint: string; Icon: typeof Shuffle }> = [
  { id: "mixed", label: "مختلط", hint: "عربي وإنجليزي بالتبادل", Icon: Shuffle },
  { id: "ar", label: "عربي", hint: "اسمع المعنى بالعربي واكتبه", Icon: Moon },
  { id: "en", label: "إنجليزي", hint: "اسمع الكلمة بالإنجليزي واكتبها", Icon: CaseUpper },
];

/**
 * الإملاء الصوتي من كلمات الطفل نفسه (كلمات النهارده + الكلمات الصعبة)،
 * عربي وإنجليزي ومختلط، بتصحيح فوري وإعادة تحقق على السيرفر.
 */
function DictationInner() {
  const { activeChild } = useApp();
  const [lang, setLang] = useState<DictationLang>("mixed");
  const [items, setItems] = useState<DictationItem[] | null>(null);
  const [round, setRound] = useState(0);

  const loadKey = `${activeChild?.id ?? ""}|${lang}|${round}`;
  const [prevLoadKey, setPrevLoadKey] = useState(loadKey);
  if (prevLoadKey !== loadKey) {
    setPrevLoadKey(loadKey);
    setItems(null);
  }

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const res = await fetch(`/api/learn/dictation?lang=${lang}`, { cache: "no-store" }).catch(() => null);
      if (cancelled) return;
      if (!res?.ok) {
        setItems([]);
        return;
      }
      const data = await res.json();
      if (!cancelled) setItems((data.items || []) as DictationItem[]);
    })();
    return () => {
      cancelled = true;
    };
  }, [activeChild?.id, lang, round]);

  const onAnswer = useCallback((item: DictationItem, _correct: boolean, typed: string) => {
    fetch("/api/learn/dictation", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ wordId: item.word_id, lang: item.lang, typed }),
    }).catch(() => {});
  }, []);

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <section className="tactile-card rounded-3xl p-6 text-center space-y-3">
        <Ear className="w-10 h-10 text-[#7A5A12] mx-auto" />
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1F242B]">الإملاء الصوتي</h1>
        <p className="text-sm font-bold text-[#5C6370]">اسمع الكلمة من كلماتك واكتبها، والتصحيح فوري</p>
        <div className="flex flex-wrap justify-center gap-2" role="tablist" aria-label="لغة الإملاء">
          {LANGS.map((l) => (
            <button
              key={l.id}
              type="button"
              role="tab"
              aria-selected={lang === l.id}
              onClick={() => setLang(l.id)}
              className={`px-4 py-2.5 min-h-[44px] rounded-2xl text-sm font-extrabold cursor-pointer border-2 transition-colors inline-flex items-center gap-2 ${
                lang === l.id
                  ? "bg-[#2457A7] border-[#2457A7] text-white"
                  : "bg-[#FFFDF9] border-[#E4D9C8] text-[#1F242B]"
              }`}
            >
              <l.Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
              {l.label}
            </button>
          ))}
        </div>
        <div className="text-xs font-bold text-[#5C6370]">{LANGS.find((l) => l.id === lang)?.hint}</div>
      </section>

      {items === null ? (
        <div className="h-64 rounded-3xl bg-[#F2EADB] animate-pulse" data-testid="dictation-loading" />
      ) : items.length === 0 ? (
        <section className="tactile-card rounded-3xl p-8 text-center space-y-3" data-testid="dictation-empty">
          <div className="font-extrabold text-xl text-[#1F242B]">مفيش كلمات تنفع إملاء باللغة دي لسه</div>
          <p className="text-sm font-bold text-[#5C6370]">ذاكر كلمات جديدة الأول وارجع جرّب تاني</p>
          <Link href="/" className="tactile-btn tactile-btn-teal inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold">
            <Home className="w-4 h-4" /> ارجع لمذاكرتي
          </Link>
        </section>
      ) : (
        <DictationGame
          key={`${lang}:${round}:${items.map((i) => i.word_id + i.lang).join(",")}`}
          words={[]}
          items={items}
          lang={lang}
          folderId={null}
          backHref="/dictation"
          onAnswer={onAnswer}
        />
      )}
      {items && items.length > 0 && (
        <div className="text-center">
          <button
            type="button"
            onClick={() => setRound((r) => r + 1)}
            className="text-xs font-extrabold text-[#2457A7] hover:underline cursor-pointer min-h-[44px] inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" /> مجموعة كلمات جديدة
          </button>
        </div>
      )}
    </div>
  );
}

export default function DictationPage() {
  return (
    <AppShell>
      <DictationInner />
    </AppShell>
  );
}
