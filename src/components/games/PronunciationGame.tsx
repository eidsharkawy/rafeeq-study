"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Mic, Play, Square, Star, Turtle, Volume2 } from "lucide-react";
import { playFeedbackSound, speakEnglish } from "@/lib/tts";
import { similarity } from "@/lib/text-match";
import type { VocabWord } from "@/lib/types";
import { useApp } from "../AppProvider";
import { GameCompleteScreen } from "./GameCompleteScreen";
import { ReportButton } from "@/components/ReportButton";
import { RafiqFace } from "../learn/RafiqFace";

// Minimal typings for the (prefixed) Web Speech API.
interface SpeechAlt {
  transcript: string;
  confidence: number;
}
interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<SpeechAlt>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}
type SpeechCtor = new () => SpeechRecognitionLike;

function getSpeechCtor(): SpeechCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: SpeechCtor; webkitSpeechRecognition?: SpeechCtor };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function pickRecorderMime(): string {
  if (typeof MediaRecorder === "undefined") return "";
  for (const t of ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"]) {
    if (MediaRecorder.isTypeSupported?.(t)) return t;
  }
  return "";
}

const RECORD_MS = 4000;

type Phase = "idle" | "recording" | "scoring" | "done" | "error";

interface Attempt {
  stars: number;
  heard: string;
  tip?: string;
}

function starsFromSimilarity(sim: number): number {
  return sim >= 0.9 ? 3 : sim >= 0.7 ? 2 : sim >= 0.5 ? 1 : 0;
}
function starsFromAiScore(score: number): number {
  return score >= 85 ? 3 : score >= 65 ? 2 : score >= 45 ? 1 : 0;
}

