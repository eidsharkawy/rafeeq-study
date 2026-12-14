"use client";
import React, { useState } from "react";
import { Compass, DoorOpen, Play, Trophy } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AppProvider";
import { ChoiceQuestion, Feedback, SpeakButton, WowHeader, wowPost } from "@/components/WowShared";
import { BattleProvider } from "@/components/learn/BattleArena";
import { adventureChapter } from "@/lib/wow-core";

interface State {
  sessionId: string; idx: number; total: number; doors: number; done: boolean;
  awaitingChoice: boolean; choices: number[];
  question: { id: string; prompt: string; options: string[]; subject_name?: string; lesson_name?: string } | null;
}

/** «مغامرة رفيق»: interactive story — each correct answer opens a story door
 *  and the child's choice changes what happens next. Questions are real ones
 *  from the child's own subjects. */
function Inner() {
  const { activeChild } = useApp();
  const [state, setState] = useState<State | null>(null);
  const [feedback, setFeedback] = useState<{ correct: boolean; correct_answer?: string | null; explanation_ar?: string } | null>(null);
  const [outcome, setOutcome] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [lastBattle, setLastBattle] = useState<{ key: string; correct: boolean } | null>(null);
  const battleSeq = React.useRef(0);

  async function start() {
    setBusy(true); setError(""); setFeedback(null); setOutcome(""); setLastBattle(null);
    const { ok, json } = await wowPost({ action: "adventure-start" });
    setBusy(false);
    if (!ok) { setError(json?.error || "مش قادر أبدأ المغامرة"); return; }
    setState(json);
  }
  async function answer(opt: string) {
    if (!state || busy) return;
    setBusy(true);
    const { ok, json } = await wowPost({ action: "adventure-answer", sessionId: state.sessionId, answer: opt });
    setBusy(false);
    if (!ok) { setError(json?.error || "حصلت مشكلة"); return; }
    battleSeq.current += 1;
    setLastBattle({ key: `adv:${state.sessionId}:${state.idx}:${battleSeq.current}`, correct: Boolean(json?.correct) });
    setFeedback(json); setState(json);
  }
  async function choose(idx: number) {
    if (!state || busy) return;
    const chapter = adventureChapter(state.idx);
    setOutcome(chapter.choices[idx].outcome);
    setBusy(true);
    const { ok, json } = await wowPost({ action: "adventure-choose", sessionId: state.sessionId, choiceIdx: idx });
    setBusy(false);
    if (!ok) { setError(json?.error || "حصلت مشكلة"); return; }
    setFeedback(null); setState(json);
  }

  const chapter = state ? adventureChapter(Math.min(state.idx, state.total - 1)) : null;
  return (
    <div className="max-w-2xl mx-auto space-y-4">
      <WowHeader Icon={Compass} cls="bg-[#C44A20]/12 text-[#C44A20]" featureId="adventure"
        title="مغامرة رفيق"
        sub={`إنت بطل القصة يا ${activeChild?.name || "بطل"}! كل إجابة صح تفتح باب، واختياراتك تغيّر الأحداث`} />
      {error && <div className="rounded-2xl bg-red-50 border border-red-200 p-4 font-extrabold text-red-700">{error}</div>}

      {!state && (
        <section className="tactile-card rounded-3xl p-6 text-center space-y-4">
          <p className="font-bold text-[#5C6370]">6 فصول، كل فصل سؤال من موادك وباب يتفتح باختيارك. جاهز؟</p>
          <button type="button" onClick={() => void start()} disabled={busy} data-testid="adventure-start"
            className="tactile-btn tactile-btn-teal w-full py-4 rounded-2xl font-extrabold text-lg inline-flex items-center justify-center gap-2 disabled:opacity-50">
            <Play className="w-5 h-5" aria-hidden="true" /> ابدأ المغامرة
          </button>
        </section>
      )}

      {state && !state.done && chapter && (
        <section className="rafiq-wowfit tactile-card rounded-3xl p-4 sm:p-5 space-y-3" data-testid="adventure-chapter">
          <BattleProvider total={Math.max(2, state.total)} setKey={`adventure:${state.sessionId}`} lastResult={lastBattle} />
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold text-[#5C6370]">الفصل {state.idx + 1} من {state.total} • أبواب اتفتحت: {state.doors}</span>
            <div className="flex gap-1" aria-hidden="true">
              {Array.from({ length: state.total }).map((_, i) => (
                <span key={i} className={`w-6 h-2.5 rounded-full ${i < state.idx ? "bg-[#146B5E]" : i === state.idx ? "bg-[#E6A817]" : "bg-[#F2EADB]"}`} />
              ))}
            </div>
          </div>
          <h2 className="font-extrabold text-xl flex items-center gap-2">
            <DoorOpen className="w-6 h-6 text-[#C44A20]" aria-hidden="true" /> {chapter.title}
          </h2>
          {outcome && <div className="rounded-2xl bg-[#E6A817]/15 p-3.5 font-bold text-[#8A5A00]">{outcome}</div>}
          <p className="font-bold text-[#1F242B] leading-relaxed">{chapter.scene}</p>
          <SpeakButton text={`${chapter.title}. ${chapter.scene}`} label="اسمع القصة بصوت رفيق" />

          {feedback && <Feedback correct={feedback.correct} correctAnswer={feedback.correct_answer} explanation={feedback.explanation_ar} />}

          {state.awaitingChoice ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5" data-testid="adventure-choices">
              <div className="font-extrabold text-[#146B5E] sm:col-span-2">الباب اتفتح! تختار إيه؟ اختيارك هيغيّر القصة:</div>
              {chapter.choices.map((c, i) => (
                <button key={c.label} type="button" disabled={busy} onClick={() => void choose(i)}
                  className="w-full rounded-2xl border-2 border-[#146B5E]/40 bg-[#146B5E]/5 p-4 font-extrabold text-right min-h-[52px] hover:border-[#146B5E] disabled:opacity-50">
                  {c.label}
                </button>
              ))}
            </div>
          ) : state.question ? (
            <ChoiceQuestion
              prompt={state.question.prompt} options={state.question.options}
              meta={`${state.question.subject_name || ""}${state.question.lesson_name ? ` • ${state.question.lesson_name}` : ""}`}
              disabled={busy} onAnswer={(opt) => void answer(opt)} />
          ) : null}
          {feedback && !feedback.correct && (
            <p className="text-sm font-bold text-[#5C6370]">ما تزعلش — الباب لسه مستنيك، جرّب تاني لحد ما يفتح.</p>
          )}
        </section>
      )}

      {state?.done && (
        <section className="tactile-card rounded-3xl p-6 text-center space-y-4" data-testid="adventure-done">
          <Trophy className="w-14 h-14 text-[#E6A817] mx-auto" aria-hidden="true" />
          <div className="font-extrabold text-2xl">خلصت المغامرة يا بطل! 🎉</div>
          {outcome && <p className="font-bold text-[#8A5A00]">{outcome}</p>}
          <p className="font-bold text-[#5C6370]">فتحت {state.doors} أبواب بأسئلة من موادك، واختياراتك عملت قصتك الخاصة.</p>
          <button type="button" onClick={() => void start()} disabled={busy}
            className="tactile-btn tactile-btn-teal w-full py-3.5 rounded-2xl font-extrabold inline-flex items-center justify-center gap-2 disabled:opacity-50">
            <Play className="w-5 h-5" aria-hidden="true" /> مغامرة جديدة
          </button>
        </section>
      )}
    </div>
  );
}
export default function Page() { return <AppShell><Inner /></AppShell>; }
