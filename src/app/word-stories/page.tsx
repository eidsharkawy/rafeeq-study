"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import confetti from "canvas-confetti";
import { ArrowLeft, BookOpenText, Home, Volume2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AppProvider";
import { ChoiceQuestion } from "@/components/learn/ChoiceQuestion";
import { BattleProvider } from "@/components/learn/BattleArena";
import { RafiqFace } from "@/components/learn/RafiqFace";
import { highlightSegments } from "@/lib/word-stories-core";
import { playFeedbackSound, speakEnglish, speakStorySequence, stopSpeaking } from "@/lib/tts";

interface StoryQuestionView {
  id: string;
  word_id: string;
  prompt: string;
  options: string[];
  answered: boolean;
  correct: boolean | null;
  correct_answer: string | null;
}
interface StoryPayload {
  started: boolean;
  available: number;
  source: string | null;
  title: string;
  paragraphs: string[];
  words: Array<{ id: string; word: string; meaning_ar: string; emoji: string }>;
  xp: number;
  summary: { total: number; answered: number; correct: number; done: boolean };
  questions: StoryQuestionView[];
}

/** قصص قصيرة بالكلمات الصعبة: اقرأ القصة وبعدين جاوب أسئلة الفهم. */
function WordStoryInner() {
  const { activeChild, settings, soundMuted } = useApp();
  const [data, setData] = useState<StoryPayload | null>(null);
  const [index, setIndex] = useState(0);
  const [value, setValue] = useState("");
  const [reveal, setReveal] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const [activePara, setActivePara] = useState<number | null>(null);
  const stopReadRef = React.useRef(false);
  const [lastBattle, setLastBattle] = useState<{ key: string; correct: boolean } | null>(null);

  const childKey = activeChild?.id ?? "";
  const [prevChildKey, setPrevChildKey] = useState(childKey);
  if (prevChildKey !== childKey) {
    setPrevChildKey(childKey);
    setData(null);
  }

  useEffect(() => {
    fetch("/api/learn/word-stories", {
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
        const payload = (await res.json()) as StoryPayload;
        setData(payload);
        const firstOpen = payload.questions.findIndex((q) => !q.answered);
        setIndex(firstOpen === -1 ? payload.questions.length : firstOpen);
        setValue("");
        setReveal(undefined);
      });
    return () => {
      stopReadRef.current = true;
      stopSpeaking();
    };
  }, [activeChild?.id]);

  const current = data?.questions[index];
  const done = Boolean(data && data.questions.length > 0 && index >= data.questions.length);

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
    const res = await fetch("/api/learn/word-stories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "answer", questionId: current.id, answer: given }),
    }).catch(() => null);
    setBusy(false);
    if (!res?.ok) return;
    const result = await res.json();
    playFeedbackSound(result.correct ? "correct" : "wrong", !soundMuted);
    setReveal(String(result.correctAnswer || ""));
    setLastBattle({ key: `word-story:${current.id}`, correct: Boolean(result.correct) });
    if (result.payload) setData(result.payload as StoryPayload);
  };

  const readStory = async () => {
    if (!data || reading) {
      stopReadRef.current = true;
      stopSpeaking();
      setReading(false);
      setActivePara(null);
      return;
    }
    stopReadRef.current = false;
    setReading(true);
    await speakStorySequence(data.paragraphs, {
        kind: "story",
      lang: "ar",
      onParagraphChange: setActivePara,
      isCancelled: () => stopReadRef.current,
    });
    setActivePara(null);
    setReading(false);
  };

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <section className="tactile-card rounded-3xl p-6 text-center space-y-2">
        <BookOpenText className="w-10 h-10 text-[#146B5E] mx-auto" />
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1F242B]">قصة الكلمات الصعبة</h1>
        <p className="text-sm font-bold text-[#5C6370]">قصة قصيرة بكلماتك الصعبة، وبعدها أسئلة فهم خفيفة</p>
      </section>

      {!data ? (
        <div className="space-y-3" data-testid="word-story-loading">
          <div className="h-64 rounded-3xl bg-[#F2EADB] animate-pulse" />
          <div className="text-center text-sm font-bold text-[#5C6370]">رفيق بيجهّز قصة النهارده…</div>
        </div>
      ) : !data.started ? (
        <section className="tactile-card rounded-3xl p-8 text-center space-y-3" data-testid="word-story-empty">
          <RafiqFace mood="happy" />
          <div className="font-extrabold text-xl text-[#1F242B]">لسه مفيش كلمات صعبة كفاية لقصة</div>
          <p className="text-sm font-bold text-[#5C6370]">ذاكر كلماتك الأول، ولما تتجمع كلمات صعبة هنعمل بيها قصة</p>
          <Link href="/" className="tactile-btn tactile-btn-teal inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold">
            <Home className="w-4 h-4" /> ارجع لمذاكرتي
          </Link>
        </section>
      ) : (
        <>
          <article className="tactile-card rounded-3xl p-4 sm:p-5 space-y-3" data-testid="word-story-text">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-xl font-extrabold text-[#1F242B]">{data.title}</h2>
              <button
                type="button"
                onClick={() => void readStory()}
                className="tactile-btn tactile-btn-soft px-3 py-2 min-h-[44px] rounded-xl text-xs font-bold text-[#146B5E] inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <Volume2 className="w-4 h-4" />
                <span>{reading ? "إيقاف" : "اسمع القصة"}</span>
              </button>
            </div>
            {data.paragraphs.map((p, i) => (
              <p
                key={i}
                className={`text-base sm:text-lg font-bold leading-loose text-[#1F242B] rounded-2xl px-2.5 py-1 transition-colors ${
                  reading && activePara === i ? "bg-[#146B5E]/10" : ""
                }`}
              >
                {highlightSegments(p, data.words.map((w) => w.word)).map((seg, j) =>
                  seg.highlighted ? (
                    <mark key={j} className="bg-[#E6A817]/30 text-[#7A5A12] rounded px-1 font-english" dir="ltr">
                      {seg.text}
                    </mark>
                  ) : (
                    <span key={j}>{seg.text}</span>
                  )
                )}
              </p>
            ))}
            <div className="flex flex-wrap gap-2 pt-1">
              {data.words.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => speakEnglish(w.word, { accent: settings.ttsAccent })}
                  className="px-3 py-2 min-h-[44px] rounded-2xl bg-[#F2EADB] border border-[#E4D9C8] text-sm font-extrabold text-[#1F242B] inline-flex items-center gap-1.5 cursor-pointer"
                  aria-label={`اسمع كلمة ${w.word}`}
                >
                  <span>{w.emoji}</span>
                  <span className="font-english" dir="ltr">{w.word}</span>
                  <Volume2 className="w-3.5 h-3.5 text-[#146B5E]" />
                </button>
              ))}
            </div>
          </article>

          {done ? (
            <section className="tactile-card rounded-3xl p-8 text-center space-y-3" data-testid="word-story-done">
              <RafiqFace mood="happy" />
              <div className="font-extrabold text-xl text-[#1F242B]">
                خلصت قصة النهارده 🎉 جاوبت {data.summary.correct} من {data.summary.total} صح
              </div>
              {data.xp > 0 && <div className="text-sm font-bold text-[#5C6370]">كسبت {data.xp} نقطة ⭐</div>}
              <Link href="/" className="tactile-btn tactile-btn-teal inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold">
                <Home className="w-4 h-4" /> ارجع لمذاكرتي
              </Link>
            </section>
          ) : current ? (
            <div className="space-y-4">
              <BattleProvider
                total={data.questions.length}
                setKey={`word-story:${data.title}`}
                lastResult={lastBattle}
              />
              <div className="text-xs font-extrabold text-[#146B5E]" data-testid="word-story-progress">
                سؤال {index + 1} من {data.questions.length}
              </div>
              <ChoiceQuestion
                key={current.id}
                question={{ id: current.word_id, question_type: "mcq", prompt: current.prompt, options: current.options }}
                value={value}
                onChange={(v) => void answer(v)}
                reveal={reveal}
                mode="instant"
                explainKind="word"
                explainDirection="en_to_ar"
              />
              {reveal !== undefined && (
                <div className="rafiq-next-sticky flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setValue("");
                      setReveal(undefined);
                      setIndex((i) => i + 1);
                    }}
                    className="tactile-btn tactile-btn-primary px-6 py-3 rounded-2xl text-sm sm:text-base font-bold inline-flex items-center gap-2 cursor-pointer"
                  >
                    <span>{index + 1 >= data.questions.length ? "خلصنا 🎉" : "التالي"}</span>
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

export default function WordStoriesPage() {
  return (
    <AppShell>
      <WordStoryInner />
    </AppShell>
  );
}
