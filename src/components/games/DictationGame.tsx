"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Lightbulb, Turtle, Volume2 } from "lucide-react";
import { playFeedbackSound, speakArabicAudio, speakEnglish } from "@/lib/tts";
import {
  buildDictationDeck,
  checkDictation,
  dictationLetterDiff,
  normalizeArabicDictation,
  type DictationItem,
  type DictationLang,
} from "@/lib/dictation-core";
import { normalizeAnswer } from "@/lib/text-match";
import type { VocabWord } from "@/lib/types";
import { useApp } from "../AppProvider";
import { GameCompleteScreen } from "./GameCompleteScreen";
import { ReportButton } from "@/components/ReportButton";
import { RafiqFace } from "../learn/RafiqFace";
import { BattleProvider } from "../learn/BattleArena";
import { MistakeExplanation } from "../learn/MistakeExplanation";

/**
 * Dictation: hear the word, type it, get instant feedback.
 * English was the original mode (folder/weak-words play). It now also
 * dictates Arabic — the target is the word's cleaned Arabic meaning (or
 * the word itself for Arabic-subject words) spoken with the Arabic TTS —
 * and a mixed deck alternating both. Callers may pass a ready `items`
 * deck (from /api/learn/dictation) plus `onAnswer` for server-checked
 * progress; without them the classic word-progress POST is used.
 */
