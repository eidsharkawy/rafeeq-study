"use client";

import React, { useEffect, useMemo, useState } from "react";
import { ArrowLeft, CheckCircle2, Turtle, Volume2, XCircle } from "lucide-react";
import { playFeedbackSound, speakWordAuto } from "@/lib/tts";
import type { VocabWord } from "@/lib/types";
import { useApp } from "../AppProvider";
import { GameCompleteScreen } from "./GameCompleteScreen";
import { ReportButton } from "@/components/ReportButton";
import { RafiqFace } from "../learn/RafiqFace";
import { BattleProvider } from "../learn/BattleArena";
import { MistakeExplanation } from "../learn/MistakeExplanation";
import { shuffleDeterministic } from "@/lib/game-characters";

export function ListenPickGame({
  words,
  folderId,
  backHref,
}: {
  words: VocabWord[];
  folderId: string | null;
  backHref: string;
}) {
  const { settings, soundMuted, refreshState } = useApp();
  const [seed, setSeed] = useState(0);
  const [activeWords, setActiveWords] = useState<VocabWord[]>(words);

  // ترتيب الجولات والخيارات يُحسب بخلط حتمي مبذور برقم المحاولة (seed):
  // كل إعادة محاولة بترتيب جديد، وبدون أي عشوائية أثناء الـrender.
  const rounds = useMemo(() => {
    return shuffleDeterministic(activeWords, `lp:${seed}:${activeWords.map((w) => w.id).join(",")}`).map(
      (target) => {
        const distractors = shuffleDeterministic(
          words.filter((w) => w.id !== target.id),
          `lp-d:${seed}:${target.id}`
        ).slice(0, 3);
        const options = shuffleDeterministic([target, ...distractors], `lp-o:${seed}:${target.id}`);
        return { target, options };
      }
    );
  }, [activeWords, words, seed]);

  const [index, setIndex] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [score, setScore] = useState(0);
  const [wrongWords, setWrongWords] = useState<VocabWord[]>([]);
  const [finished, setFinished] = useState(false);
  const [starsEarned, setStarsEarned] = useState(0);
  const [speaking, setSpeaking] = useState(false);
  const [startedAt] = useState(() => Date.now());

  const current = rounds[index];

  useEffect(() => {
    if (!finished && current) {
      const t = setTimeout(() => {
        speakWordAuto(current.target.word, {
          accent: settings.ttsAccent,
          onStart: () => setSpeaking(true),
          onEnd: () => setSpeaking(false),
        });
      }, 220);
      return () => clearTimeout(t);
    }
  }, [index, current, finished, settings.ttsAccent]);

  const handleSelect = (id: string) => {
    if (selectedId || !current) return;
    setSelectedId(id);
    const isCorrect = id === current.target.id;
    playFeedbackSound(isCorrect ? "correct" : "wrong", !soundMuted);

    if (isCorrect) setScore((s) => s + 1);
    else setWrongWords((prev) => [...prev, current.target]);

    fetch(`/api/words/${current.target.id}/progress`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ answerId: id, mode: "listen-pick" }),
    }).catch(() => {});
  };

  const handleNext = async () => {
    if (index + 1 >= rounds.length) {
      setFinished(true);
      playFeedbackSound("complete", !soundMuted);
      const res = await fetch("/api/practice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          folder_id: folderId,
          mode: "listen-pick",
          score,
          total: rounds.length,
          set_key: rounds.map((r) => r.target.id).join(","),
          duration_sec: Math.round((Date.now() - startedAt) / 1000),
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setStarsEarned(Number(data.stars_earned || 5));
        refreshState();
      }
    } else {
      setSelectedId(null);
      setIndex((i) => i + 1);
    }
  };

  const restart = (list: VocabWord[]) => {
    setActiveWords(list);
    setSeed((s) => s + 1);
    setIndex(0);
    setSelectedId(null);
    setScore(0);
    setWrongWords([]);
    setFinished(false);
  };

  if (finished) {
    return (
      <GameCompleteScreen
        score={score}
        total={rounds.length}
        starsEarned={starsEarned}
        backHref={backHref}
        wrongCount={wrongWords.length}
        onRetryWrong={() => restart(wrongWords)}
        onRetryAll={() => restart(words)}
      />
    );
  }

  if (!current) return null;

  return (
    <div className="rafiq-qfit max-w-2xl mx-auto">
      <div className="flex items-center justify-between text-xs font-bold text-[#5C6370]">
        <span>الاستماع {index + 1} من {rounds.length}</span>
        <span className="inline-flex items-center gap-2"><span>النقاط: {score}</span><ReportButton itemType="word" itemId={current.target.id} /></span>
      </div>

      <BattleProvider
        key={seed}
        total={rounds.length}
        setKey={`listen-pick:${folderId || "v"}:${seed}:${rounds.map((r) => r.target.id).join(",")}`}
        lastResult={selectedId ? { key: `${current.target.id}:${index}:${seed}`, correct: selectedId === current.target.id } : null}
      />

      <div className="rafiq-q-scroll space-y-3">
      <div className="tactile-card rounded-3xl p-4 sm:p-5 text-center space-y-3">
        <div className="text-sm font-bold text-[#5C6370]">
          اضغط على السماعة واستمع جيداً، ثم اختر المعنى الصحيح:
        </div>

        <div className="flex items-center justify-center gap-3">
          <RafiqFace mood={!selectedId ? "thinking" : selectedId === current.target.id ? "happy" : "sad"} className="w-12 shrink-0 sm:w-14" />
          <button
            type="button"
            onClick={() =>
              speakWordAuto(current.target.word, {
                accent: settings.ttsAccent,
                onStart: () => setSpeaking(true),
                onEnd: () => setSpeaking(false),
              })
            }
            className={`w-20 h-20 sm:w-24 sm:h-24 rounded-3xl bg-[#2457A7] text-[#FFFDF9] flex flex-col items-center justify-center gap-1 shadow-[0_5px_0_0_#173B75] cursor-pointer transition-transform active:translate-y-1 ${
              speaking ? "speaking-pulse" : ""
            }`}
          >
            <Volume2 className="w-9 h-9" />
            <span className="text-xs font-bold">اسمع</span>
          </button>

          <button
            type="button"
            onClick={() =>
              speakWordAuto(current.target.word, {
                slow: true,
                accent: settings.ttsAccent,
              })
            }
            className="tactile-btn tactile-btn-soft px-4 py-3 rounded-2xl text-xs font-bold flex flex-col items-center gap-1 text-[#5C6370] cursor-pointer"
          >
            <Turtle className="w-5 h-5" />
            <span>ببطء</span>
          </button>
        </div>

        {selectedId && (
          <div className="pt-2 font-english font-extrabold text-2xl text-[#2457A7]" dir="ltr">
            {current.target.emoji} {current.target.word}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {current.options.map((opt) => {
          const isPicked = selectedId === opt.id;
          const isRight = opt.id === current.target.id;
          let style = "bg-[#FFFDF9] border-[#E4D9C8] text-[#1F242B] hover:border-[#C44A20]";
          if (selectedId) {
            if (isRight) style = "bg-[#146B5E]/15 border-[#146B5E] text-[#146B5E]";
            else if (isPicked) style = "bg-[#C93B3B]/12 border-[#C93B3B] text-[#C93B3B] animate-shake";
            else style = "bg-[#FFFDF9] border-[#E4D9C8] opacity-55";
          }

          return (
            <button
              key={opt.id}
              type="button"
              disabled={Boolean(selectedId)}
              onClick={() => handleSelect(opt.id)}
              className={`rafiq-question-option min-h-[52px] px-4 py-3 rounded-2xl border-2 font-bold text-lg transition-all flex items-center justify-between gap-2 cursor-pointer disabled:cursor-default ${style}`}
            >
              <span>{opt.meaning_ar}</span>
              {selectedId && isRight && <CheckCircle2 className="w-5 h-5 text-[#146B5E]" />}
              {selectedId && isPicked && !isRight && <XCircle className="w-5 h-5 text-[#C93B3B]" />}
            </button>
          );
        })}
      </div>

      {selectedId && selectedId !== current.target.id && (
        <MistakeExplanation
          key={`${current.target.id}:${selectedId}`}
          kind="word"
          id={current.target.id}
          chosen={current.options.find((o) => o.id === selectedId)?.meaning_ar || selectedId}
          fallbackCorrect={current.target.meaning_ar}
        />
      )}

      </div>
      {selectedId && (
        <div className="rafiq-next-bar flex justify-end">
          <button
            type="button"
            onClick={handleNext}
            className="tactile-btn tactile-btn-primary px-6 py-3 rounded-2xl font-bold inline-flex items-center gap-2 cursor-pointer"
          >
            <span>{index + 1 >= rounds.length ? "عرض النتيجة" : "التالي"}</span>
            <ArrowLeft className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
