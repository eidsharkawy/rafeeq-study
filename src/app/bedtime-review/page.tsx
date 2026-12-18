"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import confetti from "canvas-confetti";
import { ArrowLeft, Home, MoonStar } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AppProvider";
import { ChoiceQuestion } from "@/components/learn/ChoiceQuestion";
import { BattleProvider } from "@/components/learn/BattleArena";
import { RafiqFace } from "@/components/learn/RafiqFace";
import { playFeedbackSound } from "@/lib/tts";

interface BedtimeItemView {
  id: string;
  kind: "question" | "word";
  ref_id: string;
  source_label: string;
  question: { id: string; question_type: string; prompt: string; options: string[] };
  answered: boolean;
  correct: boolean | null;
  correct_answer: string | null;
  explanation_ar: string;
}
interface BedtimePayload {
  started: boolean;
  available: number;
  xp: number;
  summary: { total: number; answered: number; correct: number; done: boolean; message: string };
  items: BedtimeItemView[];
}

/** راجع قبل ما تنام: 5 أسئلة خفيفة من أخطاء اليوم وكلماته. */
function BedtimeInner() {
  const { activeChild, soundMuted } = useApp();
  const [data, setData] = useState<BedtimePayload | null>(null);
  const [index, setIndex] = useState(0);
  const [value, setValue] = useState("");
  const [reveal, setReveal] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);

  const childKey = activeChild?.id ?? "";
  const [prevChildKey, setPrevChildKey] = useState(childKey);
  if (prevChildKey !== childKey) {
    setPrevChildKey(childKey);
    setData(null);
  }

  useEffect(() => {
    fetch("/api/learn/bedtime-review", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "start" }),
    })
      .catch(() => null)
      .then(async (res) => {
        if (!res?.ok) {
          setData(null);
          return;
        }
        const payload = (await res.json()) as BedtimePayload;
        setData(payload);
        const firstOpen = payload.items.findIndex((i) => !i.answered);
        setIndex(firstOpen === -1 ? payload.items.length : firstOpen);
        setValue("");
        setReveal(undefined);
      });
  }, [activeChild?.id]);

  const current = data?.items[index];
  const done = Boolean(data && data.items.length > 0 && index >= data.items.length);

  useEffect(() => {
    if (done && data?.summary.done) {
      playFeedbackSound("complete", !soundMuted);
      confetti({ particleCount: 70, spread: 65, origin: { y: 0.7 } });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done]);

  const answer = async (given: string) => {
    if (!current || reveal !== undefined || busy) return;
    setBusy(true);
    setValue(given);
    const res = await fetch("/api/learn/bedtime-review", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "answer", itemId: current.id, answer: given }),
    }).catch(() => null);
    setBusy(false);
    if (!res?.ok) return;
    const result = await res.json();
    playFeedbackSound(result.correct ? "correct" : "wrong", !soundMuted);
    setReveal(String(result.correctAnswer || ""));
    if (result.payload) setData(result.payload as BedtimePayload);
  };

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <section className="rafiq-q-head tactile-card rounded-3xl p-6 text-center space-y-2">
        <MoonStar className="w-10 h-10 text-[#3B3F8F] mx-auto" />
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1F242B]">راجع قبل ما تنام</h1>
        <p className="text-sm font-bold text-[#5C6370]">
          أسئلة خفيفة من أخطاء النهارده وكلماته — تخلصها وتنام على طول
        </p>
        {data && data.items.length > 0 && (
          <div className="text-xs font-extrabold text-[#3B3F8F]" data-testid="bedtime-progress">
            {Math.min(index + (done ? 0 : 1), data.items.length)} من {data.items.length}
            {data.summary.correct > 0 ? ` • صح: ${data.summary.correct}` : ""}
          </div>
        )}
      </section>

      {!data ? (
        <div className="h-64 rounded-3xl bg-[#F2EADB] animate-pulse" data-testid="bedtime-loading" />
      ) : data.items.length === 0 ? (
        <section className="tactile-card rounded-3xl p-8 text-center space-y-3" data-testid="bedtime-empty">
          <RafiqFace mood="happy" />
          <div className="font-extrabold text-xl text-[#1F242B]">{data.summary.message}</div>
          <Link href="/" className="tactile-btn tactile-btn-teal inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold">
            <Home className="w-4 h-4" /> ارجع لمذاكرتي
          </Link>
        </section>
      ) : done ? (
        <section className="tactile-card rounded-3xl p-8 text-center space-y-3" data-testid="bedtime-done">
          <RafiqFace mood="happy" />
          <div className="font-extrabold text-xl text-[#1F242B]">{data.summary.message}</div>
          <div className="text-sm font-bold text-[#5C6370]">
            جاوبت {data.summary.correct} من {data.summary.total} صح
            {data.xp > 0 ? ` • كسبت ${data.xp} نقطة ⭐` : ""}
          </div>
          <Link href="/" className="tactile-btn tactile-btn-teal inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold">
            <Home className="w-4 h-4" /> ارجع لمذاكرتي
          </Link>
        </section>
      ) : current ? (
        <div className="rafiq-qfit">
          <div className="text-xs font-extrabold text-[#3B3F8F]" data-testid="bedtime-progress-inline">{index + 1} من {data.items.length}{data.summary.correct > 0 ? ` • صح: ${data.summary.correct}` : ""}</div>
          <BattleProvider
            total={data.items.filter((i) => !i.answered).length}
            setKey={"bedtime-review:" + data.items.map((i) => i.id).join(",")}
            lastResult={reveal !== undefined ? { key: current.id, correct: current.correct === true } : null}
          />
          <ChoiceQuestion
            key={current.id}
            question={current.question}
            value={value}
            onChange={(v) => void answer(v)}
            reveal={reveal}
            mode="instant"
            explainKind={current.kind === "word" ? "word" : "question"}
            explainDirection={current.kind === "word" ? "en_to_ar" : undefined}
            tag={
              <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#3B3F8F]/10 text-xs font-bold text-[#3B3F8F]">
                {current.source_label}
              </span>
            }
          />
          {reveal !== undefined && current.explanation_ar && (
            <div className="rounded-2xl p-3 bg-[#FAF6EE] border border-[#E4D9C8] text-sm font-bold text-[#5C6370]">
              {current.explanation_ar}
            </div>
          )}
          {reveal !== undefined && (
            <div className="rafiq-next-bar flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setValue("");
                  setReveal(undefined);
                  setIndex((i) => i + 1);
                }}
                className="tactile-btn tactile-btn-primary px-6 py-3 rounded-2xl text-sm sm:text-base font-bold inline-flex items-center gap-2 cursor-pointer"
              >
                <span>{index + 1 >= data.items.length ? "خلصنا 🌙" : "التالي"}</span>
                <ArrowLeft className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}

export default function BedtimeReviewPage() {
  return (
    <AppShell>
      <BedtimeInner />
    </AppShell>
  );
}
