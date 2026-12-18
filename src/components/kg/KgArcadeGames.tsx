"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Volume2 } from "lucide-react";
import { speakArabic, speakEnglishKg } from "@/lib/kg-audio";
import type { KgListenTapRound, KgPictureQuizRound } from "@/lib/kg-engine";
import { playFeedbackSound } from "@/lib/tts";
import { KgIllustration } from "./KgIllustration";
import { RafiqFace } from "../learn/RafiqFace";

export type KgArcadeKind = "balloon" | "race";

interface ArcadeRound {
  id: string;
  prompt: string;
  speakText: string;
  speakLang: "ar" | "en";
  answerId: string;
  options: KgListenTapRound["options"];
}

const BALLOON_COLORS = ["#C44A20", "#2457A7", "#146B5E", "#E6A817", "#7A4FB5", "#C93B3B"];

/**
 * KG arcade games built from the unit's own listen/picture rounds, so every
 * unit gets them with its real words: balloon pop (tap the balloon you hear)
 * and Rafiq race (correct answers move Rafiq toward the finish). Every word
 * is spoken aloud (Phonon Arabic / English voice) and every answer feeds
 * the villain chase via onAnswer.
 */
export function KgArcadeGames({
  kind,
  listenRounds,
  pictureRounds,
  soundMuted,
  ttsAccent,
  onNoArabicVoice,
  onAnswer,
  onComplete,
}: {
  kind: KgArcadeKind;
  listenRounds: KgListenTapRound[];
  pictureRounds: KgPictureQuizRound[];
  soundMuted: boolean;
  ttsAccent: "en-US" | "en-GB";
  onNoArabicVoice: () => void;
  onAnswer: (correct: boolean) => void;
  onComplete: (mistakes: number) => void;
}) {
  const rounds = useMemo<ArcadeRound[]>(() => {
    const fromListen = listenRounds.map((r) => ({
      id: r.id,
      prompt: r.prompt,
      speakText: r.speakText,
      speakLang: r.speakLang,
      answerId: r.answerId,
      options: r.options,
    }));
    if (fromListen.length >= 3) return fromListen.slice(0, 8);
    return pictureRounds
      .map((r) => ({
        id: r.id,
        prompt: r.prompt,
        speakText: r.speakText,
        speakLang: r.speakLang,
        answerId: r.answerId,
        options: r.options,
      }))
      .slice(0, 8);
  }, [listenRounds, pictureRounds]);

  const [index, setIndex] = useState(0);
  const [mistakes, setMistakes] = useState(0);
  const [solved, setSolved] = useState(false);
  const [shakingId, setShakingId] = useState<string | null>(null);
  const [poppedId, setPoppedId] = useState<string | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const current = rounds[index];

  const speak = useCallback(
    (text: string, lang: "ar" | "en") => {
      if (soundMuted || !text) return;
      setSpeaking(true);
      if (lang === "en") {
        speakEnglishKg(text, { accent: ttsAccent, slow: true, enabled: !soundMuted, onEnd: () => setSpeaking(false) });
      } else {
        void speakArabic(text, { enabled: !soundMuted, onEnd: () => setSpeaking(false) }).then((res) => {
          if (res.noArabicVoice) {
            setSpeaking(false);
            onNoArabicVoice();
          }
        });
      }
    },
    [soundMuted, ttsAccent, onNoArabicVoice]
  );

  const currentId = current?.id;
  const [prevCurrentId, setPrevCurrentId] = useState(currentId);
  if (prevCurrentId !== currentId) {
    setPrevCurrentId(currentId);
    setSolved(false);
    setShakingId(null);
    setPoppedId(null);
  }

  // النطق مرة واحدة لكل جولة: حارس بآخر معرّف منطوق يمنع التكرار لو
  // اتغيرت هوية speak (كتم/لهجة) من غير ما تتغير الجولة نفسها.
  const spokenForRef = React.useRef<string | null>(null);
  useEffect(() => {
    if (!current) return;
    const id = current.id;
    const t = setTimeout(() => {
      if (spokenForRef.current === id) return;
      spokenForRef.current = id;
      speak(current.speakText, current.speakLang);
    }, 0);
    return () => clearTimeout(t);
  }, [current, speak]);

  if (!current) {
    return (
      <p className="text-center font-extrabold text-[#5C6370] py-8">
        اللعبة دي محتاجة كلمات أكتر في الوحدة دي 🎈
      </p>
    );
  }

  const choose = (optId: string, label: string) => {
    if (solved) return;
    if (optId === current.answerId) {
      onAnswer(true);
      setSolved(true);
      setPoppedId(optId);
      playFeedbackSound("correct", !soundMuted);
      speak(label || current.speakText, current.speakLang);
      setTimeout(() => {
        if (index + 1 >= rounds.length) onComplete(mistakes);
        else setIndex((i) => i + 1);
      }, 900);
    } else {
      onAnswer(false);
      playFeedbackSound("wrong", !soundMuted);
      setMistakes((m) => m + 1);
      setShakingId(optId);
      setTimeout(() => setShakingId(null), 450);
    }
  };

  const progress = rounds.length ? (index + (solved ? 1 : 0)) / rounds.length : 0;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <RafiqFace mood={solved ? "happy" : shakingId ? "sad" : "thinking"} className="rafiq-kg-face w-14 shrink-0 sm:w-16" />
        <p className="flex-1 text-base sm:text-lg font-extrabold text-[#1F242B]">
          {kind === "balloon" ? "🎈 اسمع الكلمة وفرقع البالونة الصح!" : "🏁 جاوب صح عشان رفيق يسبق ويوصل لخط النهاية!"}
        </p>
        <button
          type="button"
          onClick={() => speak(current.speakText, current.speakLang)}
          aria-label="اسمع الكلمة"
          className="tactile-btn tactile-btn-teal min-h-[48px] min-w-[48px] rounded-2xl inline-flex items-center justify-center cursor-pointer shrink-0"
        >
          <Volume2 className={`w-6 h-6 ${speaking ? "animate-pulse" : ""}`} aria-hidden="true" />
        </button>
        <span className="px-3 py-1 rounded-full bg-[#F2EADB] text-xs font-extrabold text-[#5C6370] shrink-0">
          {index + 1} / {rounds.length}
        </span>
      </div>

      {kind === "race" && (
        <div className="relative h-16 rounded-3xl bg-[#F2EADB] border-2 border-[#E4D9C8] overflow-hidden" aria-hidden="true">
          <div className="absolute inset-y-0 end-2 flex items-center text-3xl">🏁</div>
          <div
            className="absolute top-1/2 -translate-y-1/2 text-4xl transition-all duration-700"
            style={{ insetInlineStart: `calc(${Math.min(88, progress * 88)}% )` }}
          >
            🐭
          </div>
          <div className="absolute bottom-1 inset-x-3 h-1.5 rounded-full bg-[#E4D9C8]">
            <div className="h-full rounded-full bg-[#146B5E] transition-all duration-700" style={{ width: `${progress * 100}%` }} />
          </div>
        </div>
      )}

      <div className={`grid gap-3 ${current.options.length <= 4 ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-3"}`}>
        {current.options.map((opt, i) => {
          const isPopped = poppedId === opt.id;
          const color = BALLOON_COLORS[i % BALLOON_COLORS.length];
          if (kind === "balloon") {
            return (
              <button
                key={opt.id}
                type="button"
                disabled={solved}
                onClick={() => choose(opt.id, opt.label)}
                aria-label={opt.label}
                className={`relative min-h-[132px] cursor-pointer transition-all ${shakingId === opt.id ? "animate-shake" : ""} ${isPopped ? "scale-125 opacity-0" : "hover:scale-[1.03]"}`}
              >
                <span
                  className="mx-auto flex h-[104px] w-[104px] flex-col items-center justify-center gap-0.5 rounded-[50%] border-4 border-white/70 shadow-lg"
                  style={{ background: `radial-gradient(circle at 35% 30%, ${color}CC, ${color})` }}
                >
                  {opt.emoji && <span className="text-2xl leading-none">{opt.emoji}</span>}
                  <span className="px-2 text-center text-base font-extrabold leading-tight text-white" dir={opt.dir || "rtl"}>
                    {opt.label}
                  </span>
                </span>
                <span className="mx-auto block h-6 w-0.5 bg-[#5C6370]/50" aria-hidden="true" />
              </button>
            );
          }
          return (
            <button
              key={opt.id}
              type="button"
              disabled={solved}
              onClick={() => choose(opt.id, opt.label)}
              className={`tactile-card min-h-[104px] rounded-3xl p-3 flex flex-col items-center justify-center gap-1 cursor-pointer transition-all ${
                solved && opt.id === current.answerId
                  ? "ring-4 ring-[#146B5E] bg-[#146B5E]/12"
                  : "bg-[#FFFDF9] hover:border-[#2457A7]"
              } ${shakingId === opt.id ? "animate-shake" : ""}`}
            >
              {(opt.picture || opt.emoji) && (
                <KgIllustration picture={opt.picture} word={opt.label} label={opt.label} emoji={opt.emoji} size="md" />
              )}
              <span className="text-lg font-extrabold text-[#1F242B]" dir={opt.dir || "rtl"}>
                {opt.label}
              </span>
              {opt.sublabel && <span className="text-xs font-bold text-[#5C6370]">{opt.sublabel}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
