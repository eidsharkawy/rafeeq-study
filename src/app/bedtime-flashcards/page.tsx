"use client";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Home, Layers, Mic, Volume2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AppProvider";
import { NewBadge } from "@/components/NewBadge";
import { RafiqFace } from "@/components/learn/RafiqFace";
import { speakArabicAudio, speakEnglish, stopSpeaking } from "@/lib/tts";

interface Card { word_id: string; word: string; meaning_ar: string; emoji: string }

/** بطاقات مراجعة سريعة قبل النوم: رفيق يقرأ الكلمة الصعبة والطفل يردد وراه. */
function Inner() {
  const { activeChild } = useApp();
  const [cards, setCards] = useState<Card[] | null>(null);
  const [doneToday, setDoneToday] = useState(false);
  const [idx, setIdx] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [finished, setFinished] = useState(false);
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => {
    fetch("/api/learn/ten-more?view=bedtime-flashcards", { cache: "no-store" }).then((r) => r.json())
      .then((j) => { setCards(j.cards || []); setDoneToday(Boolean(j.doneToday)); })
      .catch(() => setCards([]));
    return () => stopSpeaking();
  }, [activeChild?.id]);

  const card = cards?.[idx];

  function readCard(c: Card) {
    setSpeaking(true);
    speakEnglish(c.word, {
      onEnd: () => {
        void speakArabicAudio(`يعني ${c.meaning_ar}. يلا قولها ورايا: ${c.word}`, {
        kind: "word-card",
          onEnd: () => setSpeaking(false),
        }).catch(() => setSpeaking(false));
      },
    });
  }

  async function next() {
    if (!cards) return;
    if (idx + 1 >= cards.length) {
      setFinished(true);
      await fetch("/api/learn/ten-more", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "bedtime-flashcards-done", cards: cards.length }),
      }).catch(() => null);
      return;
    }
    setIdx(idx + 1); setRevealed(false);
  }

  if (cards === null) return <div className="max-w-2xl mx-auto h-64 rounded-3xl bg-[#F2EADB] animate-pulse" />;
  if (!cards.length) return (
    <div className="max-w-2xl mx-auto tactile-card rounded-3xl p-8 text-center space-y-3">
      <RafiqFace mood="happy" feedback={false} className="w-20 mx-auto" />
      <div className="font-extrabold text-xl">مفيش كلمات صعبة النهارده 🎉</div>
      <p className="text-sm font-bold text-[#5C6370]">تصبح على خير، وبكرة نراجع كلمات جديدة.</p>
      <Link href="/" className="tactile-btn tactile-btn-teal inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold"><Home className="w-4 h-4" aria-hidden="true" /> مذاكرتي</Link>
    </div>
  );
  if (finished) return (
    <div className="max-w-2xl mx-auto tactile-card rounded-3xl p-8 text-center space-y-3" data-testid="bedtime-flashcards-done">
      <RafiqFace mood="happy" feedback={false} className="w-24 mx-auto" />
      <div className="font-extrabold text-2xl">برافو! ردّدت {cards.length} كلمات 🌙</div>
      <p className="text-sm font-bold text-[#5C6370]">تصبح على خير، وبكرة كلمات جديدة.</p>
      <Link href="/" className="tactile-btn tactile-btn-teal inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold"><Home className="w-4 h-4" aria-hidden="true" /> مذاكرتي</Link>
    </div>
  );

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <section className="tactile-card rounded-3xl p-6 text-center space-y-2">
        <Layers className="w-10 h-10 text-[#3B3F8F] mx-auto" aria-hidden="true" />
        <h1 className="text-2xl sm:text-3xl font-extrabold flex flex-wrap items-center justify-center gap-2">
          بطاقات قبل النوم بصوت رفيق <NewBadge featureId="bedtime-flashcards" />
        </h1>
        <p className="text-sm font-bold text-[#5C6370]">
          رفيق يقرأ الكلمة الصعبة وإنت تردد وراه بصوت عالي{doneToday ? " — خلصتها النهارده، تقدر تعيدها" : ""}
        </p>
      </section>
      {card && (
        <section className="tactile-card rounded-3xl p-6 text-center space-y-4" data-testid="bedtime-flashcard">
          <div className="text-xs font-extrabold text-[#5C6370]">بطاقة {idx + 1} من {cards.length}</div>
          <RafiqFace mood={speaking ? "thinking" : "happy"} feedback={false} className="w-20 mx-auto" />
          <div dir="ltr" className="text-4xl sm:text-5xl font-extrabold text-[#1F242B]">{card.word}</div>
          {revealed
            ? <div className="text-xl font-extrabold text-[#146B5E]">{card.meaning_ar}</div>
            : <button type="button" onClick={() => setRevealed(true)} className="text-sm font-extrabold text-[#2457A7] hover:underline min-h-[44px]">شوف المعنى</button>}
          <div className="flex flex-wrap justify-center gap-3">
            <button type="button" onClick={() => readCard(card)}
              className="tactile-btn px-5 py-3 rounded-2xl font-extrabold inline-flex items-center gap-2 bg-[#3B3F8F] text-white min-h-[48px]">
              <Volume2 className="w-5 h-5" aria-hidden="true" /> رفيق يقرأها
            </button>
            <button type="button" onClick={() => void next()}
              className="tactile-btn tactile-btn-teal px-5 py-3 rounded-2xl font-extrabold inline-flex items-center gap-2 min-h-[48px]">
              <Mic className="w-5 h-5" aria-hidden="true" />
              {idx + 1 >= cards.length ? "ردّدتها — خلصنا" : "ردّدتها — اللي بعدها"}
            </button>
          </div>
          <p className="text-[11px] font-bold text-[#5C6370]">الترديد بصوتك مش بيتم تسجيله ولا تقييمه هنا — دي مراجعة سريعة قبل النوم بس.</p>
        </section>
      )}
    </div>
  );
}
export default function Page() { return <AppShell><Inner /></AppShell>; }