export function DictationGame({
  words,
  folderId,
  backHref,
  lang = "en",
  items,
  onAnswer,
}: {
  words: VocabWord[];
  folderId: string | null;
  backHref: string;
  lang?: DictationLang;
  items?: DictationItem[];
  onAnswer?: (item: DictationItem, correct: boolean, typed: string) => void;
}) {
  const { settings, soundMuted, refreshState } = useApp();
  const buildDeck = useCallback(
    () => items ?? buildDictationDeck(words, lang, Math.max(words.length, 1)),
    [items, words, lang]
  );
  const [deck, setDeck] = useState<DictationItem[]>(buildDeck);
  const [index, setIndex] = useState(0);
  const [typed, setTyped] = useState("");
  const [checked, setChecked] = useState<"idle" | "correct" | "wrong">("idle");
  const [hintLevel, setHintLevel] = useState(0);
  const [score, setScore] = useState(0);
  const [wrongItems, setWrongItems] = useState<DictationItem[]>([]);
  const [finished, setFinished] = useState(false);
  const [starsEarned, setStarsEarned] = useState(0);
  const [seed, setSeed] = useState(0);
  const [startedAt] = useState(() => Date.now());
  const inputRef = useRef<HTMLInputElement>(null);

  const current = deck[index];

  const speak = useCallback(
    (item: DictationItem, slow = false) => {
      if (item.lang === "en") {
        speakEnglish(item.speak_text, { slow, accent: settings.ttsAccent });
        return;
      }
      void speakArabicAudio(item.speak_text, { slow }).then((r) => {
        if (r.spoken || r.cancelled) return;
        // Server Arabic TTS unavailable: fall back to a device Arabic voice.
        try {
          const synth = window.speechSynthesis;
          if (!synth) return;
          synth.cancel();
          const utter = new SpeechSynthesisUtterance(item.speak_text);
          utter.lang = "ar-EG";
          utter.rate = slow ? 0.65 : 0.9;
          const voice = synth.getVoices().find((v) => v.lang.toLowerCase().startsWith("ar"));
          if (voice) utter.voice = voice;
          synth.speak(utter);
        } catch {
          /* no voice at all: hint still lets the child play */
        }
      });
    },
    [settings.ttsAccent]
  );

  useEffect(() => {
    if (!finished && current) {
      speak(current);
      inputRef.current?.focus();
    }
  }, [index, current, finished, speak]);

  const handleCheck = () => {
    if (!current || checked !== "idle" || !typed.trim()) return;
    const result = checkDictation(typed, current.target, current.lang);
    setChecked(result.correct ? "correct" : "wrong");
    playFeedbackSound(result.correct ? "correct" : "wrong", !soundMuted);
    if (result.correct) setScore((s) => s + 1);
    else {
      setWrongItems((prev) => [...prev, current]);
      speak(current, true);
    }
    if (onAnswer) {
      onAnswer(current, result.correct, typed);
    } else {
      fetch(`/api/words/${current.word_id}/progress`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          correct: result.correct,
          mode: current.lang === "ar" ? "dictation-ar" : "dictation",
        }),
      }).catch(() => {});
    }
  };

  const handleNext = async () => {
    if (index + 1 >= deck.length) {
      setFinished(true);
      playFeedbackSound("complete", !soundMuted);
      const res = await fetch("/api/practice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          folder_id: folderId,
          mode: "dictation",
          score,
          total: deck.length,
          set_key: deck.map((d) => d.word_id).join(","),
          duration_sec: Math.round((Date.now() - startedAt) / 1000),
        }),
      }).catch(() => null);
      if (res?.ok) {
        const data = await res.json();
        setStarsEarned(Number(data.stars_earned || 5));
        refreshState();
      }
    } else {
      setTyped("");
      setHintLevel(0);
      setChecked("idle");
      setIndex((i) => i + 1);
    }
  };

  const restart = (list: DictationItem[]) => {
    setDeck(list);
    setSeed((s) => s + 1);
    setIndex(0);
    setTyped("");
    setHintLevel(0);
    setChecked("idle");
    setScore(0);
    setWrongItems([]);
    setFinished(false);
  };

  if (finished) {
    return (
      <GameCompleteScreen
        score={score}
        total={deck.length}
        starsEarned={starsEarned}
        backHref={backHref}
        wrongCount={wrongItems.length}
        onRetryWrong={() => restart(wrongItems)}
        onRetryAll={() => restart(buildDeck())}
      />
    );
  }

  if (!current) return null;
  const isAr = current.lang === "ar";
  const displayTarget = isAr ? normalizeArabicDictation(current.target) : normalizeAnswer(current.target);
  const check = checked === "wrong" ? checkDictation(typed, current.target, current.lang) : null;

  return (
    <div className="rafiq-qfit max-w-2xl mx-auto">
      <div className="flex items-center justify-between text-xs font-bold text-[#5C6370]">
        <span>الكلمة {index + 1} من {deck.length}</span>
        <span className="inline-flex items-center gap-2"><span>الإجابات الصحيحة: {score}</span><ReportButton itemType="word" itemId={current.word_id} /></span>
      </div>

      <BattleProvider
        key={seed}
        total={deck.length}
        setKey={`dictation:${folderId || "v"}:${seed}:${deck.map((d) => d.word_id).join(",")}`}
        lastResult={checked !== "idle" ? { key: `${current.word_id}:${index}:${seed}`, correct: checked === "correct" } : null}
      />

      <div className="rafiq-q-scroll space-y-3">
      <div className="tactile-card rounded-3xl p-4 sm:p-5 text-center space-y-2">
        <div className="text-sm font-bold text-[#5C6370]">
          {isAr ? "اسمع الكلمة واكتبها بالعربي ✍️" : "اسمع الكلمة واكتبها بالإنجليزي ✍️"}
        </div>
        <div className="flex items-center justify-center gap-2">
          <RafiqFace mood={checked === "correct" ? "happy" : checked === "wrong" ? "sad" : "thinking"} className="w-12 shrink-0 sm:w-14" />
          <button
            type="button"
            onClick={() => speak(current)}
            className="tactile-btn tactile-btn-primary w-20 h-20 rounded-3xl inline-flex items-center justify-center cursor-pointer"
            aria-label="اسمع الكلمة"
          >
            <Volume2 className="w-9 h-9" />
          </button>
          <button
            type="button"
            onClick={() => speak(current, true)}
            className="tactile-btn tactile-btn-soft px-3 py-2 min-h-[44px] rounded-xl text-xs font-bold text-[#5C6370] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Turtle className="w-4 h-4" />
            <span>ببطء</span>
          </button>
        </div>
        {hintLevel >= 1 && current.hint && (
          <div className="text-lg font-extrabold text-[#1F242B]">
            {current.emoji || "📝"}{" "}
            <span className={isAr ? "font-english" : ""} dir={isAr ? "ltr" : undefined}>
              {current.hint}
            </span>
          </div>
        )}
        {hintLevel >= 2 && (
          <div className="text-sm font-bold text-[#146B5E]">
            تبدأ بحرف{" "}
            <span className={isAr ? "text-lg" : "font-english text-lg"} dir={isAr ? undefined : "ltr"}>
              {displayTarget[0]}
            </span>{" "}
            • عدد الحروف {displayTarget.replace(/\s/g, "").length}
          </div>
        )}
      </div>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (checked === "idle") handleCheck();
          else void handleNext();
        }}
        className="flex min-h-0 flex-1 flex-col gap-3"
      >
        <div className="rafiq-q-scroll space-y-3">
        <input
          ref={inputRef}
          value={typed}
          onChange={(e) => checked === "idle" && setTyped(e.target.value)}
          readOnly={checked !== "idle"}
          dir={isAr ? "rtl" : "ltr"}
          lang={isAr ? "ar" : "en"}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder={isAr ? "اكتب هنا..." : "type here..."}
          className={`w-full text-center font-extrabold text-2xl sm:text-3xl px-4 py-4 rounded-2xl border-2 outline-none bg-[#FFFDF9] transition-colors ${
            isAr ? "" : "font-english"
          } ${
            checked === "correct"
              ? "border-[#146B5E] bg-[#146B5E]/10"
              : checked === "wrong"
                ? "border-[#C93B3B] bg-[#C93B3B]/10 animate-shake"
                : "border-[#E4D9C8] focus:border-[#2457A7]"
          }`}
        />

        {checked === "correct" && (
          <div className="text-center text-base font-extrabold text-[#146B5E]">صح! برافو عليك 🎉</div>
        )}
        {checked === "wrong" && check && (
          <div className="text-center space-y-1.5">
            <div className="text-sm font-bold text-[#C93B3B]">
              {check.near ? check.near_hint || "قريب جداً!" : "ولا يهمك!"} الكتابة الصحيحة:
            </div>
            <div className="flex justify-center gap-1 flex-wrap" dir={isAr ? "rtl" : "ltr"}>
              {dictationLetterDiff(typed, current.target, current.lang).map((l, i) => (
                <span
                  key={i}
                  className={`w-8 h-10 rounded-lg font-extrabold text-xl flex items-center justify-center border-2 ${
                    isAr ? "" : "font-english"
                  } ${
                    l.ch === " "
                      ? "border-transparent"
                      : l.ok
                        ? "border-[#146B5E] text-[#146B5E] bg-[#146B5E]/10"
                        : "border-[#C93B3B] text-[#C93B3B] bg-[#C93B3B]/10"
                  }`}
                >
                  {l.ch}
                </span>
              ))}
            </div>
            {current.hint && <div className="text-xs text-[#5C6370]">{current.hint}</div>}
          </div>
        )}
        {checked === "wrong" && typed.trim() && !isAr && (
          <MistakeExplanation
            key={`${current.word_id}:${typed}`}
            kind="word"
            id={current.word_id}
            chosen={typed}
            direction="ar_to_en"
            fallbackCorrect={current.target}
          />
        )}

        </div>
        <div className="rafiq-next-bar flex flex-wrap items-center justify-between gap-3 pt-1">
          <button
            type="button"
            disabled={checked !== "idle" || hintLevel >= 2}
            onClick={() => setHintLevel((h) => h + 1)}
            className="tactile-btn tactile-btn-soft px-4 py-2.5 rounded-xl text-sm font-bold text-[#9A6B16] inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer"
          >
            <Lightbulb className="w-4 h-4" />
            <span>{hintLevel === 0 ? (isAr ? "تلميح: الكلمة بالإنجليزي" : "تلميح: المعنى") : "تلميح: أول حرف"}</span>
          </button>
          {checked === "idle" ? (
            <button
              type="submit"
              disabled={!typed.trim()}
              className="tactile-btn tactile-btn-teal px-6 py-3 rounded-2xl text-sm sm:text-base font-bold disabled:opacity-45 cursor-pointer"
            >
              تحقق
            </button>
          ) : (
            <button
              type="submit"
              className="tactile-btn tactile-btn-primary px-6 py-3 rounded-2xl text-sm sm:text-base font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <span>{index + 1 >= deck.length ? "عرض النتيجة" : "التالي"}</span>
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
