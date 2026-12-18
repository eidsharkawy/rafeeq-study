"use client";
import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Home, Mic, MicOff, Volume2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AppProvider";
import { speakEnglish } from "@/lib/tts";

interface Item { word_id: string; word: string; meaning_ar: string; sentence: string; phonetic_ar: string }
interface Result { score: number; heard: string; words: Array<{ target: string; heard: string; ok: boolean }>; tips: string[]; verdict: string }

type Rec = { lang: string; interimResults: boolean; maxAlternatives: number; start(): void; stop(): void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null; onend: (() => void) | null };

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
  const [items, setItems] = useState<Item[] | null>(null);
  const [idx, setIdx] = useState(0);
  const [mode, setMode] = useState<"word" | "sentence">("word");
  const [listening, setListening] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const supported = useSyncExternalStore(subscribeNoop, getSpeechSupported, () => true);
  const [typed, setTyped] = useState("");
  const recRef = useRef<Rec | null>(null);

  useEffect(() => {
    fetch("/api/learn/pronunciation", { cache: "no-store" }).then((r) => r.json())
      .then((j) => setItems(j.items || [])).catch(() => setItems([]));
  }, [activeChild?.id]);

  const item = items?.[idx % Math.max(1, items.length)];
  const target = item ? (mode === "sentence" && item.sentence ? item.sentence : item.word) : "";

  const submit = useCallback(async (heard: string) => {
    if (!item) return;
    const res = await fetch("/api/learn/pronunciation", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ wordId: item.word_id, target, heard }),
    }).catch(() => null);
    if (res?.ok) setResult(await res.json());
  }, [item, target]);

  function listen() {
    const w = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang = "en-US"; rec.interimResults = false; rec.maxAlternatives = 1;
    rec.onresult = (e) => { const t = e.results[0]?.[0]?.transcript || ""; void submit(t); };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recRef.current = rec; setListening(true); setResult(null);
    try { rec.start(); } catch { setListening(false); }
  }

  if (items === null) return <div className="max-w-2xl mx-auto h-64 rounded-3xl bg-[#F2EADB] animate-pulse" />;
  if (!items.length) return (
    <div className="max-w-2xl mx-auto tactile-card rounded-3xl p-8 text-center space-y-3">
      <div className="font-extrabold text-xl">مفيش كلمات إنجليزي لسه</div>
      <p className="text-sm font-bold text-[#5C6370]">ذاكر كلمات جديدة الأول وارجع انطقها هنا</p>
      <Link href="/" className="tactile-btn tactile-btn-teal inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold"><Home className="w-4 h-4" /> مذاكرتي</Link>
    </div>
  );

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <section className="tactile-card rounded-3xl p-6 text-center space-y-3">
        <Mic className="w-10 h-10 text-[#C44A20] mx-auto" />
        <h1 className="text-2xl sm:text-3xl font-extrabold">تقييم نطق الإنجليزي</h1>
        <p className="text-sm font-bold text-[#5C6370]">اسمع الكلمة من كلماتك، قولها بصوتك، وخد تقييم وتصحيح</p>
        <div className="flex justify-center gap-2">
          {(["word", "sentence"] as const).map((m) => (
            <button key={m} type="button" onClick={() => { setMode(m); setResult(null); }}
              className={`px-4 py-2.5 min-h-[44px] rounded-2xl text-sm font-extrabold border-2 ${mode === m ? "bg-[#C44A20] border-[#C44A20] text-white" : "bg-white border-[#E4D9C8]"}`}>
              {m === "word" ? "كلمة" : "جملة"}
            </button>
          ))}
        </div>
      </section>
      <section className="tactile-card rounded-3xl p-6 text-center space-y-4">
        <div dir="ltr" className="text-3xl sm:text-4xl font-extrabold text-[#1F242B]">{target}</div>
        <div className="font-bold text-[#5C6370]">{item?.meaning_ar}{item?.phonetic_ar ? ` • ${item.phonetic_ar}` : ""}</div>
        <div className="flex flex-wrap justify-center gap-3">
          <button type="button" onClick={() => speakEnglish(target)} className="tactile-btn px-5 py-3 rounded-2xl font-extrabold inline-flex items-center gap-2 bg-[#2457A7] text-white">
            <Volume2 className="w-5 h-5" /> اسمعها
          </button>
          {supported ? (
            <button type="button" onClick={listen} disabled={listening}
              className="tactile-btn tactile-btn-teal px-5 py-3 rounded-2xl font-extrabold inline-flex items-center gap-2 disabled:opacity-60">
              {listening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
              {listening ? "بسمعك… اتكلم" : "قولها بصوتك"}
            </button>
          ) : null}
          <button type="button" onClick={() => { setIdx(idx + 1); setResult(null); setTyped(""); }}
            className="px-5 py-3 rounded-2xl font-extrabold border-2 border-[#E4D9C8] bg-white min-h-[48px]">كلمة تانية ←</button>
        </div>
        {!supported && (
          <div className="rounded-2xl bg-[#FFF1D6] border border-[#E38B1F]/45 p-4 space-y-3 text-right">
            <div className="font-extrabold text-[#8A4B00]">المتصفح ده مش بيدعم التعرف الصوتي 🎧</div>
            <p className="text-sm font-bold text-[#5C6370]">البديل: اسمع الكلمة، قولها بصوت عالي، وبعدين اكتب اللي قلته هنا عشان تقيّم نفسك. أو جرّب من Chrome عشان الميكروفون يشتغل. كمان تقدر تتمرن نطق من داخل درس الإنجليزي (وضع النطق) وهناك التقييم بيتم بالذكاء الاصطناعي لو الميكروفون مش متاح.</p>
            <div className="flex gap-2">
              <input dir="ltr" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="اكتب اللي قلته"
                className="flex-1 rounded-2xl border-2 border-[#E4D9C8] p-3 font-bold" />
              <button type="button" onClick={() => void submit(typed)} className="tactile-btn tactile-btn-teal px-4 rounded-2xl font-extrabold">قيّم</button>
            </div>
          </div>
        )}
        {result && (
          <div className="space-y-3" data-testid="pronunciation-result">
            <div className="text-4xl font-extrabold text-[#146B5E]">{result.score}%</div>
            <div className="font-extrabold">{result.verdict}</div>
            <div dir="ltr" className="flex flex-wrap justify-center gap-2">
              {result.words.map((w, i) => (
                <span key={i} className={`px-3 py-1.5 rounded-xl font-extrabold ${w.ok ? "bg-[#146B5E]/12 text-[#146B5E]" : "bg-red-100 text-red-700"}`}>
                  {w.target}{!w.ok && w.heard ? ` ← ${w.heard}` : ""}
                </span>
              ))}
            </div>
            {result.tips.map((t, i) => <div key={i} className="text-sm font-bold text-[#5C6370]">💡 {t}</div>)}
          </div>
        )}
      </section>
    </div>
  );
}
export default function Page() { return <AppShell><Inner /></AppShell>; }
