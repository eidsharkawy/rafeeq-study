"use client";
import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Home, Timer, Trophy } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AppProvider";
import { NewBadge } from "@/components/NewBadge";
import { RafiqFace } from "@/components/learn/RafiqFace";
import { BattleProvider } from "@/components/learn/BattleArena";
import { playFeedbackSound } from "@/lib/tts";

interface DeckItem { word_id: string; word: string; emoji: string; options: string[] }
interface Result { correct: number; answered: number; previousRecord: number; record: number; newRecord: boolean }

/** تحدي الكلمات: كم كلمة إنجليزية تقدر تترجمها صح في دقيقة، ضد رقمك القياسي. */
function Inner() {
  const { activeChild, soundMuted } = useApp();
  const [record, setRecord] = useState<number | null>(null);
  const [deck, setDeck] = useState<DeckItem[] | null>(null);
  const [sessionId, setSessionId] = useState("");
  const [idx, setIdx] = useState(0);
  const [answers, setAnswers] = useState<Array<{ word_id: string; meaning_ar: string }>>([]);
  const [secondsLeft, setSecondsLeft] = useState(60);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [lastBattle, setLastBattle] = useState<{ key: string; correct: boolean } | null>(null);
  const finishedRef = useRef(false);

  useEffect(() => {
    fetch("/api/learn/ten-more?view=word-sprint", { cache: "no-store" }).then((r) => r.json())
      .then((j) => setRecord(j.record ?? 0)).catch(() => setRecord(0));
  }, [activeChild?.id]);

  async function finish(finalAnswers: Array<{ word_id: string; meaning_ar: string }>, sid: string) {
    if (finishedRef.current) return;
    finishedRef.current = true;
    const res = await fetch("/api/learn/ten-more", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "word-sprint-finish", sessionId: sid, answers: finalAnswers }),
    }).catch(() => null);
    const j = res?.ok ? await res.json().catch(() => null) : null;
    if (j?.ok) { setResult(j); setRecord(j.record); }
    else setError(j?.error || "حصلت مشكلة في تسجيل النتيجة");
    setDeck(null);
  }

  useEffect(() => {
    if (!deck) return;
    setSecondsLeft(60);
    const started = Date.now();
    const timer = setInterval(() => {
      const left = 60 - Math.floor((Date.now() - started) / 1000);
      setSecondsLeft(Math.max(0, left));
      if (left <= 0) {
        clearInterval(timer);
        setAnswers((cur) => { void finish(cur, sessionId); return cur; });
      }
    }, 250);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deck, sessionId]);

  async function start() {
    setBusy(true); setError(""); setResult(null); setLastBattle(null); finishedRef.current = false;
    const res = await fetch("/api/learn/ten-more", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "word-sprint-start" }),
    }).catch(() => null);
    const j = res?.ok ? await res.json().catch(() => null) : null;
    setBusy(false);
    if (!j?.ok) { setError(j?.error || "مش قادر أبدأ التحدي"); return; }
    setSessionId(j.sessionId); setDeck(j.deck); setIdx(0); setAnswers([]); setRecord(j.record);
  }

  function choose(meaning: string) {
    if (!deck) return;
    const item = deck[idx];
    const currentIdx = idx;
    const sid = sessionId;
    const nextAnswers = [...answers, { word_id: item.word_id, meaning_ar: meaning }];
    setAnswers(nextAnswers);
    if (idx + 1 >= deck.length) {
      void finish(nextAnswers, sid);
      return;
    }
    setIdx(idx + 1);
    void fetch("/api/learn/ten-more", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "word-sprint-check",
        sessionId: sid,
        word_id: item.word_id,
        meaning_ar: meaning,
      }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!j?.ok) return;
        const ok = Boolean(j.correct);
        playFeedbackSound(ok ? "correct" : "wrong", !soundMuted);
        setLastBattle({ key: `ws:${sid}:${currentIdx}:${item.word_id}`, correct: ok });
      })
      .catch(() => undefined);
  }

  const item = deck?.[idx];
  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <section className="rafiq-q-head tactile-card rounded-3xl p-6 text-center space-y-2">
        <Timer className="w-10 h-10 text-[#7A4FB5] mx-auto" aria-hidden="true" />
        <h1 className="text-2xl sm:text-3xl font-extrabold flex flex-wrap items-center justify-center gap-2">
          تحدي الكلمات في دقيقة <NewBadge featureId="word-sprint" />
        </h1>
        <p className="text-sm font-bold text-[#5C6370]">
          كم كلمة إنجليزية تقدر تترجمها صح في 60 ثانية؟
          {record ? <> رقمك القياسي: <b className="text-[#7A4FB5]">{record} كلمة</b> — اكسره!</> : " اعمل أول رقم قياسي ليك!"}
        </p>
      </section>

      {error && <div className="rounded-2xl bg-red-50 border border-red-200 p-4 font-extrabold text-red-700 text-center">{error}</div>}

      {!deck && !result && (
        <section className="tactile-card rounded-3xl p-8 text-center space-y-4">
          <RafiqFace mood="thinking" feedback={false} className="w-24 mx-auto" />
          <button type="button" onClick={() => void start()} disabled={busy}
            className="tactile-btn tactile-btn-teal px-8 py-3.5 rounded-2xl font-extrabold text-lg min-h-[52px] disabled:opacity-60">
            ابدأ الدقيقة
          </button>
        </section>
      )}

      {deck && item && (
        <section className="rafiq-qfit rafiq-qfit-center tactile-card rounded-3xl p-4 sm:p-5 text-center" data-testid="word-sprint-run">
          <BattleProvider total={Math.max(10, deck.length)} setKey={`word-sprint:${sessionId}`} lastResult={lastBattle} />
          <div className="flex items-center justify-between text-sm font-extrabold">
            <span className="text-[#5C6370]">كلمة {idx + 1}</span>
            <span className={`px-3 py-1 rounded-full ${secondsLeft <= 10 ? "bg-red-100 text-red-700" : "bg-[#7A4FB5]/12 text-[#7A4FB5]"}`} dir="ltr">
              {secondsLeft}s
            </span>
            <span className="text-[#5C6370]">جاوبت {answers.length}</span>
          </div>
          <div className="h-2.5 rounded-full bg-[#F2EADB] overflow-hidden">
            <div className="h-full bg-[#7A4FB5] transition-all" style={{ width: `${(secondsLeft / 60) * 100}%` }} />
          </div>
          <div dir="ltr" className="text-4xl sm:text-5xl font-extrabold text-[#1F242B] py-2">{item.word}</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {item.options.map((opt) => (
              <button key={opt} type="button" onClick={() => choose(opt)}
                className="px-4 py-3.5 rounded-2xl border-2 border-[#E4D9C8] bg-white font-extrabold text-base hover:border-[#7A4FB5] min-h-[52px]">
                {opt}
              </button>
            ))}
          </div>
        </section>
      )}

      {result && (
        <section className="tactile-card rounded-3xl p-8 text-center space-y-3" data-testid="word-sprint-result">
          <RafiqFace mood="happy" feedback={false} className="w-24 mx-auto" />
          <div className="text-5xl font-extrabold text-[#7A4FB5]">{result.correct}</div>
          <div className="font-extrabold text-lg">
            كلمة صح من {result.answered} جاوبتهم
            {result.newRecord ? " — رقم قياسي جديد! 🏆" : result.previousRecord ? ` — رقمك القياسي لسه ${result.record}` : " — ده أول رقم قياسي ليك!"}
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <button type="button" onClick={() => void start()} disabled={busy}
              className="tactile-btn tactile-btn-teal inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold min-h-[44px]">
              <Trophy className="w-4 h-4" aria-hidden="true" /> العب تاني
            </button>
            <Link href="/" className="px-5 py-2.5 rounded-xl text-sm font-bold border-2 border-[#E4D9C8] bg-white inline-flex items-center gap-2 min-h-[44px]">
              <Home className="w-4 h-4" aria-hidden="true" /> مذاكرتي
            </Link>
          </div>
        </section>
      )}
    </div>
  );
}
export default function Page() { return <AppShell><Inner /></AppShell>; }
