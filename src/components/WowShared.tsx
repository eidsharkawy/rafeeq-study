"use client";

import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { CheckCircle2, Volume2, XCircle } from "lucide-react";
import { NewBadge } from "./NewBadge";
import { RafiqFace } from "./learn/RafiqFace";
import { speakStorySequence, stopSpeaking } from "@/lib/tts";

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

/** Speak a long Arabic/English text or paragraphs sequentially in TTS-sized chunks, stoppable. */
export function useRafiqVoice() {
  const [speaking, setSpeaking] = useState(false);
  const [activeParagraph, setActiveParagraph] = useState<number | null>(null);
  const stopRef = useRef(false);
  const stop = useCallback(() => {
    stopRef.current = true;
    stopSpeaking();
    setSpeaking(false);
    setActiveParagraph(null);
  }, []);
  const speak = useCallback(async (input: string | readonly string[], lang: "ar" | "en" = "ar", kind?: "story") => {
    stopRef.current = false;
    setSpeaking(true);
    setActiveParagraph(0);
    const list = Array.isArray(input) ? input : [String(input)];
    await speakStorySequence(list, {
      lang,
      kind,
      onParagraphChange: setActiveParagraph,
      isCancelled: () => stopRef.current,
    }).catch(() => false);
    setActiveParagraph(null);
    setSpeaking(false);
  }, []);
  useEffect(() => () => { stopRef.current = true; stopSpeaking(); }, []);
  return { speaking, activeParagraph, speak, stop };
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
  // Browser capability is an external (window) value: null on the server
  // snapshot, the real support flag on the client.
  const supported = useSyncExternalStore<boolean | null>(
    () => () => {},
    () => {
      const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
      return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
    },
    () => null
  );
  const [listening, setListening] = useState(false);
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
    <section className="rafiq-wow-head tactile-card rounded-3xl p-4 sm:p-5">
      <div className="flex items-center gap-3">
        {/* Rafiq + accessories animate as one container (RafiqAvatar inside RafiqFace) */}
        <span className="shrink-0 rafiq-bob">
          <RafiqFace mood={mood} feedback={false} className="w-14 sm:w-16" />
        </span>
        <div className="flex-1 min-w-0">
          <h1 className="text-lg sm:text-2xl font-extrabold text-[#1F242B] flex flex-wrap items-center gap-2">
            <span className={`w-8 h-8 rounded-xl inline-flex items-center justify-center ${cls}`}>
              <Icon className="w-5 h-5" aria-hidden="true" />
            </span>
            {title} <NewBadge featureId={featureId} />
          </h1>
          <p className="text-[13px] font-bold text-[#5C6370] leading-relaxed mt-0.5">{sub}</p>
        </div>
      </div>
    </section>
  );
}

export function ChoiceQuestion({ prompt, options, onAnswer, disabled, meta }: {
  prompt: string; options: string[]; onAnswer: (opt: string) => void; disabled?: boolean; meta?: string;
}) {
  return (
    <div className="space-y-2 lg:space-y-3">
      {meta && <div className="text-xs font-extrabold text-[#5C6370]">{meta}</div>}
      <div className="rafiq-question-prompt font-extrabold text-lg sm:text-xl text-[#1F242B] leading-[1.65]">{prompt}</div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 lg:gap-2.5">
        {options.map((opt) => (
          <button key={opt} type="button" disabled={disabled} onClick={() => onAnswer(opt)}
            className="rafiq-question-option rounded-2xl border-2 border-[#E4D9C8] bg-white px-4 py-3 font-extrabold text-right min-h-[52px] hover:border-[#146B5E] disabled:opacity-50">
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
    <div className={`rounded-2xl p-3.5 font-bold space-y-1 ${correct ? "bg-[#146B5E]/10 text-[#146B5E]" : "bg-red-50 text-red-800"}`} role="status">
      <div className="font-extrabold flex items-center gap-2">
        {correct
          ? <><CheckCircle2 className="w-5 h-5" aria-hidden="true" /> صح يا بطل! 🎉</>
          : <><XCircle className="w-5 h-5" aria-hidden="true" /> مش دي… الإجابة الصح: {correctAnswer}</>}
      </div>
      {explanation ? <div className="text-sm">{explanation}</div> : null}
    </div>
  );
}