/** Say-the-word practice: record with MediaRecorder, score via SpeechRecognition (or Gemini fallback). */
export function PronunciationGame({
  words,
  folderId,
  backHref,
}: {
  words: VocabWord[];
  folderId: string | null;
  backHref: string;
}) {
  const { settings, soundMuted, refreshState } = useApp();
  const [deck, setDeck] = useState<VocabWord[]>(() =>
    words.filter((w) => /^[a-zA-Z\s'’-]+$/.test(w.word.trim()) && w.word.trim().split(/\s+/).length <= 4)
  );
  const [index, setIndex] = useState(0);
  const [phase, setPhase] = useState<Phase>("idle");
  const [message, setMessage] = useState("");
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [score, setScore] = useState(0);
  const [wrongWords, setWrongWords] = useState<VocabWord[]>([]);
  const [finished, setFinished] = useState(false);
  const [starsEarned, setStarsEarned] = useState(0);
  const [startedAt] = useState(() => Date.now());
  const [supported, setSupported] = useState({ speech: false, recorder: false, checked: false });

  const recorderRef = useRef<MediaRecorder | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const scoredRef = useRef<Set<string>>(new Set());

  const usableDeck = deck.length > 0 ? deck : words;
  const current = usableDeck[index];

  useEffect(() => {
    setSupported({
      speech: Boolean(getSpeechCtor()),
      recorder: typeof MediaRecorder !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia),
      checked: true,
    });
  }, []);

  const cleanup = useCallback(() => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = null;
    try {
      recognitionRef.current?.abort();
    } catch {}
    recognitionRef.current = null;
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      try {
        recorderRef.current.stop();
      } catch {}
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  useEffect(() => () => cleanup(), [cleanup]);

  useEffect(() => {
    if (recordedUrl) return () => URL.revokeObjectURL(recordedUrl);
  }, [recordedUrl]);

  useEffect(() => {
    if (!finished && current) speakEnglish(current.word, { accent: settings.ttsAccent });
  }, [index, current, finished, settings.ttsAccent]);

  const finishAttempt = useCallback(
    (result: Attempt) => {
      if (!current) return;
      setAttempt(result);
      setPhase("done");
      playFeedbackSound(result.stars >= 2 ? "correct" : "wrong", !soundMuted);
      // Only the first scored try per word counts for spaced repetition / score.
      if (!scoredRef.current.has(current.id)) {
        scoredRef.current.add(current.id);
        const ok = result.stars >= 2;
        if (ok) setScore((s) => s + 1);
        else setWrongWords((prev) => [...prev, current]);
        fetch(`/api/words/${current.id}/progress`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ correct: ok, mode: "pronunciation" }),
        }).catch(() => {});
      }
    },
    [current, soundMuted]
  );

  const scoreWithServer = useCallback(
    async (blob: Blob) => {
      if (!current) return;
      setPhase("scoring");
      try {
        const res = await fetch(`/api/pronunciation/score?wordId=${encodeURIComponent(current.id)}`, {
          method: "POST",
          headers: { "Content-Type": (blob.type || "audio/webm").split(";")[0] },
          body: blob,
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "تعذر التقييم");
        finishAttempt({ stars: starsFromAiScore(Number(json.score) || 0), heard: json.heard || "", tip: json.tip_ar });
      } catch (err) {
        setPhase("error");
        setMessage(
          err instanceof Error && err.message
            ? `${err.message}. جرّب متصفح Chrome عشان التقييم يشتغل على الجهاز.`
            : "تعذر تقييم النطق"
        );
      }
    },
    [current, finishAttempt]
  );

  const startRecording = async () => {
    if (!current || phase === "recording" || phase === "scoring") return;
    cleanup();
    setAttempt(null);
    setMessage("");
    setRecordedUrl(null);

    const SpeechCtor = getSpeechCtor();
    let gotSpeechResult = false;
    let speechFailed = !SpeechCtor;
    let recordedBlob: Blob | null = null;
    let recorderDone = !supported.recorder;

    const maybeFallback = () => {
      // Use the server (Gemini) only when on-device recognition is unavailable or broke.
      if (gotSpeechResult || !speechFailed || !recorderDone) return;
      if (recordedBlob && recordedBlob.size > 0) void scoreWithServer(recordedBlob);
      else {
        setPhase("error");
        setMessage("مقدرناش نسمع التسجيل. اسمح للمتصفح باستخدام الميكروفون وجرب تاني.");
      }
    };

    try {
      if (supported.recorder) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        streamRef.current = stream;
        const mime = pickRecorderMime();
        const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
        const chunks: BlobPart[] = [];
        recorder.ondataavailable = (e) => {
          if (e.data.size > 0) chunks.push(e.data);
        };
        recorder.onstop = () => {
          stream.getTracks().forEach((t) => t.stop());
          recordedBlob = new Blob(chunks, { type: recorder.mimeType || mime || "audio/webm" });
          if (recordedBlob.size > 0) setRecordedUrl(URL.createObjectURL(recordedBlob));
          recorderDone = true;
          maybeFallback();
        };
        recorderRef.current = recorder;
        recorder.start();
      }
    } catch {
      setPhase("error");
      setMessage("محتاجين إذن الميكروفون عشان نسمعك 🎤");
      return;
    }

    if (SpeechCtor) {
      try {
        const rec = new SpeechCtor();
        rec.lang = "en-US";
        rec.interimResults = false;
        rec.maxAlternatives = 5;
        rec.continuous = false;
        rec.onresult = (e) => {
          const alts: SpeechAlt[] = [];
          const first = e.results[0];
          for (let i = 0; i < (first?.length || 0); i++) alts.push(first[i]);
          if (alts.length === 0) return;
          let best = alts[0];
          let bestSim = -1;
          for (const a of alts) {
            const sim = similarity(a.transcript, current.word);
            if (sim > bestSim) {
              bestSim = sim;
              best = a;
            }
          }
          gotSpeechResult = true;
          finishAttempt({ stars: starsFromSimilarity(bestSim), heard: best.transcript });
          if (recorderRef.current?.state === "recording") recorderRef.current.stop();
        };
        rec.onerror = (e) => {
          if (e.error === "no-speech" || e.error === "aborted") {
            if (!gotSpeechResult) {
              setPhase("error");
              setMessage("مسمعتش صوتك 🙉 اضغط على الميكروفون وقول الكلمة بصوت واضح.");
            }
            gotSpeechResult = true; // don't fall back to the server for silence
            return;
          }
          speechFailed = true;
          maybeFallback();
        };
        rec.onend = () => {
          if (recorderRef.current?.state === "recording") recorderRef.current.stop();
          if (!gotSpeechResult && !speechFailed) {
            gotSpeechResult = true;
            setPhase("error");
            setMessage("مسمعتش صوتك 🙉 اضغط على الميكروفون وقول الكلمة بصوت واضح.");
          }
        };
        recognitionRef.current = rec;
        rec.start();
      } catch {
        speechFailed = true;
      }
    }

    setPhase("recording");
    timerRef.current = window.setTimeout(() => {
      try {
        recognitionRef.current?.stop();
      } catch {}
      if (recorderRef.current?.state === "recording") recorderRef.current.stop();
    }, RECORD_MS);
  };

  const stopRecording = () => {
    try {
      recognitionRef.current?.stop();
    } catch {}
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
  };

  const handleNext = async () => {
    cleanup();
    if (index + 1 >= usableDeck.length) {
      setFinished(true);
      playFeedbackSound("complete", !soundMuted);
      const res = await fetch("/api/practice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          folder_id: folderId,
          mode: "pronounce",
          score,
          total: scoredRef.current.size,
          duration_sec: Math.round((Date.now() - startedAt) / 1000),
        }),
      }).catch(() => null);
      if (res?.ok) {
        const data = await res.json();
        setStarsEarned(Number(data.stars_earned || 5));
        refreshState();
      }
    } else {
      setAttempt(null);
      setRecordedUrl(null);
      setMessage("");
      setPhase("idle");
      setIndex((i) => i + 1);
    }
  };

  const restart = (list: VocabWord[]) => {
    cleanup();
    scoredRef.current = new Set();
    setDeck(list);
    setIndex(0);
    setAttempt(null);
    setRecordedUrl(null);
    setMessage("");
    setPhase("idle");
    setScore(0);
    setWrongWords([]);
    setFinished(false);
  };

  if (finished) {
    return (
      <GameCompleteScreen
        score={score}
        total={scoredRef.current.size}
        starsEarned={starsEarned}
        backHref={backHref}
        wrongCount={wrongWords.length}
        onRetryWrong={() => restart(wrongWords)}
        onRetryAll={() => restart(words)}
      />
    );
  }

  if (!current) return null;

  if (supported.checked && !supported.speech && !supported.recorder) {
    return (
      <div className="max-w-xl mx-auto tactile-card rounded-3xl p-8 text-center space-y-3">
        <Mic className="w-10 h-10 text-[#5C6370] mx-auto" />
        <div className="font-bold text-lg text-[#1F242B]">المتصفح ده مش بيدعم تسجيل الصوت</div>
        <p className="text-sm text-[#5C6370]">جرّب Google Chrome على الموبايل أو الكمبيوتر.</p>
      </div>
    );
  }

  return (
    <div className="rafiq-qfit max-w-2xl mx-auto">
      <div className="flex items-center justify-between text-xs font-bold text-[#5C6370]">
        <span>الكلمة {index + 1} من {usableDeck.length}</span>
        <span className="inline-flex items-center gap-2"><span>نطق صحيح: {score}</span><ReportButton itemType="word" itemId={current.id} /></span>
      </div>

      <div className="rafiq-q-scroll space-y-3">
      <div className="tactile-card rounded-3xl p-4 sm:p-5 text-center space-y-2">
        <div className="flex items-center justify-center gap-3"><RafiqFace mood={!attempt ? "thinking" : attempt.stars >= 2 ? "happy" : "sad"} className="w-12 shrink-0 sm:w-14" /><span className="text-4xl select-none">{current.emoji || "🗣️"}</span></div>
        <div className="font-english text-4xl sm:text-5xl font-extrabold text-[#1F242B]" dir="ltr">
          {current.word}
        </div>
        <div className="text-base font-bold text-[#5C6370]">{current.meaning_ar}</div>
        {current.phonetic_ar && <div className="text-xs font-bold text-[#146B5E]">تنطق: {current.phonetic_ar}</div>}
        <div className="flex items-center justify-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => speakEnglish(current.word, { accent: settings.ttsAccent })}
            className="tactile-btn tactile-btn-soft px-4 py-2 min-h-[44px] rounded-xl text-xs font-bold text-[#2457A7] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Volume2 className="w-4 h-4" />
            <span>اسمع الأول</span>
          </button>
          <button
            type="button"
            onClick={() => speakEnglish(current.word, { slow: true, accent: settings.ttsAccent })}
            className="tactile-btn tactile-btn-soft px-3 py-2 min-h-[44px] rounded-xl text-xs font-bold text-[#5C6370] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Turtle className="w-4 h-4" />
            <span>ببطء</span>
          </button>
        </div>
      </div>

      <div className="flex flex-col items-center gap-3">
        {phase === "recording" ? (
          <button
            type="button"
            onClick={stopRecording}
            className="w-24 h-24 rounded-full bg-[#C93B3B] text-[#FFFDF9] flex items-center justify-center animate-pulse shadow-lg cursor-pointer"
            aria-label="إيقاف"
          >
            <Square className="w-9 h-9" />
          </button>
        ) : (
          <button
            type="button"
            onClick={startRecording}
            disabled={phase === "scoring"}
            className="tactile-btn tactile-btn-primary w-24 h-24 rounded-full flex items-center justify-center disabled:opacity-50 cursor-pointer"
            aria-label="سجّل"
          >
            <Mic className="w-10 h-10" />
          </button>
        )}
        <div className="text-sm font-bold text-[#5C6370]">
          {phase === "recording"
            ? "بنسمعك... قول الكلمة دلوقتي 🎤"
            : phase === "scoring"
              ? "بنقيّم نطقك..."
              : phase === "done"
                ? "جرّب تاني لو عايز نجوم أكتر"
                : "اضغط على الميكروفون وقول الكلمة"}
        </div>
      </div>

      {message && phase === "error" && (
        <div className="text-center text-sm font-bold text-[#C93B3B]">{message}</div>
      )}

      {attempt && (
        <div
          className={`tactile-card rounded-2xl p-4 text-center space-y-2 ${
            attempt.stars >= 2 ? "border-[#146B5E] bg-[#146B5E]/8" : "border-[#E6A817] bg-[#E6A817]/8"
          }`}
        >
          <div className="flex justify-center gap-1">
            {[1, 2, 3].map((n) => (
              <Star
                key={n}
                className={`w-9 h-9 ${n <= attempt.stars ? "fill-[#E6A817] text-[#E6A817]" : "text-[#D1C3AE]"}`}
              />
            ))}
          </div>
          <div className="font-extrabold text-[#1F242B]">
            {attempt.stars === 3 ? "نطق ممتاز! 🌟" : attempt.stars === 2 ? "حلو جداً! 👏" : attempt.stars === 1 ? "قربت! جرب تاني" : "يلا نجرب تاني 💪"}
          </div>
          {attempt.heard && (
            <div className="text-xs text-[#5C6370]">
              سمعنا: <span className="font-english font-bold" dir="ltr">{attempt.heard}</span>
            </div>
          )}
          {attempt.tip && <div className="text-xs font-bold text-[#146B5E]">{attempt.tip}</div>}
        </div>
      )}

      </div>
      <div className="rafiq-next-bar flex flex-wrap items-center justify-between gap-3 pt-1">
        {recordedUrl ? (
          <button
            type="button"
            onClick={() => {
              const a = new Audio(recordedUrl);
              void a.play().catch(() => {});
            }}
            className="tactile-btn tactile-btn-soft px-4 py-2.5 rounded-xl text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Play className="w-4 h-4" />
            <span>اسمع صوتك</span>
          </button>
        ) : (
          <span />
        )}
        <button
          type="button"
          onClick={handleNext}
          disabled={phase === "recording" || phase === "scoring"}
          className="tactile-btn tactile-btn-primary px-6 py-3 rounded-2xl text-sm sm:text-base font-bold inline-flex items-center gap-2 disabled:opacity-45 cursor-pointer"
        >
          <span>
            {index + 1 >= usableDeck.length ? "عرض النتيجة" : attempt ? "التالي" : "تخطي"}
          </span>
          <ArrowLeft className="w-4 h-4" />
        </button>
      </div>
      <p className="text-[11px] text-center text-[#5C6370]">
        التسجيل بيفضل على جهازك ومش بيتحفظ على السيرفر.
      </p>
    </div>
  );
}
