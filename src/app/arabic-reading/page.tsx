"use client";
import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { BookOpen, Home, Mic, MicOff, Volume2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AppProvider";
import { NewBadge } from "@/components/NewBadge";
import { speakArabicAudio } from "@/lib/tts";

interface Passage { title: string; text: string; source: "lesson" | "fallback" }
interface Result {
  score: number; heard: string; verdict: string; tips: string[]; tashkeelNote: string;
  words: Array<{ target: string; heard: string; ok: boolean }>;
}
type Rec = { lang: string; interimResults: boolean; maxAlternatives: number; start(): void; stop(): void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null; onend: (() => void) | null };

/** قراءة جهرية بالعربي: فقرة من درس الطفل، يقرأها بصوته وياخد تصحيح. */
/** SpeechRecognition support is an external (browser) capability: read it
 *  through useSyncExternalStore; the server snapshot matches the old
 *  initial state (true) so first paint is unchanged. */
const subscribeNoop = () => () => {};
function getSpeechSupported(): boolean {
  const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
  return !!(w.SpeechRecognition || w.webkitSpeechRecognition);
}

function Inner() {
  const { activeChild } = useApp();
  const [passages, setPassages] = useState<Passage[] | null>(null);
  const [fromLessons, setFromLessons] = useState(false);
  const [idx, setIdx] = useState(0);
  const [listening, setListening] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const supported = useSyncExternalStore(subscribeNoop, getSpeechSupported, () => true);
  const [typed, setTyped] = useState("");
  const recRef = useRef<Rec | null>(null);

  useEffect(() => {
    fetch("/api/learn/ten-more?view=arabic-reading", { cache: "no-store" }).then((r) => r.json())
      .then((j) => { setPassages(j.passages || []); setFromLessons(Boolean(j.fromLessons)); })
      .catch(() => setPassages([]));
  }, [activeChild?.id]);

  const passage = passages?.[idx % Math.max(1, passages.length)];

  const submit = useCallback(async (heard: string) => {
    if (!passage || !heard.trim()) return;
    const res = await fetch("/api/learn/ten-more", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "arabic-reading", title: passage.title, target: passage.text, heard }),
    }).catch(() => null);
    if (res?.ok) setResult(await res.json());
  }, [passage]);

  function listen() {
    const w = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang = "ar-EG"; rec.interimResults = false; rec.maxAlternatives = 1;
    rec.onresult = (e) => { const t = e.results[0]?.[0]?.transcript || ""; void submit(t); };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recRef.current = rec; setListening(true); setResult(null);
    try { rec.start(); } catch { setListening(false); }
  }

  if (passages === null) return <div className="max-w-2xl mx-auto h-64 rounded-3xl bg-[#F2EADB] animate-pulse" />;
  if (!passages.length || !passage) return (
    <div className="max-w-2xl mx-auto tactile-card rounded-3xl p-8 text-center space-y-3">
      <div className="font-extrabold text-xl">مفيش فقرات عربي لسه</div>
      <Link href="/" className="tactile-btn tactile-btn-teal inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold"><Home className="w-4 h-4" aria-hidden="true" /> مذاكرتي</Link>
    </div>
  );

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <section className="tactile-card rounded-3xl p-6 text-center space-y-2">
        <BookOpen className="w-10 h-10 text-[#B85C38] mx-auto" aria-hidden="true" />
        <h1 className="text-2xl sm:text-3xl font-extrabold flex flex-wrap items-center justify-center gap-2">
          قراءة جهرية بالعربي <NewBadge featureId="arabic-reading" />
        </h1>
        <p className="text-sm font-bold text-[#5C6370]">
          {fromLessons ? "فقرة من دروسك — اقرأها بصوت عالي وخد تصحيح للنطق" : "فقرات تدريبية مشكّلة لحد ما دروس العربي بتاعتك يبقى فيها فقرات — اقرأها بصوت عالي وخد تصحيح"}
        </p>
      </section>
      <section className="tactile-card rounded-3xl p-6 text-center space-y-4">
        <div className="text-xs font-extrabold text-[#B85C38]">{passage.title}</div>
        <p className="text-2xl sm:text-3xl font-extrabold leading-loose text-[#1F242B]" dir="rtl">{passage.text}</p>
        <div className="flex flex-wrap justify-center gap-3">
          <button type="button" onClick={() => void speakArabicAudio(passage.text)}
            className="tactile-btn px-5 py-3 rounded-2xl font-extrabold inline-flex items-center gap-2 bg-[#2457A7] text-white min-h-[48px]">
            <Volume2 className="w-5 h-5" aria-hidden="true" /> اسمعها الأول
          </button>
          {supported && (
            <button type="button" onClick={listen} disabled={listening}
              className="tactile-btn tactile-btn-teal px-5 py-3 rounded-2xl font-extrabold inline-flex items-center gap-2 disabled:opacity-60 min-h-[48px]">
              {listening ? <MicOff className="w-5 h-5" aria-hidden="true" /> : <Mic className="w-5 h-5" aria-hidden="true" />}
              {listening ? "بسمعك… اقرأ" : "اقرأها بصوتك"}
            </button>
          )}
          <button type="button" onClick={() => { setIdx(idx + 1); setResult(null); setTyped(""); }}
            className="px-5 py-3 rounded-2xl font-extrabold border-2 border-[#E4D9C8] bg-white min-h-[48px]">فقرة تانية ←</button>
        </div>
        {!supported && (
          <div className="rounded-2xl bg-[#FFF1D6] border border-[#E38B1F]/45 p-4 space-y-3 text-right">
            <div className="font-extrabold text-[#8A4B00]">المتصفح ده مش بيدعم التعرف على الصوت</div>
            <p className="text-sm font-bold text-[#5C6370] leading-relaxed">
              البديل: اسمع الفقرة من زرار السماعة، اقرأها بصوت عالي، وبعدين اكتب اللي قلته هنا عشان تقيّم نفسك كلمة كلمة.
              أو جرّب من Chrome عشان الميكروفون يشتغل.
            </p>
            <div className="flex gap-2">
              <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="اكتب اللي قلته"
                className="flex-1 rounded-2xl border-2 border-[#E4D9C8] p-3 font-bold min-w-0" />
              <button type="button" onClick={() => void submit(typed)} className="tactile-btn tactile-btn-teal px-4 rounded-2xl font-extrabold min-h-[48px]">قيّم</button>
            </div>
          </div>
        )}
        {result && (
          <div className="space-y-3" data-testid="arabic-reading-result">
            <div className="text-4xl font-extrabold text-[#146B5E]">{result.score}%</div>
            <div className="font-extrabold">{result.verdict}</div>
            <div className="flex flex-wrap justify-center gap-2" dir="rtl">
              {result.words.map((w, i) => (
                <span key={i} className={`px-3 py-1.5 rounded-xl font-extrabold ${w.ok ? "bg-[#146B5E]/12 text-[#146B5E]" : "bg-red-100 text-red-700"}`}>
                  {w.target}{!w.ok && w.heard ? ` ← سمعتها: ${w.heard}` : ""}
                </span>
              ))}
            </div>
            {result.tips.map((t, i) => <div key={i} className="text-sm font-bold text-[#5C6370]">{t}</div>)}
            <p className="text-[11px] font-bold text-[#5C6370] leading-relaxed">{result.tashkeelNote}</p>
          </div>
        )}
      </section>
    </div>
  );
}
export default function Page() { return <AppShell><Inner /></AppShell>; }
