"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, Volume2, XCircle } from "lucide-react";
import { NewBadge } from "./NewBadge";
import { RafiqFace } from "./learn/RafiqFace";
import { speakArabicAudio, stopSpeaking } from "@/lib/tts";
import { speechChunks } from "@/lib/wow-core";

export async function wowGet(view: string, extra = "") {
  const r = await fetch(`/api/learn/wow?view=${view}${extra}`, { cache: "no-store" }).catch(() => null);
  return r?.ok ? r.json().catch(() => null) : null;
}
export async function wowPost(body: Record<string, unknown>) {
  const r = await fetch("/api/learn/wow", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  }).catch(() => null);
  const j = await r?.json().catch(() => null);
  return { ok: Boolean(r?.ok), json: j };
}

/** Speak a long Arabic text in TTS-sized chunks, stoppable. */
export function useRafiqVoice() {
  const [speaking, setSpeaking] = useState(false);
  const stopRef = useRef(false);
  const stop = useCallback(() => { stopRef.current = true; stopSpeaking(); setSpeaking(false); }, []);
  const speak = useCallback(async (text: string) => {
    stopRef.current = false;
    setSpeaking(true);
    for (const chunk of speechChunks(text)) {
      if (stopRef.current) break;
      await speakArabicAudio(chunk).catch(() => {});
    }
    setSpeaking(false);
  }, []);
  useEffect(() => () => { stopRef.current = true; stopSpeaking(); }, []);
  return { speaking, speak, stop };
}

export function SpeakButton({ text, label = "اسمعها بصوت رفيق", className = "" }: { text: string; label?: string; className?: string }) {
  const { speaking, speak, stop } = useRafiqVoice();
  return (
    <button type="button" onClick={() => (speaking ? stop() : void speak(text))}
      className={`tactile-btn tactile-btn-teal px-5 py-2.5 rounded-xl font-extrabold inline-flex items-center gap-2 min-h-[44px] ${className}`}>
      <Volume2 className="w-4 h-4" aria-hidden="true" />
      {speaking ? "وقف الصوت" : label}
    </button>
  );
}

interface Rec {
  lang: string; interimResults: boolean; maxAlternatives: number;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null; onend: (() => void) | null;
  start: () => void; stop: () => void;
}
/** Browser speech recognition (Arabic), same approach as pronunciation/reading. */
export function useSpeechRecognition(lang = "ar-EG") {
  const [supported, setSupported] = useState<boolean | null>(null);
  const [listening, setListening] = useState(false);
  useEffect(() => {
    const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
    setSupported(Boolean(w.SpeechRecognition || w.webkitSpeechRecognition));
  }, []);
  const listen = useCallback((onText: (text: string) => void, onFail?: () => void) => {
    const w = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) { onFail?.(); return; }
    const rec = new Ctor();
    rec.lang = lang; rec.interimResults = false; rec.maxAlternatives = 1;
    setListening(true);
    rec.onresult = (e) => {
      const text = e.results?.[0]?.[0]?.transcript || "";
      if (text) onText(text);
    };
    rec.onerror = () => { setListening(false); onFail?.(); };
    rec.onend = () => setListening(false);
    try { rec.start(); } catch { setListening(false); onFail?.(); }
  }, [lang]);
  return { supported, listening, listen };
}

export function WowHeader({ Icon, cls, title, sub, featureId, mood = "happy" }: {
  Icon: typeof Volume2; cls: string; title: string; sub: string; featureId: string;
  mood?: "happy" | "thinking" | "sad";
}) {
  return (
    <section className="tactile-card rounded-3xl p-5 sm:p-6">
      <div className="flex items-center gap-3">
        {/* Rafiq + accessories animate as one container (RafiqAvatar inside RafiqFace) */}
        <span className="shrink-0 rafiq-bob">
          <RafiqFace mood={mood} feedback={false} className="w-16 sm:w-20" />
        </span>
        <div className="flex-1 min-w-0">
          <h1 className="text-xl sm:text-3xl font-extrabold text-[#1F242B] flex flex-wrap items-center gap-2">
            <span className={`w-9 h-9 rounded-2xl inline-flex items-center justify-center ${cls}`}>
              <Icon className="w-5 h-5" aria-hidden="true" />
            </span>
            {title} <NewBadge featureId={featureId} />
          </h1>
          <p className="text-sm font-bold text-[#5C6370] leading-relaxed mt-1">{sub}</p>
        </div>
      </div>
    </section>
  );
}

export function ChoiceQuestion({ prompt, options, onAnswer, disabled, meta }: {
  prompt: string; options: string[]; onAnswer: (opt: string) => void; disabled?: boolean; meta?: string;
}) {
  return (
    <div className="space-y-3">
      {meta && <div className="text-xs font-extrabold text-[#5C6370]">{meta}</div>}
      <div className="font-extrabold text-lg sm:text-xl text-[#1F242B] leading-relaxed">{prompt}</div>
      <div className="grid gap-2">
        {options.map((opt) => (
          <button key={opt} type="button" disabled={disabled} onClick={() => onAnswer(opt)}
            className="rounded-2xl border-2 border-[#E4D9C8] bg-white p-4 font-extrabold text-right min-h-[52px] hover:border-[#146B5E] disabled:opacity-50">
            {opt}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Feedback({ correct, correctAnswer, explanation }: {
  correct: boolean; correctAnswer?: string | null; explanation?: string;
}) {
  return (
    <div className={`rounded-2xl p-4 font-bold space-y-1 ${correct ? "bg-[#146B5E]/10 text-[#146B5E]" : "bg-red-50 text-red-800"}`} role="status">
      <div className="font-extrabold flex items-center gap-2">
        {correct
          ? <><CheckCircle2 className="w-5 h-5" aria-hidden="true" /> صح يا بطل! 🎉</>
          : <><XCircle className="w-5 h-5" aria-hidden="true" /> مش دي… الإجابة الصح: {correctAnswer}</>}
      </div>
      {explanation ? <div className="text-sm">{explanation}</div> : null}
    </div>
  );
}
